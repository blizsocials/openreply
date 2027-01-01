import { NextRequest } from "next/server";
import { z } from "zod";
import { videoReachable } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { bringBack } from "@/lib/schedule/from-instagram";
import { checkPost, postSchema } from "@/lib/schedule/post-input";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Plans one earlier post again, at a new time: a copy of one made here, or any
 * post on the client's Instagram. One post per request, so a slow video never
 * holds up the others. If something is missing it is kept as a draft and says why.
 */
const body = z.object({
  postId: z.string().max(40).optional(),
  accountId: z.string().max(40).optional(),
  mediaId: z.string().max(40).optional(),
  scheduledAt: z.string().datetime(),
  status: z.enum(["DRAFT", "SCHEDULED"]),
}).refine((b) => b.postId || (b.accountId && b.mediaId));

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad("Choose a post and a time");
    const b = p.data;
    if (Date.parse(b.scheduledAt) < Date.now()) return bad("That time has passed");
    const made = b.postId
      ? await prisma.scheduledPost.findFirst({ where: { id: b.postId, workspaceId: ws } })
      : await prisma.scheduledPost.findFirst({ where: { workspaceId: ws, instagramAccountId: b.accountId, publishedMediaId: b.mediaId } });
    if (b.postId && !made) return bad("That post is no longer here", 404);
    const mediaId = b.mediaId ?? made?.publishedMediaId ?? null, accountId = b.accountId ?? made?.instagramAccountId ?? null;

    // Ours when it is still whole, otherwise Instagram's copy.
    let media = made ? { caption: made.caption, mediaKind: made.mediaKind as "IMAGE" | "REEL", mediaAssetIds: made.mediaAssetIds, videoUrl: made.videoUrl, coverAssetId: made.coverAssetId } : null;
    let missing = "";
    const lost = !media || (media.mediaKind === "REEL" && !(media.videoUrl && (await videoReachable(media.videoUrl))));
    if (lost && mediaId && accountId) {
      try {
        const got = await bringBack(ws, accountId, mediaId);
        media = { ...got, caption: made?.caption ?? got.caption, coverAssetId: made?.coverAssetId ?? got.coverAssetId };
      } catch (e) {
        if (!media) throw e;
        missing = e instanceof Error ? e.message : "Add the video again.";
        media = { ...media, videoUrl: null };
      }
    } else if (lost && media) {
      missing = made?.videoUrl ? "The video is no longer stored. Add it again." : "";
      media = { ...media, videoUrl: null };
    }
    if (!media) return bad("That post could not be read");

    const settings = structuredClone((made?.platformSettings ?? null) as Record<string, Record<string, unknown>> | null);
    // Bringing back a proven post: it is no longer a test, and its old cover choices are settled. A copied week stays exactly as it was.
    if (b.mediaId && settings?.instagram) { delete settings.instagram.trial; delete settings.instagram.coverOptions; delete settings.instagram.coverByClient; }
    const input = postSchema.safeParse({
      status: missing ? "DRAFT" : b.status, instagramAccountId: accountId, ...media, scheduledAt: b.scheduledAt,
      platforms: made ? made.platforms : ["instagram"], socialConnectionIds: made?.socialConnectionIds ?? [], youtubePrivacy: made?.youtubePrivacy ?? null, youtubeTitle: made?.youtubeTitle ?? null,
      tiktokSettings: made?.tiktokSettings ?? null, platformSettings: settings, tags: made?.tags ?? [], teamNote: missing ? `To finish: ${missing}` : null,
    });
    if (!input.success) return bad(input.error.issues[0]?.message ?? "That post cannot be copied");
    let checked = await checkPost(input.data, ws);
    if (!checked.ok && input.data.status === "SCHEDULED") {
      missing = checked.error;
      checked = await checkPost({ ...input.data, status: "DRAFT", teamNote: `To finish: ${missing}` }, ws);
    }
    if (!checked.ok) return bad(checked.error, checked.status);
    const post = await prisma.scheduledPost.create({ data: { workspaceId: ws, ...checked.data, planId: `again:${mediaId ?? made?.id}` } as never, select: { id: true, status: true, scheduledAt: true } });
    return ok({ ...post, missing: missing || null });
  });
}
