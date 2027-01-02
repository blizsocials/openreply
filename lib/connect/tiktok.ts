import { openVideo } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { bufferTiktokCreator, bufferTiktokReady, bufferTiktokStatus, isBuffer, postToBufferTiktok } from "@/lib/connect/buffer-tiktok";
import { isZernio, postToZernioTiktok, zernioTiktokCreator, zernioTiktokReady, zernioTiktokStatus } from "@/lib/connect/zernio-tiktok";
import { deliveryUrl } from "@/lib/publishing/video-delivery";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { requireEnv } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials TikTok connection (Login Kit) and posting (Content Posting API,
 * Direct Post, FILE_UPLOAD). Until TikTok audits the app, posts must be
 * SELF_ONLY (private) and only a few accounts can connect per day.
 */

// Direct Post uses video.publish. Request only scopes exercised by this app;
// video.upload is for TikTok drafts, which we do not create.
export const TIKTOK_SCOPES = ["user.info.basic", "video.publish"];
const API = "https://open.tiktokapis.com/v2";

export function tiktokAuthUrl(redirectUri: string, state: string) {
  const url = new URL("https://www.tiktok.com/v2/auth/authorize/");
  url.searchParams.set("client_key", requireEnv("TIKTOK_CLIENT_KEY"));
  url.searchParams.set("scope", TIKTOK_SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  return url.toString();
}

type Token = { access_token: string; refresh_token: string; open_id: string; expires_in: number; refresh_expires_in: number; error?: string; error_description?: string };

async function tokenRequest(params: Record<string, string>): Promise<Token> {
  const res = await fetch(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: requireEnv("TIKTOK_CLIENT_KEY"), client_secret: requireEnv("TIKTOK_CLIENT_SECRET"), ...params }),
  });
  const data = (await res.json()) as Token;
  if (!res.ok || data.error) throw new Error(`TikTok: ${data.error_description ?? data.error ?? res.status}`);
  return data;
}

/** Which service posts for this account, if it is not our own TikTok app. */
async function through(id: string): Promise<"zernio" | "buffer" | null> {
  const ext = (await prisma.socialConnection.findUnique({ where: { id }, select: { externalId: true } }))?.externalId ?? "";
  return isZernio(ext) ? "zernio" : isBuffer(ext) ? "buffer" : null;
}

export function exchangeTiktokCode(code: string, redirectUri: string) {
  return tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri });
}

export async function getTiktokUser(accessToken: string) {
  // username requires user.info.profile. Login Kit currently requests only
  // user.info.basic, so asking for username makes the entire lookup fail.
  const res = await fetch(`${API}/user/info/?fields=open_id,display_name,avatar_url`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const data = (await res.json()) as { data?: { user?: { open_id: string; display_name?: string; avatar_url?: string; username?: string } }; error?: { code: string; message: string } };
  if (!res.ok || (data.error && data.error.code !== "ok")) throw new Error(`TikTok: ${data.error?.message ?? res.status}`);
  return data.data?.user ?? null;
}

export async function tiktokAccessToken(connectionId: string): Promise<string> {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c) throw new Error("TikTok account is no longer connected");
  if (isZernio(c.externalId)) { await zernioTiktokReady(c.id); return ""; }
  if (isBuffer(c.externalId)) { await bufferTiktokReady(c.id); return ""; }
  if (c.expiresAt && c.expiresAt.getTime() > Date.now() + 60_000) return decryptToken(c.accessToken);
  if (!c.refreshToken) throw new Error("TikTok connection expired; reconnect the account");
  if (!hasEnv("TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET")) {
    // The worker does not hold this app secret: the web app refreshes the token.
    await refreshOnWeb(c.id);
    const fresh = await prisma.socialConnection.findUnique({ where: { id: c.id } });
    return decryptToken(fresh!.accessToken);
  }
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decryptToken(c.refreshToken) });
  await prisma.socialConnection.update({
    where: { id: c.id },
    data: { accessToken: encryptToken(t.access_token), refreshToken: encryptToken(t.refresh_token), expiresAt: new Date(Date.now() + t.expires_in * 1000) },
  });
  return t.access_token;
}

async function api<T>(path: string, token: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { data: T; error?: { code: string; message: string } };
  if (!res.ok || (data.error && data.error.code !== "ok")) throw new Error(`TikTok: ${data.error?.message ?? res.status}`);
  return data.data;
}

export type TiktokCreator = {
  nickname: string;
  avatar: string | null;
  privacyOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxDurationSec: number | null;
};

/**
 * The creator's current posting options, fetched fresh each time the posting
 * form is shown (TikTok's Content Sharing Guidelines). Throws with TikTok's own
 * message when the creator cannot post right now.
 */
export async function tiktokCreatorInfo(connectionId: string): Promise<TiktokCreator> {
  const via = await through(connectionId);
  if (via) return via === "zernio" ? zernioTiktokCreator(connectionId) : bufferTiktokCreator(connectionId);
  const token = await tiktokAccessToken(connectionId);
  const c = await api<{
    creator_nickname?: string; creator_avatar_url?: string; privacy_level_options?: string[];
    comment_disabled?: boolean; duet_disabled?: boolean; stitch_disabled?: boolean; max_video_post_duration_sec?: number;
  }>("/post/publish/creator_info/query/", token, {});
  return {
    nickname: c.creator_nickname ?? "",
    avatar: c.creator_avatar_url ?? null,
    privacyOptions: c.privacy_level_options ?? [],
    commentDisabled: !!c.comment_disabled,
    duetDisabled: !!c.duet_disabled,
    stitchDisabled: !!c.stitch_disabled,
    maxDurationSec: c.max_video_post_duration_sec ?? null,
  };
}

/** What the team chose on the Post to TikTok form. Nothing is on by default. */
export type TiktokSettings = {
  privacy: string;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  commercial: boolean;
  yourBrand: boolean;
  brandedContent: boolean;
};

/** A reason these settings cannot be posted, or null when they are valid. */
export function tiktokSettingsProblem(s: TiktokSettings | null | undefined): string | null {
  if (!s || !s.privacy) return "Choose who can view the TikTok post";
  if (s.commercial && !s.yourBrand && !s.brandedContent) return "You need to indicate if your content promotes yourself, a third party, or both.";
  if (s.commercial && s.brandedContent && s.privacy === "SELF_ONLY") return "Branded content visibility cannot be set to private.";
  return null;
}

/** Uploads a video (public URL) to a client's TikTok with the settings the team chose. Returns the publish id. */
export async function postToTiktok(connectionId: string, videoUrl: string, caption: string, settings: TiktokSettings | null, beforePublic: (ref?: string) => Promise<void> = async () => {}): Promise<string> {
  const problem = tiktokSettingsProblem(settings);
  if (problem || !settings) throw new Error(`TikTok: ${problem}`);
  const via = await through(connectionId);
  if (via) return (via === "zernio" ? postToZernioTiktok : postToBufferTiktok)(connectionId, await deliveryUrl(videoUrl), caption, settings, beforePublic);
  const token = await tiktokAccessToken(connectionId);
  // Check again at posting time: the creator's options can change after scheduling.
  const creator = await api<{ privacy_level_options?: string[]; comment_disabled?: boolean; duet_disabled?: boolean; stitch_disabled?: boolean }>("/post/publish/creator_info/query/", token, {});
  if (!(creator.privacy_level_options ?? []).includes(settings.privacy)) {
    throw new Error("TikTok: the chosen audience is no longer available for this account. Choose who can view again.");
  }

  const file = await openVideo(videoUrl);
  if (!file.ok) throw new Error("Could not read the video file");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const size = bytes.byteLength;
  const CHUNK = 10_000_000;
  const chunkSize = size <= 64_000_000 ? size : CHUNK;
  const total = size <= 64_000_000 ? 1 : Math.floor(size / CHUNK);

  const init = await api<{ publish_id: string; upload_url: string }>("/post/publish/video/init/", token, {
    post_info: {
      title: caption.slice(0, 2200),
      privacy_level: settings.privacy,
      disable_comment: !settings.allowComment || !!creator.comment_disabled,
      disable_duet: !settings.allowDuet || !!creator.duet_disabled,
      disable_stitch: !settings.allowStitch || !!creator.stitch_disabled,
      brand_content_toggle: settings.commercial && settings.brandedContent,
      brand_organic_toggle: settings.commercial && settings.yourBrand,
    },
    source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunkSize, total_chunk_count: total },
  });

  for (let i = 0; i < total; i++) {
    const start = i * chunkSize;
    const end = i === total - 1 ? size : start + chunkSize;
    if (i === total - 1) await beforePublic();
    const res = await fetch(init.upload_url, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4", "Content-Range": `bytes ${start}-${end - 1}/${size}`, "Content-Length": String(end - start) },
      body: bytes.slice(start, end),
    });
    if (!res.ok && res.status !== 206) throw new Error(`TikTok upload failed (${res.status})`);
  }
  return init.publish_id;
}

/** Where TikTok is with a post: PROCESSING_UPLOAD, PROCESSING_DOWNLOAD, SEND_TO_USER_INBOX, PUBLISH_COMPLETE or FAILED. */
export async function tiktokPublishStatus(connectionId: string, publishId: string): Promise<{ status: string; reason: string | null }> {
  const via = await through(connectionId);
  if (via) return via === "zernio" ? zernioTiktokStatus(connectionId, publishId) : bufferTiktokStatus(connectionId, publishId);
  const token = await tiktokAccessToken(connectionId);
  const r = await api<{ status?: string; fail_reason?: string }>("/post/publish/status/fetch/", token, { publish_id: publishId });
  return { status: r.status ?? "UNKNOWN", reason: r.fail_reason || null };
}
