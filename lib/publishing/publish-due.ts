import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { getBaseUrl, getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken } from "@/lib/meta/oauth";
import { decodeFacebookLoginToken, metaFetch } from "@/lib/meta/facebook-login";
import { uploadToYoutube, setYoutubeThumbnail } from "@/lib/connect/youtube";
import { postToTiktok, type TiktokSettings } from "@/lib/connect/tiktok";
import { postToThreads } from "@/lib/connect/threads";
import { telegramToken, telegramPublish } from "@/lib/connect/telegram";
import { linkedinAccessToken, linkedinPublish } from "@/lib/connect/linkedin";
import { alertPostFailed } from "@/lib/publishing/alerts";

/**
 * Blizsocials scheduler: publishes posts whose time has come.
 *
 * Instagram's API has no native scheduling, so the worker calls this every
 * minute. Images are JPEGs served from /api/media/<id>; Instagram fetches them
 * by URL. One image makes a single post; two to ten make a carousel.
 * Instagram allows 50 API-published posts per account per rolling 24 hours.
 */

const MAX_ATTEMPTS = 3;

function base() {
  return `https://graph.instagram.com/${getMetaGraphApiVersion()}`;
}

async function graph<T>(method: "GET" | "POST", path: string, token: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${base()}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const response = await metaFetch(url.toString(), { method });
  const data = (await response.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!response.ok || data.error) {
    throw new Error(`Meta ${data.error?.code ?? response.status}: ${data.error?.message ?? "request failed"}`);
  }
  return data;
}

async function waitUntilReady(containerId: string, token: string, tries = 20) {
  for (let i = 0; i < tries; i++) {
    const status = await graph<{ status_code?: string }>("GET", containerId, token, { fields: "status_code" });
    if (!status.status_code || status.status_code === "FINISHED") return;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error(`Instagram could not process the media (${status.status_code})`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error("Instagram took too long to process the media");
}

async function fbGraph<T>(path: string, token: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${path}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  const response = await fetch(url.toString(), { method: "POST", body });
  const data = (await response.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!response.ok || data.error) {
    throw new Error(`Facebook ${data.error?.code ?? response.status}: ${data.error?.message ?? "request failed"}`);
  }
  return data;
}

/** Sets a custom cover on a Facebook Page video. */
async function setFacebookThumbnail(videoId: string, token: string, imageUrl: string) {
  const image = await fetch(imageUrl);
  if (!image.ok) return;
  const form = new FormData();
  form.set("source", new Blob([await image.arrayBuffer()], { type: "image/jpeg" }), "cover.jpg");
  form.set("is_preferred", "true");
  form.set("access_token", token);
  await fetch(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${videoId}/thumbnails`, { method: "POST", body: form });
}

/** Posts the images and caption to the client's Facebook Page. */
async function publishToFacebook(accessToken: string, urls: string[], caption: string): Promise<string> {
  const fb = decodeFacebookLoginToken(accessToken);
  if (!fb) throw new Error("Facebook posting needs the account connected with Continue with Facebook");
  if (urls.length === 1) {
    const res = await fbGraph<{ id: string; post_id?: string }>(`${fb.page}/photos`, fb.t, { url: urls[0], caption });
    return res.post_id ?? res.id;
  }
  const ids: string[] = [];
  for (const url of urls) {
    const photo = await fbGraph<{ id: string }>(`${fb.page}/photos`, fb.t, { url, published: "false" });
    ids.push(photo.id);
  }
  const params: Record<string, string> = { message: caption };
  ids.forEach((id, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
  const res = await fbGraph<{ id: string }>(`${fb.page}/feed`, fb.t, params);
  return res.id;
}

async function publishOne(postId: string) {
  const post = await prisma.scheduledPost.findUnique({ where: { id: postId } });
  if (!post) return;
  const platforms: string[] = post.platforms ?? [];
  // Instagram and Facebook need the client's Instagram account; a client with
  // none (LinkedIn only, say) posts to its other channels alone.
  const account = post.instagramAccountId ? await prisma.instagramAccount.findUnique({ where: { id: post.instagramAccountId } }) : null;
  const needsMeta = platforms.includes("instagram") || platforms.includes("facebook");
  if (needsMeta && !account) throw new Error("Instagram account is no longer connected");
  const token = account ? decryptToken(account.accessToken) : "";

  // Other platforms (YouTube now). Each finished id is recorded so a retry
  // never uploads twice.
  const done = { ...((post.externalPostIds as Record<string, string> | null) ?? {}) };
  for (const connectionId of post.socialConnectionIds ?? []) {
    if (done[connectionId]) continue;
    const connection = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
    if (!connection) throw new Error("A connected account was removed");
    if (connection.platform === "youtube") {
      if (!post.videoUrl) throw new Error("YouTube needs a video");
      done[connectionId] = await uploadToYoutube(connection.id, post.videoUrl, post.caption, post.youtubePrivacy === "unlisted" || post.youtubePrivacy === "private" ? post.youtubePrivacy : "public", post.youtubeTitle);
      if (post.coverAssetId) {
        // A custom thumbnail needs a verified YouTube channel; never fail the post over it.
        await setYoutubeThumbnail(connection.id, done[connectionId], `${getBaseUrl()}/api/media/${post.coverAssetId}`).catch(() => {});
      }
    }
    if (connection.platform === "tiktok") {
      if (!post.videoUrl) throw new Error("TikTok needs a video");
      done[connectionId] = await postToTiktok(connection.id, post.videoUrl, post.caption, (post.tiktokSettings as TiktokSettings | null) ?? null);
    }
    if (connection.platform === "linkedin") {
      if (post.mediaKind === "REEL") throw new Error("LinkedIn video posting is not switched on yet; post text or images");
      const imageUrls = post.mediaAssetIds.map((id: string) => `${getBaseUrl()}/api/media/${id}`);
      const liToken = await linkedinAccessToken(connection.id);
      done[connectionId] = await linkedinPublish(liToken, connection.externalId, post.caption, { imageUrls });
    }
    if (connection.platform === "threads") {
      const images = post.mediaKind === "REEL" ? [] : post.mediaAssetIds.map((id: string) => `${getBaseUrl()}/api/media/${id}`);
      done[connectionId] = await postToThreads(connection.id, post.caption, { images, video: post.mediaKind === "REEL" ? post.videoUrl : null });
    }
    if (connection.platform === "telegram") {
      if (post.mediaKind === "REEL") throw new Error("Telegram video posting is not switched on yet; post text or images");
      const imageUrls = post.mediaAssetIds.map((id: string) => `${getBaseUrl()}/api/media/${id}`);
      done[connectionId] = await telegramPublish(await telegramToken(connection.id), connection.externalId, post.caption, imageUrls);
    }
    await prisma.scheduledPost.update({ where: { id: post.id }, data: { externalPostIds: done } });
  }

  // Facebook first is not required; each platform is skipped once done so a
  // retry never posts twice.
  if (platforms.includes("facebook") && !post.facebookPostId) {
    let fbId: string;
    if (post.mediaKind === "REEL" && post.videoUrl) {
      const fb = decodeFacebookLoginToken(token);
      if (!fb) throw new Error("Facebook posting needs the account connected with Continue with Facebook");
      const res = await fbGraph<{ id: string }>(`${fb.page}/videos`, fb.t, { file_url: post.videoUrl, description: post.caption });
      fbId = res.id;
      if (post.coverAssetId) await setFacebookThumbnail(res.id, fb.t, `${getBaseUrl()}/api/media/${post.coverAssetId}`).catch(() => {});
    } else {
      const urlsForFb = post.mediaAssetIds.map((id: string) => `${getBaseUrl()}/api/media/${id}`);
      fbId = await publishToFacebook(token, urlsForFb, post.caption);
    }
    await prisma.scheduledPost.update({ where: { id: post.id }, data: { facebookPostId: fbId } });
  }
  if (!platforms.includes("instagram") || post.publishedMediaId) {
    await prisma.scheduledPost.update({
      where: { id: post.id },
      data: { status: "PUBLISHED", publishedAt: new Date(), errorMessage: null },
    });
    return;
  }
  if (!account) throw new Error("Instagram account is no longer connected");
  const ig = account.instagramId;
  const urls = post.mediaAssetIds.map((id: string) => `${getBaseUrl()}/api/media/${id}`);

  // A retry after a crash: the earlier attempt may have reached Instagram
  // before we could record it. Look for it first so we never post twice.
  if (post.attempts > 1) {
    const recent = await graph<{ data?: Array<{ id: string; caption?: string; timestamp?: string; permalink?: string }> }>(
      "GET", `${ig}/media`, token, { fields: "id,caption,timestamp,permalink", limit: "10" },
    ).catch(() => ({ data: [] }));
    const since = post.scheduledAt.getTime() - 6 * 60 * 60 * 1000;
    const match = (recent.data ?? []).find(
      (m) => (m.caption ?? "").trim() === post.caption.trim() && m.timestamp && new Date(m.timestamp).getTime() >= since,
    );
    if (match) {
      await prisma.scheduledPost.update({
        where: { id: post.id },
        data: { status: "PUBLISHED", publishedMediaId: match.id, permalink: match.permalink ?? null, publishedAt: new Date(), errorMessage: null },
      });
      return;
    }
  }

  let creationId: string;
  if (post.mediaKind === "REEL" && post.videoUrl) {
    // Use the container prepared before the posting time when it still
    // matches the post and Instagram has not rejected or expired it.
    const prepared = await usablePrepared(post, token);
    if (prepared) {
      creationId = prepared;
    } else {
      const container = await graph<{ id: string }>("POST", `${ig}/media`, token, reelParams(post));
      creationId = container.id;
    }
    // Videos take a while for Instagram to process: up to about 5 minutes.
    await waitUntilReady(creationId, token, 100);
  } else if (urls.length === 1) {
    const container = await graph<{ id: string }>("POST", `${ig}/media`, token, {
      image_url: urls[0],
      caption: post.caption,
    });
    creationId = container.id;
  } else {
    const children: string[] = [];
    for (const url of urls) {
      const child = await graph<{ id: string }>("POST", `${ig}/media`, token, {
        image_url: url,
        is_carousel_item: "true",
      });
      children.push(child.id);
    }
    for (const child of children) await waitUntilReady(child, token);
    const container = await graph<{ id: string }>("POST", `${ig}/media`, token, {
      media_type: "CAROUSEL",
      children: children.join(","),
      caption: post.caption,
    });
    creationId = container.id;
  }

  await waitUntilReady(creationId, token);
  const published = await graph<{ id: string }>("POST", `${ig}/media_publish`, token, { creation_id: creationId });
  let permalink: string | null = null;
  try {
    const media = await graph<{ permalink?: string }>("GET", published.id, token, { fields: "permalink" });
    permalink = media.permalink ?? null;
  } catch {
    // Published fine; the link is a nicety.
  }

  await prisma.scheduledPost.update({
    where: { id: post.id },
    data: { status: "PUBLISHED", publishedMediaId: published.id, permalink, publishedAt: new Date(), errorMessage: null },
  });
}

// ---------------------------------------------------------------------------
// Reels are sent to Instagram about 10 minutes before their time, so the
// processing (up to 5 minutes) is done when the minute comes and the Reel
// goes live on time. Nothing is published early: a container only becomes a
// post when media_publish is called at the scheduled time.
// ---------------------------------------------------------------------------

const PREPARE_AHEAD_MS = 10 * 60 * 1000;
/** Instagram containers expire after 24 hours; stay well inside that. */
const CONTAINER_MAX_AGE_MS = 20 * 60 * 60 * 1000;

type ReelPost = { caption: string; videoUrl: string | null; coverAssetId: string | null };

function reelParams(post: ReelPost): Record<string, string> {
  return {
    media_type: "REELS",
    video_url: post.videoUrl ?? "",
    caption: post.caption,
    share_to_feed: "true",
    ...(post.coverAssetId ? { cover_url: `${getBaseUrl()}/api/media/${post.coverAssetId}` } : {}),
  };
}

/** What the container was made from; an edit to any of these makes it stale. */
function reelKey(post: ReelPost): string {
  return createHash("sha256").update(JSON.stringify([post.caption, post.videoUrl, post.coverAssetId])).digest("hex").slice(0, 32);
}

async function usablePrepared(
  post: ReelPost & { igContainerId: string | null; igContainerKey: string | null; igContainerAt: Date | null },
  token: string,
): Promise<string | null> {
  if (!post.igContainerId || post.igContainerKey !== reelKey(post)) return null;
  if (!post.igContainerAt || Date.now() - post.igContainerAt.getTime() > CONTAINER_MAX_AGE_MS) return null;
  const status = await graph<{ status_code?: string }>("GET", post.igContainerId, token, { fields: "status_code" }).catch(() => null);
  if (!status || status.status_code === "ERROR" || status.status_code === "EXPIRED" || status.status_code === "PUBLISHED") return null;
  return post.igContainerId;
}

/** Start Instagram's processing for Reels due in the next 10 minutes. */
export async function prepareUpcomingReels(): Promise<number> {
  const now = Date.now();
  const soon = await prisma.scheduledPost.findMany({
    where: {
      status: "SCHEDULED",
      mediaKind: "REEL",
      publishedMediaId: null,
      platforms: { has: "instagram" },
      scheduledAt: { gt: new Date(now), lte: new Date(now + PREPARE_AHEAD_MS) },
    },
    orderBy: { scheduledAt: "asc" },
    take: 10,
  });
  let prepared = 0;
  for (const post of soon) {
    if (!post.videoUrl) continue;
    const key = reelKey(post);
    if (post.igContainerId && post.igContainerKey === key) continue;
    try {
      if (!post.instagramAccountId) continue;
      const account = await prisma.instagramAccount.findUnique({ where: { id: post.instagramAccountId } });
      if (!account) continue;
      const container = await graph<{ id: string }>("POST", `${account.instagramId}/media`, decryptToken(account.accessToken), reelParams(post));
      await prisma.scheduledPost.updateMany({
        where: { id: post.id, status: "SCHEDULED", publishedMediaId: null },
        data: { igContainerId: container.id, igContainerKey: key, igContainerAt: new Date() },
      });
      prepared++;
    } catch (error) {
      // Not fatal: the Reel is still sent the usual way at its time, and
      // pre-flight reports problems with the account or video.
      console.warn("[Scheduler] could not prepare Reel", post.id, error instanceof Error ? error.message : error);
    }
  }
  return prepared;
}

/** A post left in PUBLISHING this long was interrupted (worker restart or crash). */
const STUCK_AFTER_MS = 15 * 60 * 1000;
/** Posts this late are held for a person to confirm instead of going out. */
const STALE_AFTER_MS = 3 * 60 * 60 * 1000;
/** Different accounts publish side by side; one account's posts stay in order. */
const PARALLEL_ACCOUNTS = 5;

/** Puts interrupted posts back in the queue. Platforms already done are skipped on retry. */
export async function recoverStuckPosts(): Promise<number> {
  const stuck = await prisma.scheduledPost.findMany({
    where: { status: "PUBLISHING", updatedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
    select: { id: true, attempts: true },
  });
  let recovered = 0;
  for (const p of stuck) {
    const giveUp = p.attempts >= MAX_ATTEMPTS;
    const res = await prisma.scheduledPost.updateMany({
      where: { id: p.id, status: "PUBLISHING" },
      data: giveUp
        ? { status: "FAILED", errorMessage: "Publishing was interrupted several times. Check the post on the platform, then retry." }
        : { status: "SCHEDULED", errorMessage: "Publishing was interrupted; retrying." },
    });
    if (res.count) {
      recovered++;
      if (giveUp) await alertPostFailed(p.id).catch(() => {});
    }
  }
  return recovered;
}

async function publishClaimed(item: { id: string; attempts: number }): Promise<"published" | "failed" | "skipped"> {
  // Claim it so two workers never publish the same post twice.
  const claimed = await prisma.scheduledPost.updateMany({
    where: { id: item.id, status: "SCHEDULED" },
    data: { status: "PUBLISHING", attempts: { increment: 1 } },
  });
  if (!claimed.count) return "skipped";
  try {
    await publishOne(item.id);
    return "published";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    const giveUp = item.attempts + 1 >= MAX_ATTEMPTS;
    await prisma.scheduledPost.update({
      where: { id: item.id },
      data: {
        status: giveUp ? "FAILED" : "SCHEDULED",
        errorMessage: message.slice(0, 500),
        // Retry in two minutes, then again; the post is already late.
        ...(giveUp ? {} : { scheduledAt: new Date(Date.now() + 2 * 60 * 1000) }),
      },
    });
    if (giveUp) await alertPostFailed(item.id).catch(() => {});
    return "failed";
  }
}

export async function publishDuePosts(): Promise<{ published: number; failed: number; recovered: number }> {
  const recovered = await recoverStuckPosts().catch(() => 0);
  // A post that missed its time by hours (the system was down) is not posted
  // late without a person deciding: an event promo could be wrong by then.
  const stale = await prisma.scheduledPost.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lt: new Date(Date.now() - STALE_AFTER_MS) } },
    select: { id: true },
    take: 20,
  });
  for (const p of stale) {
    const res = await prisma.scheduledPost.updateMany({
      where: { id: p.id, status: "SCHEDULED" },
      data: { status: "FAILED", errorMessage: "Missed its time while the system was down. Check it is still right, then press Retry now." },
    });
    if (res.count) await alertPostFailed(p.id).catch(() => {});
  }
  const due = await prisma.scheduledPost.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } },
    orderBy: { scheduledAt: "asc" },
    take: 40,
    select: { id: true, attempts: true, instagramAccountId: true },
  });
  // One lane per account, run side by side, so a slow Reel for one client
  // never makes another client's post late.
  const lanes = new Map<string, Array<{ id: string; attempts: number }>>();
  for (const d of due) {
    const key = d.instagramAccountId ?? `post:${d.id}`;
    const lane = lanes.get(key) ?? [];
    lane.push(d);
    lanes.set(key, lane);
  }
  const queue = [...lanes.values()];
  let published = 0;
  let failed = 0;
  async function runner() {
    for (let lane = queue.shift(); lane; lane = queue.shift()) {
      for (const item of lane) {
        const r = await publishClaimed(item);
        if (r === "published") published++;
        if (r === "failed") failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL_ACCOUNTS, queue.length) }, runner));
  return { published, failed, recovered };
}
