import { deliveryUrl } from "@/lib/publishing/video-delivery";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { getBaseUrl, getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken } from "@/lib/meta/oauth";
import { decodeFacebookLoginToken, metaFetch } from "@/lib/meta/facebook-login";
import { uploadToYoutube, setYoutubeThumbnail } from "@/lib/connect/youtube";
import { postToTiktok, type TiktokSettings } from "@/lib/connect/tiktok";
import { postToThreads, threadsPermalink } from "@/lib/connect/threads";
import { telegramToken, telegramPublish } from "@/lib/connect/telegram";
import { linkedinAccessToken, linkedinPublish } from "@/lib/connect/linkedin";
import { alertPostFailed } from "@/lib/publishing/alerts";
import { createPin } from "@/lib/connect/pinterest";
import { captionFor, formatFor, type PlatformSettings } from "@/lib/schedule/platform-settings";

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

/** Posts a Story to the client's Facebook Page: one photo, or one video up to 60 seconds. */
async function publishFacebookStory(accessToken: string, imageUrl: string | null, videoUrl: string | null): Promise<string> {
  const fb = decodeFacebookLoginToken(accessToken);
  if (!fb) throw new Error("Facebook posting needs the account connected with Continue with Facebook");
  if (videoUrl) {
    const start = await fbGraph<{ video_id: string; upload_url: string }>(`${fb.page}/video_stories`, fb.t, { upload_phase: "start" });
    const up = await fetch(start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${fb.t}`, file_url: videoUrl } });
    if (!up.ok) throw new Error(`Facebook could not take the Story video (${up.status})`);
    const done = await fbGraph<{ post_id?: string }>(`${fb.page}/video_stories`, fb.t, { upload_phase: "finish", video_id: start.video_id });
    return done.post_id ?? start.video_id;
  }
  if (!imageUrl) throw new Error("A Facebook Story needs an image or a video");
  const photo = await fbGraph<{ id: string }>(`${fb.page}/photos`, fb.t, { url: imageUrl, published: "false" });
  const story = await fbGraph<{ post_id?: string }>(`${fb.page}/photo_stories`, fb.t, { photo_id: photo.id });
  return story.post_id ?? photo.id;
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
  const settings = (post.platformSettings as PlatformSettings | null) ?? null;
  const media = post.mediaAssetIds.map((id: string) => `${getBaseUrl()}/api/media/${id}`);

  // Other platforms (YouTube now). Each finished id is recorded so a retry
  // never uploads twice.
  const done = { ...((post.externalPostIds as Record<string, string> | null) ?? {}) };
  for (const connectionId of post.socialConnectionIds ?? []) {
    if (done[connectionId]) continue;
    const connection = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
    if (!connection) throw new Error("A connected account was removed");
    if (connection.platform === "youtube") {
      if (!post.videoUrl) throw new Error("YouTube needs a video");
      done[connectionId] = await uploadToYoutube(connection.id, post.videoUrl, captionFor(post.caption, settings, "youtube"), post.youtubePrivacy === "unlisted" || post.youtubePrivacy === "private" ? post.youtubePrivacy : "public", post.youtubeTitle);
      if (post.coverAssetId) {
        // A custom thumbnail needs a verified YouTube channel; never fail the post over it.
        await setYoutubeThumbnail(connection.id, done[connectionId], `${getBaseUrl()}/api/media/${post.coverAssetId}`).catch(() => {});
      }
    }
    if (connection.platform === "tiktok") {
      if (!post.videoUrl) throw new Error("TikTok needs a video");
      done[connectionId] = await postToTiktok(connection.id, post.videoUrl, captionFor(post.caption, settings, "tiktok"), (post.tiktokSettings as TiktokSettings | null) ?? null);
    }
    if (connection.platform === "linkedin") {
      const liToken = await linkedinAccessToken(connection.id);
      const isVideo = post.mediaKind === "REEL";
      if (isVideo && !post.videoUrl) throw new Error("LinkedIn needs the video file");
      done[connectionId] = await linkedinPublish(liToken, connection.externalId, captionFor(post.caption, settings, "linkedin"), isVideo ? { videoUrl: post.videoUrl } : { imageUrls: media });
    }
    if (connection.platform === "threads") {
      const images = post.mediaKind === "REEL" ? [] : media;
      done[connectionId] = await postToThreads(connection.id, captionFor(post.caption, settings, "threads"), { images, video: post.mediaKind === "REEL" ? post.videoUrl : null });
    }
    if (connection.platform === "telegram") {
      if (post.mediaKind === "REEL") throw new Error("Telegram video posting is not switched on yet; post text or images");
      done[connectionId] = await telegramPublish(await telegramToken(connection.id), connection.externalId, captionFor(post.caption, settings, "telegram"), media);
    }
    if (connection.platform === "pinterest") {
      const pin = settings?.pinterest ?? {};
      if (!pin.boardId) throw new Error("Choose a Pinterest board for this post");
      done[connectionId] = await createPin(connection.id, {
        boardId: pin.boardId,
        description: captionFor(post.caption, settings, "pinterest"),
        title: pin.title,
        link: pin.link,
        altText: pin.altText,
        imageUrls: post.mediaKind === "REEL" ? [] : media,
        videoUrl: post.mediaKind === "REEL" ? post.videoUrl : null,
        coverUrl: post.coverAssetId ? `${getBaseUrl()}/api/media/${post.coverAssetId}` : null,
      });
    }
    await prisma.scheduledPost.update({ where: { id: post.id }, data: { externalPostIds: done } });
    if (connection.platform === "threads") {
      // Persist the published ID first so a link lookup cannot cause a duplicate.
      const link = await threadsPermalink(connection.id, done[connectionId]).catch(() => null);
      if (link?.startsWith("https://")) {
        done[connectionId] = link;
        await prisma.scheduledPost.update({ where: { id: post.id }, data: { externalPostIds: done } });
      }
    }
  }

  // Facebook first is not required; each platform is skipped once done so a
  // retry never posts twice.
  if (platforms.includes("facebook") && !post.facebookPostId) {
    let fbId: string;
    const fbCaption = captionFor(post.caption, settings, "facebook");
    if (formatFor(settings, "facebook") === "STORY") {
      fbId = await publishFacebookStory(token, media[0] ?? null, post.mediaKind === "REEL" && post.videoUrl ? await deliveryUrl(post.videoUrl) : null);
    } else if (post.mediaKind === "REEL" && post.videoUrl) {
      const fb = decodeFacebookLoginToken(token);
      if (!fb) throw new Error("Facebook posting needs the account connected with Continue with Facebook");
      const res = await fbGraph<{ id: string }>(`${fb.page}/videos`, fb.t, { file_url: await deliveryUrl(post.videoUrl), description: fbCaption });
      fbId = res.id;
      if (post.coverAssetId) await setFacebookThumbnail(res.id, fb.t, `${getBaseUrl()}/api/media/${post.coverAssetId}`).catch(() => {});
    } else {
      fbId = await publishToFacebook(token, media, fbCaption);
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
  const urls = media;
  const igCaption = captionFor(post.caption, settings, "instagram");
  const story = formatFor(settings, "instagram") === "STORY";
  const collaborators: Record<string, string> = !story && settings?.instagram?.collaborators?.length ? { collaborators: JSON.stringify(settings.instagram.collaborators.slice(0, 3)) } : {};

  // A retry after a crash: the earlier attempt may have reached Instagram
  // before we could record it. Look for it first so we never post twice.
  // Stories carry no caption to match on, so this check is for feed posts and Reels.
  if (post.attempts > 1 && !story) {
    const recent = await graph<{ data?: Array<{ id: string; caption?: string; timestamp?: string; permalink?: string }> }>(
      "GET", `${ig}/media`, token, { fields: "id,caption,timestamp,permalink", limit: "10" },
    ).catch(() => ({ data: [] }));
    const since = post.scheduledAt.getTime() - 6 * 60 * 60 * 1000;
    const match = (recent.data ?? []).find(
      (m) => (m.caption ?? "").trim() === igCaption.trim() && m.timestamp && new Date(m.timestamp).getTime() >= since,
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
  if (story) {
    // Stories: one image or one video, no caption.
    const container = await graph<{ id: string }>("POST", `${ig}/media`, token, post.mediaKind === "REEL" && post.videoUrl
      ? { media_type: "STORIES", video_url: await deliveryUrl(post.videoUrl) }
      : { media_type: "STORIES", image_url: urls[0] ?? "" });
    creationId = container.id;
    if (post.mediaKind === "REEL") await waitUntilReady(creationId, token, 100);
  } else if (post.mediaKind === "REEL" && post.videoUrl) {
    // Use the container prepared before the posting time when it still
    // matches the post and Instagram has not rejected or expired it.
    const prepared = await usablePrepared(post, token);
    if (prepared) {
      creationId = prepared;
    } else {
      const container = await graph<{ id: string }>("POST", `${ig}/media`, token, await reelRequest(post));
      creationId = container.id;
    }
    // Videos take a while for Instagram to process: up to about 5 minutes.
    await waitUntilReady(creationId, token, 100);
  } else if (urls.length === 1) {
    const container = await graph<{ id: string }>("POST", `${ig}/media`, token, {
      image_url: urls[0],
      caption: igCaption,
      ...collaborators,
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
      caption: igCaption,
      ...collaborators,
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

  // The first comment (often the hashtags). The post is already out, so a
  // failure here is noted on the post instead of failing it.
  let note: string | null = null;
  const firstComment = !story ? settings?.instagram?.firstComment?.trim() : "";
  if (firstComment) {
    await graph("POST", `${published.id}/comments`, token, { message: firstComment.slice(0, 2200) }).catch((e: unknown) => {
      note = `Posted, but the first comment could not be added (${e instanceof Error ? e.message : "Instagram refused it"}). Add it on Instagram.`;
    });
  }

  await prisma.scheduledPost.update({
    where: { id: post.id },
    data: { status: "PUBLISHED", publishedMediaId: published.id, permalink, publishedAt: new Date(), errorMessage: note },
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

type ReelPost = { caption: string; videoUrl: string | null; coverAssetId: string | null; platformSettings: unknown };

function reelParams(post: ReelPost): Record<string, string> {
  const settings = (post.platformSettings as PlatformSettings | null) ?? null;
  const collaborators = settings?.instagram?.collaborators?.slice(0, 3) ?? [];
  const trial = settings?.instagram?.trial;
  return {
    media_type: "REELS",
    video_url: post.videoUrl ?? "",
    caption: captionFor(post.caption, settings, "instagram"),
    // A trial reel goes to non-followers first, so it is not shared to the feed.
    ...(trial ? { trial_params: JSON.stringify({ graduation_strategy: trial }) } : { share_to_feed: "true" }),
    ...(post.coverAssetId ? { cover_url: `${getBaseUrl()}/api/media/${post.coverAssetId}` } : {}),
    ...(collaborators.length ? { collaborators: JSON.stringify(collaborators) } : {}),
  };
}

/** The same settings with the address Instagram collects the video from. It changes each time, so it stays out of reelKey. */
async function reelRequest(post: ReelPost): Promise<Record<string, string>> {
  return { ...reelParams(post), video_url: post.videoUrl ? await deliveryUrl(post.videoUrl) : "" };
}

/** What the container was made from; an edit to any of these makes it stale. */
function reelKey(post: ReelPost): string {
  const p = reelParams(post);
  return createHash("sha256").update(JSON.stringify([p.caption, post.videoUrl, post.coverAssetId, p.collaborators ?? "", p.trial_params ?? ""])).digest("hex").slice(0, 32);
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
    // A Story is made at its time (it is not a Reel container).
    if (formatFor(post.platformSettings as PlatformSettings | null, "instagram") === "STORY") continue;
    const key = reelKey(post);
    if (post.igContainerId && post.igContainerKey === key) continue;
    try {
      if (!post.instagramAccountId) continue;
      const account = await prisma.instagramAccount.findUnique({ where: { id: post.instagramAccountId } });
      if (!account) continue;
      const container = await graph<{ id: string }>("POST", `${account.instagramId}/media`, decryptToken(account.accessToken), await reelRequest(post));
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

/** A restart is not the post's fault, so it gets this many extra tries before a person is asked. */
const INTERRUPTIONS_ALLOWED = 3;

/** Posts this process is sending right now. */
const inHand = new Set<string>();
let closing = false;

/**
 * Called when the worker is told to stop (every release does this). Takes no
 * new posts, gives the ones being sent time to finish, and hands back the rest
 * so the next worker picks them up in seconds, not after STUCK_AFTER_MS.
 */
export async function finishPublishing(waitMs = 20_000): Promise<number> {
  closing = true;
  const end = Date.now() + waitMs;
  while (inHand.size && Date.now() < end) await new Promise((r) => setTimeout(r, 250));
  if (!inHand.size) return 0;
  // `attempts` stays as it is: above 1 makes the next try look for the post on Instagram first, so it never goes out twice.
  const back = await prisma.scheduledPost.updateMany({ where: { id: { in: [...inHand] }, status: "PUBLISHING" }, data: { status: "SCHEDULED", errorMessage: "Publishing was interrupted; retrying." } });
  return back.count;
}

/** Puts interrupted posts back in the queue. Platforms already done are skipped on retry. */
export async function recoverStuckPosts(): Promise<number> {
  const stuck = await prisma.scheduledPost.findMany({
    where: { status: "PUBLISHING", updatedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
    select: { id: true, attempts: true },
  });
  let recovered = 0;
  for (const p of stuck) {
    const giveUp = p.attempts >= MAX_ATTEMPTS + INTERRUPTIONS_ALLOWED;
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

/**
 * Evergreen posts: once a repeating post is out, the same post is scheduled
 * again N days after its planned time (skipping ahead past now if the system
 * was down), until the end date. Only the next one exists at any time, and a
 * second call never makes a duplicate.
 */
export async function scheduleRepeat(postId: string): Promise<string | null> {
  const post = await prisma.scheduledPost.findUnique({ where: { id: postId } });
  if (!post || post.status !== "PUBLISHED" || !post.repeatEveryDays) return null;
  const rootId = post.repeatOfId ?? post.id;
  const step = post.repeatEveryDays * 24 * 60 * 60 * 1000;
  // Retries move scheduledAt forward by minutes; the series keeps its own time of day.
  const planned = post.publishedAt && Math.abs(post.publishedAt.getTime() - post.scheduledAt.getTime()) < 6 * 3600_000 ? post.scheduledAt : post.publishedAt ?? post.scheduledAt;
  let next = planned.getTime() + step;
  while (next < Date.now() + 5 * 60_000) next += step;
  if (post.repeatUntil && next > post.repeatUntil.getTime()) return null;
  const exists = await prisma.scheduledPost.findFirst({
    where: { workspaceId: post.workspaceId, OR: [{ repeatOfId: rootId }, { id: rootId }], status: { in: ["SCHEDULED", "PUBLISHING", "DRAFT"] }, scheduledAt: { gt: planned } },
    select: { id: true },
  });
  if (exists) return exists.id;
  const copy = await prisma.scheduledPost.create({
    data: {
      workspaceId: post.workspaceId,
      instagramAccountId: post.instagramAccountId,
      caption: post.caption,
      mediaAssetIds: post.mediaAssetIds,
      platforms: post.platforms,
      socialConnectionIds: post.socialConnectionIds,
      youtubePrivacy: post.youtubePrivacy,
      youtubeTitle: post.youtubeTitle,
      tiktokSettings: post.tiktokSettings ?? undefined,
      platformSettings: post.platformSettings ?? undefined,
      tags: post.tags,
      teamNote: post.teamNote,
      mediaKind: post.mediaKind,
      videoUrl: post.videoUrl,
      coverAssetId: post.coverAssetId,
      scheduledAt: new Date(next),
      status: "SCHEDULED",
      repeatEveryDays: post.repeatEveryDays,
      repeatUntil: post.repeatUntil,
      repeatOfId: rootId,
    } as never,
  });
  return copy.id;
}

async function publishClaimed(item: { id: string; attempts: number }): Promise<"published" | "failed" | "skipped"> {
  if (closing) return "skipped";
  // Claim it so two workers never publish the same post twice.
  const claimed = await prisma.scheduledPost.updateMany({
    where: { id: item.id, status: "SCHEDULED" },
    data: { status: "PUBLISHING", attempts: { increment: 1 } },
  });
  if (!claimed.count) return "skipped";
  inHand.add(item.id);
  try {
    await publishOne(item.id);
    await scheduleRepeat(item.id).catch((e) => console.warn("[Scheduler] could not schedule the repeat", item.id, e instanceof Error ? e.message : e));
    return "published";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    // Pinterest Trial apps cannot create production Pins. Repeating the same
    // request cannot fix an app-tier restriction and obscures the real gate.
    const trialPinBlocked = message.includes("Pinterest: Apps with Trial access may not create Pins in production");
    const giveUp = trialPinBlocked || item.attempts + 1 >= MAX_ATTEMPTS;
    await prisma.scheduledPost.update({
      where: { id: item.id },
      data: {
        status: giveUp ? "FAILED" : "SCHEDULED",
        errorMessage: (trialPinBlocked
          ? "Pinterest publishing needs Standard access. This app is still on Trial; no Pin was published. Complete Pinterest's access review before retrying."
          : message).slice(0, 500),
        // Retry in two minutes, then again; the post is already late.
        ...(giveUp ? {} : { scheduledAt: new Date(Date.now() + 2 * 60 * 1000) }),
      },
    });
    if (giveUp) await alertPostFailed(item.id).catch(() => {});
    return "failed";
  } finally {
    inHand.delete(item.id);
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
