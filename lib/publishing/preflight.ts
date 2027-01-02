import { videoReachable } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken } from "@/lib/meta/oauth";
import { metaFetch } from "@/lib/meta/facebook-login";
import { linkedinAccessToken } from "@/lib/connect/linkedin";
import { tiktokAccessToken } from "@/lib/connect/tiktok";
import { youtubeAccessToken } from "@/lib/connect/youtube";
import { pinterestAccessToken } from "@/lib/connect/pinterest";
import { xAccessToken } from "@/lib/connect/x";
import { bufferReady, isBuffer } from "@/lib/connect/buffer";
import { googleBusinessAccessToken } from "@/lib/connect/google-business";
import { threadsAccessToken } from "@/lib/connect/threads";
import { settingsProblem, type PlatformSettings } from "@/lib/schedule/platform-settings";
import type { SchedulePlatform } from "@/lib/schedule/media-fit";
import { alertPostWarning } from "@/lib/publishing/alerts";

/**
 * Blizsocials pre-flight: checks every post due in the next 24 hours while
 * there is still time to fix it, instead of finding out at posting time.
 * Problems are written on the post (shown on the Schedule page) and, inside
 * the last two hours, pushed to the team's phones once.
 */

export const PREFLIGHT_PREFIX = "Needs attention: ";
const WINDOW_MS = 24 * 60 * 60 * 1000;
const ALERT_WITHIN_MS = 2 * 60 * 60 * 1000;
/** Instagram allows 50 API-published posts per account in a rolling 24 hours. */
const IG_DAILY_LIMIT = 50;
/** Warnings already pushed, so the team hears about each problem once. */
const alerted = new Set<string>();

async function igGet<T>(path: string, token: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`https://graph.instagram.com/${getMetaGraphApiVersion()}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await metaFetch(url.toString(), { method: "GET" });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } };
  if (!res.ok || data.error) throw new Error(`Meta ${data.error?.code ?? res.status}: ${data.error?.message ?? "request failed"}`);
  return data;
}

type Due = { id: string; instagramAccountId: string | null; mediaAssetIds: string[]; mediaKind: string; videoUrl: string | null; socialConnectionIds: string[]; platforms: string[]; scheduledAt: Date; errorMessage: string | null; platformSettings: unknown };

/** Returns the problems found for one post, in plain words. */
async function checkPost(post: Due, accountProblem: Map<string, string | null>, scheduledPerAccount: Map<string, number>): Promise<string[]> {
  const problems: string[] = [];
  const accountIssue = post.instagramAccountId ? accountProblem.get(post.instagramAccountId) : null;
  if (accountIssue) problems.push(accountIssue);

  if (post.mediaKind === "REEL") {
    if (!post.videoUrl) problems.push("The Reel has no video attached.");
    else {
      if (!(await videoReachable(post.videoUrl))) problems.push("The video file can no longer be reached. Upload it again.");
    }
  } else if (post.mediaAssetIds.length) {
    const found = await prisma.mediaAsset.count({ where: { id: { in: post.mediaAssetIds } } });
    if (found < post.mediaAssetIds.length) problems.push("An image on this post is missing. Upload it again.");
  } else if (post.platforms.includes("instagram")) {
    problems.push("Instagram needs at least one image or a video.");
  }

  const platformsHere: string[] = [...post.platforms];
  for (const connectionId of post.socialConnectionIds) {
    const c = await prisma.socialConnection.findUnique({ where: { id: connectionId }, select: { platform: true, name: true, externalId: true } });
    if (!c) {
      problems.push("One of the selected accounts was disconnected. Reconnect it or untick it.");
      continue;
    }
    platformsHere.push(c.platform);
    if ((c.platform === "youtube" || c.platform === "tiktok") && !post.videoUrl) problems.push(`${c.name} (${c.platform}) needs a video.`);
    try {
      if (c.platform === "youtube") await youtubeAccessToken(connectionId);
      if (c.platform === "tiktok") await tiktokAccessToken(connectionId);
      if (c.platform === "linkedin") await linkedinAccessToken(connectionId);
      if (c.platform === "pinterest") await pinterestAccessToken(connectionId);
      if (c.platform === "x") await (isBuffer(c.externalId) ? bufferReady : xAccessToken)(connectionId);
      if (c.platform === "google_business") await googleBusinessAccessToken(connectionId);
      if (c.platform === "threads") await threadsAccessToken(connectionId);
    } catch {
      problems.push(`${c.name} (${c.platform}) login has expired. Reconnect it on the Clients page.`);
    }
  }

  const extras = settingsProblem(post.platformSettings as PlatformSettings | null, { platforms: platformsHere as SchedulePlatform[], images: post.mediaAssetIds.length, isVideo: post.mediaKind === "REEL" });
  if (extras) problems.push(`${extras}.`);

  const planned = post.instagramAccountId ? scheduledPerAccount.get(post.instagramAccountId) ?? 0 : 0;
  if (post.platforms.includes("instagram") && planned > IG_DAILY_LIMIT)
    problems.push(`More than ${IG_DAILY_LIMIT} Instagram posts are planned for this account within 24 hours; Instagram will refuse the extra ones.`);
  return problems;
}

export async function runPreflight(): Promise<{ checked: number; flagged: number }> {
  const now = Date.now();
  const due: Due[] = await prisma.scheduledPost.findMany({
    where: { status: "SCHEDULED", scheduledAt: { gte: new Date(now), lte: new Date(now + WINDOW_MS) } },
    select: { id: true, instagramAccountId: true, mediaAssetIds: true, mediaKind: true, videoUrl: true, socialConnectionIds: true, platforms: true, scheduledAt: true, errorMessage: true, platformSettings: true },
    take: 300,
  });

  // One login check per Instagram account, not per post.
  const accountProblem = new Map<string, string | null>();
  const scheduledPerAccount = new Map<string, number>();
  for (const p of due) if (p.instagramAccountId) scheduledPerAccount.set(p.instagramAccountId, (scheduledPerAccount.get(p.instagramAccountId) ?? 0) + 1);
  for (const accountId of scheduledPerAccount.keys()) {
    const account = await prisma.instagramAccount.findUnique({ where: { id: accountId }, select: { instagramId: true, accessToken: true } });
    if (!account) {
      accountProblem.set(accountId, "The Instagram account was removed. Reconnect it on the Clients page.");
      continue;
    }
    try {
      const token = decryptToken(account.accessToken);
      const usage = await igGet<{ data?: Array<{ quota_usage?: number }> }>(`${account.instagramId}/content_publishing_limit`, token, { fields: "quota_usage" });
      const used = usage.data?.[0]?.quota_usage ?? 0;
      scheduledPerAccount.set(accountId, (scheduledPerAccount.get(accountId) ?? 0) + used);
      accountProblem.set(accountId, null);
    } catch (error) {
      const m = error instanceof Error ? error.message : "";
      accountProblem.set(accountId, /190|expired|invalidated|session/i.test(m)
        ? "The Instagram login has expired. Reconnect it on the Clients page before posting time."
        : null);
    }
  }

  let flagged = 0;
  for (const post of due) {
    const problems = await checkPost(post, accountProblem, scheduledPerAccount).catch(() => [] as string[]);
    const message = problems.length ? PREFLIGHT_PREFIX + problems.join(" ") : null;
    const previous = post.errorMessage?.startsWith(PREFLIGHT_PREFIX) ? post.errorMessage : null;
    // Never overwrite a real publishing error (a retry in progress); only manage our own note.
    if (message !== previous && !(post.errorMessage && !previous)) {
      await prisma.scheduledPost.updateMany({ where: { id: post.id, status: "SCHEDULED" }, data: { errorMessage: message } });
    }
    if (!message) continue;
    flagged++;
    const key = `${post.id}:${message}`;
    if (post.scheduledAt.getTime() - now <= ALERT_WITHIN_MS && !alerted.has(key)) {
      alerted.add(key);
      await alertPostWarning(post.id, problems).catch(() => {});
    }
  }
  return { checked: due.length, flagged };
}
