import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { tiktokSettingsProblem } from "@/lib/connect/tiktok";

/**
 * One set of checks for creating and editing a post. A DRAFT is saved with
 * whatever the team has so far (only ownership is checked); a SCHEDULED post
 * must be complete for every channel it goes to.
 */

export const postSchema = z.object({
  status: z.enum(["DRAFT", "SCHEDULED"]).default("SCHEDULED"),
  instagramAccountId: z.string().min(1).optional().nullable(),
  caption: z.string().max(5000).default(""),
  mediaAssetIds: z.array(z.string().min(1)).max(20).default([]),
  mediaKind: z.enum(["IMAGE", "REEL"]).default("IMAGE"),
  videoUrl: z.string().url().optional().nullable(),
  coverAssetId: z.string().min(1).optional().nullable(),
  scheduledAt: z.string().datetime().optional().nullable(),
  platforms: z.array(z.enum(["instagram", "facebook"])).default([]),
  socialConnectionIds: z.array(z.string().min(1)).max(12).default([]),
  youtubePrivacy: z.enum(["public", "unlisted", "private"]).optional().nullable(),
  youtubeTitle: z.string().max(100).optional().nullable(),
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

export type PostInput = z.infer<typeof postSchema>;

type Checked =
  | { ok: true; data: Record<string, unknown>; accountId: string | null }
  | { ok: false; error: string; status: number };

const fail = (error: string, status = 400): Checked => ({ ok: false, error, status });

export async function checkPost(input: PostInput, workspaceId: string): Promise<Checked> {
  const draft = input.status === "DRAFT";
  const account = input.instagramAccountId
    ? await prisma.instagramAccount.findFirst({ where: { id: input.instagramAccountId, workspaceId }, select: { id: true } })
    : null;
  if (input.instagramAccountId && !account) return fail("Account not found", 404);

  const conns = input.socialConnectionIds.length
    ? await prisma.socialConnection.findMany({ where: { id: { in: input.socialConnectionIds }, workspaceId }, select: { platform: true } })
    : [];
  if (conns.length !== input.socialConnectionIds.length) return fail("Connected account not found");

  const assetIds = [...input.mediaAssetIds, ...(input.coverAssetId ? [input.coverAssetId] : [])];
  if (assetIds.length) {
    const owned = await prisma.mediaAsset.count({ where: { id: { in: assetIds }, workspaceId } });
    if (owned !== assetIds.length) return fail("Image not found");
  }
  if (input.videoUrl && !new URL(input.videoUrl).hostname.endsWith(".blob.vercel-storage.com")) return fail("Upload the video again");

  const isVideo = input.mediaKind === "REEL";
  if (!draft) {
    if (!account && input.platforms.length) return fail("Choose a client with Instagram connected, or untick Instagram and Facebook");
    if (!input.platforms.length && !conns.length) return fail("Choose at least one place to post");
    if (!input.scheduledAt) return fail("Pick a time");
    if (new Date(input.scheduledAt).getTime() < Date.now() - 5 * 60_000) return fail("Pick a time in the future");
    if (isVideo && !input.videoUrl) return fail("Upload a video first");
    if (conns.some((c) => c.platform === "youtube" || c.platform === "tiktok") && !isVideo) return fail("YouTube and TikTok need a video");
    if (conns.some((c) => c.platform === "linkedin" || c.platform === "telegram") && isVideo) return fail("LinkedIn and Telegram take text or images for now; untick them to post this video");
    if (conns.some((c) => c.platform === "tiktok")) {
      const problem = tiktokSettingsProblem(input.tiktokSettings);
      if (problem) return fail(problem);
    }
    const textOnly = input.platforms.length === 0 && conns.every((c) => ["linkedin", "telegram", "threads"].includes(c.platform));
    if (!isVideo && !input.mediaAssetIds.length && !(textOnly && input.caption.trim())) return fail(textOnly ? "Write the post text" : "Add at least one image");
  }

  return {
    ok: true,
    accountId: account?.id ?? null,
    data: {
      status: input.status,
      instagramAccountId: account?.id ?? null,
      caption: input.caption,
      mediaAssetIds: input.mediaAssetIds,
      platforms: input.platforms,
      socialConnectionIds: input.socialConnectionIds,
      mediaKind: input.mediaKind,
      videoUrl: isVideo ? input.videoUrl ?? null : null,
      coverAssetId: isVideo ? input.coverAssetId ?? null : null,
      youtubePrivacy: input.youtubePrivacy ?? null,
      youtubeTitle: input.youtubeTitle?.trim() || null,
      tiktokSettings: input.tiktokSettings ?? undefined,
      scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : new Date(),
      errorMessage: null,
    },
  };
}
