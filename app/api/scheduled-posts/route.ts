import { NextRequest, NextResponse } from "next/server";
import { tiktokSettingsProblem } from "@/lib/connect/tiktok";
import { z } from "zod";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const accountId = request.nextUrl.searchParams.get("instagramAccountId");
  const posts = await prisma.scheduledPost.findMany({
    where: { workspaceId, ...(accountId && accountId !== "all" ? { instagramAccountId: accountId } : {}) },
    orderBy: { scheduledAt: "desc" },
    take: 200,
  });
  return NextResponse.json({ success: true, data: posts });
}

const createSchema = z.object({
  instagramAccountId: z.string().min(1).optional().nullable(),
  caption: z.string().max(3000).default(""),
  mediaAssetIds: z.array(z.string().min(1)).max(10).default([]),
  mediaKind: z.enum(["IMAGE", "REEL"]).default("IMAGE"),
  videoUrl: z.string().url().optional().nullable(),
  coverAssetId: z.string().min(1).optional().nullable(),
  scheduledAt: z.string().datetime(),
  platforms: z.array(z.enum(["instagram", "facebook"])).default(["instagram"]),
  socialConnectionIds: z.array(z.string().min(1)).max(10).default([]),
  youtubePrivacy: z.enum(["public", "unlisted", "private"]).optional().nullable(),
  tiktokSettings: z.object({
    privacy: z.string().max(40),
    allowComment: z.boolean(),
    allowDuet: z.boolean(),
    allowStitch: z.boolean(),
    commercial: z.boolean(),
    yourBrand: z.boolean(),
    brandedContent: z.boolean(),
  }).optional().nullable(),
  draftId: z.string().uuid().optional().nullable(),
});

export async function POST(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Add at least one image and a time" }, { status: 400 });
  }
  const input = parsed.data;
  // Instagram and Facebook post through the client's Instagram account. A
  // client without one (LinkedIn only, say) posts to its other channels alone.
  const account = input.instagramAccountId
    ? await prisma.instagramAccount.findFirst({ where: { id: input.instagramAccountId, workspaceId }, select: { id: true } })
    : null;
  if (input.instagramAccountId && !account) return NextResponse.json({ success: false, error: "Account not found" }, { status: 404 });
  if (!account && input.platforms.length) {
    return NextResponse.json({ success: false, error: "Choose a client with Instagram connected, or untick Instagram and Facebook" }, { status: 400 });
  }
  if (input.platforms.length === 0 && input.socialConnectionIds.length === 0) {
    return NextResponse.json({ success: false, error: "Choose at least one place to post" }, { status: 400 });
  }
  let linkedinOnly = false;
  if (input.socialConnectionIds.length) {
    const conns = await prisma.socialConnection.findMany({
      where: { id: { in: input.socialConnectionIds }, workspaceId },
      select: { platform: true },
    });
    if (conns.length !== input.socialConnectionIds.length) {
      return NextResponse.json({ success: false, error: "Connected account not found" }, { status: 400 });
    }
    if (conns.some((c) => c.platform === "youtube" || c.platform === "tiktok") && input.mediaKind !== "REEL") {
      return NextResponse.json({ success: false, error: "YouTube and TikTok need a video" }, { status: 400 });
    }
    if (conns.some((c) => c.platform === "tiktok")) {
      const problem = tiktokSettingsProblem(input.tiktokSettings);
      if (problem) return NextResponse.json({ success: false, error: problem }, { status: 400 });
    }
    if (conns.some((c) => c.platform === "linkedin" || c.platform === "telegram") && input.mediaKind === "REEL") {
      return NextResponse.json({ success: false, error: "LinkedIn and Telegram post text or images for now; untick them to post this video" }, { status: 400 });
    }
    // A LinkedIn-only post may be words alone.
    linkedinOnly = input.platforms.length === 0 && conns.every((c) => c.platform === "linkedin" || c.platform === "telegram" || c.platform === "threads");
  }
  if (input.mediaKind === "REEL") {
    if (!input.videoUrl || !new URL(input.videoUrl).hostname.endsWith(".blob.vercel-storage.com")) {
      return NextResponse.json({ success: false, error: "Upload a video first" }, { status: 400 });
    }
  } else if (input.mediaAssetIds.length === 0 && !(linkedinOnly && input.caption.trim())) {
    return NextResponse.json({ success: false, error: linkedinOnly ? "Write the post text" : "Add at least one image" }, { status: 400 });
  }
  const assetIds = [...input.mediaAssetIds, ...(input.coverAssetId ? [input.coverAssetId] : [])];
  const owned = await prisma.mediaAsset.count({ where: { id: { in: assetIds }, workspaceId } });
  if (owned !== assetIds.length) {
    return NextResponse.json({ success: false, error: "Image not found" }, { status: 400 });
  }
  const post = await prisma.scheduledPost.create({
    data: {
      workspaceId,
      instagramAccountId: account?.id ?? null,
      youtubePrivacy: input.youtubePrivacy ?? null,
      ...(input.tiktokSettings ? { tiktokSettings: input.tiktokSettings } : {}),
      caption: input.caption,
      mediaAssetIds: input.mediaAssetIds,
      platforms: input.platforms,
      socialConnectionIds: input.socialConnectionIds,
      mediaKind: input.mediaKind,
      videoUrl: input.mediaKind === "REEL" ? input.videoUrl : null,
      coverAssetId: input.mediaKind === "REEL" ? input.coverAssetId ?? null : null,
      scheduledAt: new Date(input.scheduledAt),
    },
  });
  if (input.draftId && account) {
    // Ties the Production Suite draft to this post, so its results are tagged
    // with the exact hook type rather than matched by caption.
    await prisma.$executeRaw`UPDATE growth.hook_drafts SET scheduled_post_id=${post.id} WHERE id=${input.draftId}::uuid AND workspace_id=${workspaceId} AND instagram_account_id=${account.id}`.catch(() => 0);
  }
  return NextResponse.json({ success: true, data: post }, { status: 201 });
}
