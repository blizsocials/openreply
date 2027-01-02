import { deliveryUrl } from "@/lib/publishing/video-delivery";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { getBaseUrl, getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken } from "@/lib/meta/oauth";
import { decodeFacebookLoginToken, metaFetch } from "@/lib/meta/facebook-login";
import { uploadToYoutube, setYoutubeThumbnail } from "@/lib/connect/youtube";
import { postToTiktok, type TiktokSettings } from "@/lib/connect/tiktok";
import { findOnThreads, postToThreads, threadsPermalink } from "@/lib/connect/threads";
import { telegramToken, telegramPublish } from "@/lib/connect/telegram";
import { linkedinAccessToken, linkedinPublish } from "@/lib/connect/linkedin";
import { alertPostFailed } from "@/lib/publishing/alerts";
import { CONFIRMED, sendOnce, Unconfirmed, type Ids, type Note } from "@/lib/publishing/send-once";
import { createPin } from "@/lib/connect/pinterest";
import { findOnX, postToX } from "@/lib/connect/x";
import { findOnBuffer, isBuffer, postToBufferX } from "@/lib/connect/buffer";
import { findZernioTiktok, isZernio } from "@/lib/connect/zernio-tiktok";
import { createGoogleBusinessPost, findGoogleBusinessPost } from "@/lib/connect/google-business";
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
async function publishToFacebook(accessToken: string, urls: string[], caption: string, beforePublic: () => Promise<void>): Promise<string> {
  const fb = decodeFacebookLoginToken(accessToken);
  if (!fb) throw new Error("Facebook posting needs the account connected with Continue with Facebook");
  if (urls.length === 1) {
    await beforePublic();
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
  await beforePublic();
  const res = await fbGraph<{ id: string }>(`${fb.page}/feed`, fb.t, params);
  return res.id;
}

/** Posts a Story to the client's Facebook Page: one photo, or one video up to 60 seconds. */
async function publishFacebookStory(accessToken: string, imageUrl: string | null, videoUrl: string | null, beforePublic: () => Promise<void>): Promise<string> {
  const fb = decodeFacebookLoginToken(accessToken);
  if (!fb) throw new Error("Facebook posting needs the account connected with Continue with Facebook");
  if (videoUrl) {
    const start = await fbGraph<{ video_id: string; upload_url: string }>(`${fb.page}/video_stories`, fb.t, { upload_phase: "start" });
    const up = await fetch(start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${fb.t}`, file_url: videoUrl } });
    if (!up.ok) throw new Error(`Facebook could not take the Story video (${up.status})`);
    await beforePublic();
    const done = await fbGraph<{ post_id?: string }>(`${fb.page}/video_stories`, fb.t, { upload_phase: "finish", video_id: start.video_id });
    return done.post_id ?? start.video_id;
  }
  if (!imageUrl) throw new Error("A Facebook Story needs an image or a video");
  const photo = await fbGraph<{ id: string }>(`${fb.page}/photos`, fb.t, { url: imageUrl, published: "false" });
  await beforePublic();
  const story = await fbGraph<{ post_id?: string }>(`${fb.page}/photo_stories`, fb.t, { photo_id: photo.id });
  return story.post_id ?? photo.id;
}

/** The Page's own recent posts, to see whether one with these words is already there. */
async function findOnFacebook(accessToken: string, caption: string, since: number): Promise<string | null | undefined> {
  const fb = decodeFacebookLoginToken(accessToken);
  if (!fb || !caption.trim()) return undefined;
  const url = new URL(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${fb.page}/published_posts`);
  url.searchParams.set("fields", "id,message,created_time"); url.searchParams.set("limit", "25"); url.searchParams.set("access_token", fb.t);
  const r = await fetch(url), d = (await r.json()) as { data?: { id: string; message?: string; created_time?: string }[] };
  if (!r.ok || !d.data) return undefined;
  return d.data.find((p) => (p.message ?? "").trim() === caption.trim() && p.created_time && Date.parse(p.created_time) >= since)?.id ?? null;
}

/** Instagram's recent posts, for the same question. */
async function findOnInstagram(ig: string, token: string, caption: string, since: number) {
  const recent = await graph<{ data?: Array<{ id: string; caption?: string; timestamp?: string; permalink?: string }> }>("GET", `${ig}/media`, token, { fields: "id,caption,timestamp,permalink", limit: "25" });
  return (recent.data ?? []).find((m) => (m.caption ?? "").trim() === caption.trim() && m.timestamp && Date.parse(m.timestamp) >= since) ?? null;
}

const LABEL: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", linkedin: "LinkedIn", threads: "Threads", telegram: "Telegram", pinterest: "Pinterest", google_business: "Google Business", x: "X" };
/** What went wrong on each platform that did not go out. `hold` when only a person can settle it. */
class NotAllOut extends Error {
  hold: boolean;
  constructor(readonly causes: unknown[]) {
    super(causes.map((e) => (e instanceof Error ? e.message : "Unknown error")).join(" "));
    this.hold = causes.every((e) => e instanceof Unconfirmed);
  }
}

async function publishOne(postId: string) {
  const found = await prisma.scheduledPost.findUnique({ where: { id: postId } });
  if (!found) return;
  const post = found;
  const platforms: string[] = post.platforms ?? [];
  // Instagram and Facebook need the client's Instagram account; a client with
  // none (LinkedIn only, say) posts to its other channels alone.
  const account = post.instagramAccountId ? await prisma.instagramAccount.findUnique({ where: { id: post.instagramAccountId } }) : null;
  const needsMeta = platforms.includes("instagram") || platforms.includes("facebook");
  if (needsMeta && !account) throw new Error("Instagram account is no longer connected");
  const token = account ? decryptToken(account.accessToken) : "";
  const settings = (post.platformSettings as PlatformSettings | null) ?? null;
  const media = post.mediaAssetIds.map((id: string) => `${getBaseUrl()}/api/media/${id}`);

  // Each platform is tried on its own, so one that is down never keeps the
  // post off the others. Finished ids are recorded, so a retry skips them.
  const done: Ids = { ...((post.externalPostIds as Ids | null) ?? {}) };
  const save = async (ids: Ids) => { await prisma.scheduledPost.update({ where: { id: post.id }, data: { externalPostIds: { ...ids } } }); };
  const failed: unknown[] = [];
  // Our own first try has nothing to look for; any later one does.
  const again = post.attempts > 1, made = post.createdAt.getTime();
  const isVideo = post.mediaKind === "REEL";
  for (const connectionId of post.socialConnectionIds ?? []) {
    if (done[connectionId]) continue;
    try {
      const connection = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
      if (!connection) throw new Error("A connected account was removed");
      const name = `${LABEL[connection.platform] ?? connection.platform} (${connection.name})`;
      const words = (p: Parameters<typeof captionFor>[2]) => captionFor(post.caption, settings, p);
      await sendOnce({
        key: connectionId, name, ids: done, save,
        ...(connection.platform === "threads" ? { look: (n: Note) => (n.ref ? findOnThreads(connection.id, n.ref, words("threads")) : Promise.resolve(undefined)) } : {}),
        ...(connection.platform === "tiktok" && isZernio(connection.externalId) ? { look: (n: Note) => findZernioTiktok(connection.id, n.ref) } : {}),
        ...(isBuffer(connection.externalId) ? { look: (n: Note) => findOnBuffer(connection.id, words(connection.platform === "x" ? "x" : "tiktok"), n.at - 60_000) } : {}),
        ...(connection.platform === "x" && !isBuffer(connection.externalId) ? { look: (n: Note) => findOnX(connection.id, connection.externalId, words("x"), n.at - 60_000) } : {}),
        ...(connection.platform === "google_business" ? { look: (n: Note) => findGoogleBusinessPost(connection.id, words("google_business"), n.at - 60_000) } : {}),
        send: async (beforePublic) => {
          switch (connection.platform) {
            case "youtube":
              if (!post.videoUrl) throw new Error("YouTube needs a video");
              return uploadToYoutube(connection.id, post.videoUrl, words("youtube"), post.youtubePrivacy === "unlisted" || post.youtubePrivacy === "private" ? post.youtubePrivacy : "public", post.youtubeTitle, beforePublic);
            case "tiktok":
              if (!post.videoUrl) throw new Error("TikTok needs a video");
              return postToTiktok(connection.id, post.videoUrl, words("tiktok"), (post.tiktokSettings as TiktokSettings | null) ?? null, beforePublic);
            case "linkedin": {
              const liToken = await linkedinAccessToken(connection.id);
              if (isVideo && !post.videoUrl) throw new Error("LinkedIn needs the video file");
              return linkedinPublish(liToken, connection.externalId, words("linkedin"), isVideo ? { videoUrl: post.videoUrl } : { imageUrls: media }, beforePublic);
            }
            case "threads":
              return postToThreads(connection.id, words("threads"), { images: isVideo ? [] : media, video: isVideo ? post.videoUrl : null }, beforePublic);
            case "telegram":
              if (isVideo) throw new Error("Telegram video posting is not switched on yet; post text or images");
              return telegramPublish(await telegramToken(connection.id), connection.externalId, words("telegram"), media, beforePublic);
            case "x":
              if (isBuffer(connection.externalId)) return postToBufferX(connection.id, words("x"), { images: isVideo ? [] : media, video: isVideo && post.videoUrl ? await deliveryUrl(post.videoUrl) : null }, beforePublic);
              return postToX(connection.id, words("x"), { images: isVideo ? [] : media, video: isVideo ? post.videoUrl : null }, beforePublic);
            case "google_business":
              if (isVideo) throw new Error("Google Business takes words and a picture, not video");
              return createGoogleBusinessPost(connection.id, words("google_business"), media[0] ?? null, beforePublic);
            case "pinterest": {
              const pin = settings?.pinterest ?? {};
              if (!pin.boardId) throw new Error("Choose a Pinterest board for this post");
              return createPin(connection.id, {
                boardId: pin.boardId,
                description: words("pinterest"),
                title: pin.title,
                link: pin.link,
                altText: pin.altText,
                imageUrls: isVideo ? [] : media,
                videoUrl: isVideo ? post.videoUrl : null,
                coverUrl: post.coverAssetId ? `${getBaseUrl()}/api/media/${post.coverAssetId}` : null,
              }, beforePublic);
            }
            default: throw new Error(`Posting to ${connection.platform} is not available`);
          }
        },
      });
      // Extras after it is out. None of them can fail the post.
      if (connection.platform === "youtube" && post.coverAssetId && done[connectionId] !== CONFIRMED) {
        // A custom thumbnail needs a verified YouTube channel.
        await setYoutubeThumbnail(connection.id, done[connectionId], `${getBaseUrl()}/api/media/${post.coverAssetId}`).catch(() => {});
      }
      if (connection.platform === "threads" && done[connectionId] !== CONFIRMED) {
        const link = await threadsPermalink(connection.id, done[connectionId]).catch(() => null);
        if (link?.startsWith("https://")) { const id = done[connectionId]; done[connectionId] = link; await save(done).catch(() => { done[connectionId] = id; }); }
      }
    } catch (e) { failed.push(e); }
  }

  if (platforms.includes("facebook") && !post.facebookPostId && !done.facebook) {
    try {
      const fbCaption = captionFor(post.caption, settings, "facebook"), fbStory = formatFor(settings, "facebook") === "STORY";
      // Stories have no words to look for, and a video can be there a while before it is listed.
      const look = async (n: Note) => { if (fbStory) return undefined; const id = await findOnFacebook(token, fbCaption, n.at - 60_000); return id === null && isVideo ? undefined : id; };
      const earlier = again && !fbStory ? await findOnFacebook(token, fbCaption, made).catch(() => null) : null;
      if (earlier) { done.facebook = earlier; delete done["~facebook"]; await save(done); }
      const fbId = await sendOnce({
        key: "facebook", name: "Facebook", ids: done, save, look,
        send: async (beforePublic) => {
          if (fbStory) return publishFacebookStory(token, media[0] ?? null, isVideo && post.videoUrl ? await deliveryUrl(post.videoUrl) : null, beforePublic);
          if (isVideo && post.videoUrl) {
            const fb = decodeFacebookLoginToken(token);
            if (!fb) throw new Error("Facebook posting needs the account connected with Continue with Facebook");
            const file_url = await deliveryUrl(post.videoUrl);
            await beforePublic();
            const res = await fbGraph<{ id: string }>(`${fb.page}/videos`, fb.t, { file_url, description: fbCaption });
            return res.id;
          }
          return publishToFacebook(token, media, fbCaption, beforePublic);
        },
      });
      await prisma.scheduledPost.update({ where: { id: post.id }, data: { facebookPostId: fbId } });
      if (!fbStory && isVideo && post.coverAssetId && !earlier && fbId !== CONFIRMED) {
        const fb = decodeFacebookLoginToken(token);
        if (fb) await setFacebookThumbnail(fbId, fb.t, `${getBaseUrl()}/api/media/${post.coverAssetId}`).catch(() => {});
      }
    } catch (e) { failed.push(e); }
  }

  // Sent before, but the answer never reached its own column: put it there now.
  let out: Record<string, unknown> = !post.publishedMediaId && done.instagram && done.instagram !== CONFIRMED ? { publishedMediaId: done.instagram } : {};
  if (platforms.includes("instagram") && !post.publishedMediaId && !done.instagram) {
    try { out = await sendToInstagram(); } catch (e) { failed.push(e); }
  }
  if (failed.length) throw new NotAllOut(failed);
  await prisma.scheduledPost.update({ where: { id: post.id }, data: { status: "PUBLISHED", publishedAt: new Date(), errorMessage: null, ...out } });

  async function sendToInstagram(): Promise<Record<string, unknown>> {
  if (!account) throw new Error("Instagram account is no longer connected");
  const ig = account.instagramId;
  const urls = media;
  const igCaption = captionFor(post.caption, settings, "instagram");
  const story = formatFor(settings, "instagram") === "STORY";
  const collaborators: Record<string, string> = !story && settings?.instagram?.collaborators?.length ? { collaborators: JSON.stringify(settings.instagram.collaborators.slice(0, 3)) } : {};

  /** Keeps what we know about the live post, whatever happens to the other platforms. */
  const keep = async (id: string, permalink: string | null, note: string | null = null) => {
    const data = { ...(id === CONFIRMED ? {} : { publishedMediaId: id }), permalink };
    await prisma.scheduledPost.update({ where: { id: post.id }, data });
    return { errorMessage: note };
  };
  // A later try looks for the post first. It looks back to when the post was
  // made, not to its time, which moves each time somebody presses Retry.
  // Stories carry no caption to match on, so this is for feed posts and Reels.
  if (again && !story) {
    // If Instagram cannot be asked, this try ends here and nothing is sent.
    const match = await findOnInstagram(ig, token, igCaption, made);
    if (match) { delete done["~instagram"]; await save(done).catch(() => {}); return keep(match.id, match.permalink ?? null); }
  }

  // Instagram says for certain whether a container has been published.
  let ready = "";
  const look = async (n: Note) => {
    if (!n.ref) return undefined;
    const { status_code } = await graph<{ status_code?: string }>("GET", n.ref, token, { fields: "status_code" });
    if (status_code === "PUBLISHED") return (story ? null : await findOnInstagram(ig, token, igCaption, n.at - 60_000).catch(() => null))?.id ?? CONFIRMED;
    if (status_code === "FINISHED") { ready = n.ref; return null; }
    return status_code === "ERROR" || status_code === "EXPIRED" ? null : undefined;
  };
  const id = await sendOnce({ key: "instagram", name: "Instagram", ids: done, save, look, send: async (beforePublic) => {
    const creationId = ready || (await makeContainer());
    await waitUntilReady(creationId, token);
    await beforePublic(creationId);
    return (await graph<{ id: string }>("POST", `${ig}/media_publish`, token, { creation_id: creationId })).id;
  } });
  if (id === CONFIRMED) return keep(id, null);
  const published = { id };
  let permalink: string | null = null;
  try {
    const media = await graph<{ permalink?: string }>("GET", published.id, token, { fields: "permalink" });
    permalink = media.permalink ?? null;
  } catch {
    // Published fine; the link is a nicety.
  }
  await keep(id, permalink);

  // The first comment (often the hashtags). The post is already out, so a
  // failure here is noted on the post instead of failing it.
  let note: string | null = null;
  const firstComment = !story ? settings?.instagram?.firstComment?.trim() : "";
  if (firstComment) {
    await graph("POST", `${published.id}/comments`, token, { message: firstComment.slice(0, 2200) }).catch((e: unknown) => {
      note = `Posted, but the first comment could not be added (${e instanceof Error ? e.message : "Instagram refused it"}). Add it on Instagram.`;
    });
  }
  return { errorMessage: note };

  async function makeContainer(): Promise<string> {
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

  return creationId;
  }
  }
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
  // Anything that was being made public has a note (send-once.ts), so the next worker looks for it before sending.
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
    // When only a person can tell whether it went out, asking again in two minutes changes nothing.
    const giveUp = trialPinBlocked || (error instanceof NotAllOut && error.hold) || item.attempts + 1 >= MAX_ATTEMPTS;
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
