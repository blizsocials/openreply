import { z } from "zod";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db/client";
import { tiktokSettingsProblem } from "@/lib/connect/tiktok";
import { captionFor, cleanSettings, platformSettingsSchema, settingsProblem, type PlatformSettings } from "@/lib/schedule/platform-settings";
import type { SchedulePlatform } from "@/lib/schedule/media-fit";
import { hasLink, hasPhone, X_LIMIT, xLength } from "@/lib/schedule/media-fit";
import { POSTABLE } from "@/components/schedule/types";
import { groupScheduleClients, selectionBelongsToClient } from "@/lib/schedule/client-groups";
import { readDriveVideoUrl } from "@/lib/schedule/drive-link";
import { isOwnVideoUrl } from "@/lib/schedule/video-hosts";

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
  /** Came from a sheet with its own time, so a draft sits on the calendar at that time. */
  fromSheet: z.boolean().optional(),
  platformSettings: platformSettingsSchema.optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10, "Up to 10 tags").default([]),
  teamNote: z.string().max(1000).optional().nullable(),
  /** Evergreen: post again every N days. */
  repeatEveryDays: z.number().int().min(1).max(365).optional().nullable(),
  repeatUntil: z.string().datetime().optional().nullable(),
  /** The post's updatedAt when the editor loaded it; a mismatch means someone else changed it. */
  baseUpdatedAt: z.string().datetime().optional().nullable(),
  /** Save anyway over someone else's change (they chose "Keep mine"). */
  overwrite: z.boolean().optional(),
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
    ? await prisma.socialConnection.findMany({ where: { id: { in: input.socialConnectionIds }, workspaceId }, select: { id: true, platform: true, externalId: true } })
    : [];
  if (conns.length !== input.socialConnectionIds.length) return fail("Connected account not found");
  if (conns.some((connection) => !POSTABLE.includes(connection.platform as SchedulePlatform))) return fail("This connection cannot publish posts");
  if (conns.length) {
    const [accounts, channels, links] = await Promise.all([
      prisma.instagramAccount.findMany({ where: { workspaceId }, select: { id: true, username: true, name: true } }),
      prisma.socialConnection.findMany({ where: { workspaceId, platform: { in: POSTABLE } }, select: { id: true, name: true, platform: true, clientName: true, instagramAccountId: true } }),
      prisma.connectLink.findMany({ where: { workspaceId }, select: { clientName: true, instagramAccountId: true } }),
    ]);
    const groups = groupScheduleClients(accounts, channels, links);
    if (!selectionBelongsToClient(groups, account?.id ?? null, input.socialConnectionIds)) return fail("Choose accounts from the same client. Check their assignment in Clients.");
  }
  const settings: PlatformSettings | null = cleanSettings(input.platformSettings as PlatformSettings | null);

  const assetIds = [...new Set([...input.mediaAssetIds, ...(input.coverAssetId ? [input.coverAssetId] : []), ...(settings?.instagram?.coverOptions ?? [])])];
  if (assetIds.length) {
    const owned = await prisma.mediaAsset.count({ where: { id: { in: assetIds }, workspaceId } });
    if (owned !== assetIds.length) return fail("Image not found");
  }
  if (input.videoUrl && !isOwnVideoUrl(input.videoUrl)) return fail("Upload the video again");
  const inDrive = input.videoUrl ? readDriveVideoUrl(input.videoUrl) : null;
  if (inDrive && !(await prisma.socialConnection.count({ where: { id: inDrive.connectionId, workspaceId } }))) return fail("Upload the video again");

  const isVideo = input.mediaKind === "REEL";
  if (!draft) {
    if (!account && input.platforms.length) return fail("Choose a client with Instagram connected, or untick Instagram and Facebook");
    if (!input.platforms.length && !conns.length) return fail("Choose at least one place to post");
    if (!input.scheduledAt) return fail("Pick a time");
    if (new Date(input.scheduledAt).getTime() < Date.now() - 5 * 60_000) return fail("Pick a time in the future");
    if (isVideo && !input.videoUrl) return fail("Upload a video first");
    if (conns.some((c) => c.platform === "youtube" || c.platform === "tiktok") && !isVideo) return fail("YouTube and TikTok need a video");
    if (conns.some((c) => c.platform === "telegram") && isVideo) return fail("Telegram takes text or images for now; untick it to post this video");
    if (conns.some((c) => c.platform === "google_business") && isVideo) return fail("Google Business takes words and a picture, not video; untick it to post this video");
    if (conns.some((c) => c.platform === "x")) {
      const words = captionFor(input.caption, settings, "x");
      if (xLength(words) > X_LIMIT) return fail("X takes up to 280 characters. Write a shorter version for it");
      if (hasLink(words) && conns.some((c) => c.platform === "x" && !c.externalId.startsWith("buffer:"))) return fail("X charges much more for a post with a link. Write a version for X without the link");
    }
    if (conns.some((c) => c.platform === "google_business")) {
      const words = captionFor(input.caption, settings, "google_business");
      if (!words.trim()) return fail("Google Business needs the words");
      if (words.length > 1500) return fail("Google Business takes up to 1,500 characters. Write a shorter version for it");
      if (hasPhone(words)) return fail("Google does not accept phone numbers in an update. Write a version without the number for Google Business");
    }
    if (conns.some((c) => c.platform === "tiktok")) {
      const problem = tiktokSettingsProblem(input.tiktokSettings);
      if (problem) return fail(problem);
    }
    const every = [...input.platforms, ...conns.map((c) => c.platform)] as SchedulePlatform[];
    const extrasProblem = settingsProblem(settings, { platforms: every, images: input.mediaAssetIds.length, isVideo });
    if (extrasProblem) return fail(extrasProblem);
    if (input.repeatEveryDays && input.repeatUntil && input.scheduledAt && new Date(input.repeatUntil) <= new Date(input.scheduledAt)) return fail("The repeat end date must be after the first post");
    const textOnly = input.platforms.length === 0 && conns.every((c) => ["linkedin", "telegram", "threads", "google_business", "x"].includes(c.platform));
    if (conns.some((c) => c.platform === "pinterest") && !isVideo && !input.mediaAssetIds.length) return fail("Pinterest needs an image or a video");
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
      // DbNull clears a value on edit; undefined would keep the old one.
      tiktokSettings: input.tiktokSettings ?? Prisma.DbNull,
      platformSettings: settings ?? Prisma.DbNull,
      tags: [...new Set(input.tags.map((t) => t.trim()))].slice(0, 10),
      teamNote: input.teamNote?.trim() || null,
      repeatEveryDays: input.repeatEveryDays ?? null,
      repeatUntil: input.repeatEveryDays && input.repeatUntil ? new Date(input.repeatUntil) : null,
      scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : new Date(),
      errorMessage: null,
    },
  };
}
