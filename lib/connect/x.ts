import { createHash, createHmac } from "crypto";
import { prisma } from "@/lib/db/client";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { openVideo } from "@/lib/connect/gdrive";
import { requireEnv } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";
import { X_LIMIT, xLength } from "@/lib/schedule/media-fit";

/** X (Twitter), on X's own API. It is prepaid: each post uses a little credit, and one with a link uses far more. */

const API = "https://api.x.com/2";
export const X_SCOPES = ["tweet.read", "tweet.write", "users.read", "media.write", "offline.access"];
export const xConfigured = () => hasEnv("X_CLIENT_ID", "X_CLIENT_SECRET");

/** X wants a secret that only the browser trip's two ends know. It is made from the signed state, so nothing is stored. */
export const xVerifier = (state: string) => createHmac("sha256", requireEnv("NEXTAUTH_SECRET")).update(`x-pkce:${state}`).digest("base64url");

export function xAuthUrl(redirectUri: string, state: string) {
  const u = new URL("https://x.com/i/oauth2/authorize");
  for (const [k, v] of Object.entries({
    response_type: "code", client_id: requireEnv("X_CLIENT_ID"), redirect_uri: redirectUri, scope: X_SCOPES.join(" "), state,
    code_challenge: createHash("sha256").update(xVerifier(state)).digest("base64url"), code_challenge_method: "S256",
  })) u.searchParams.set(k, v);
  return u.toString();
}

type Tokens = { access_token: string; refresh_token?: string; expires_in: number };
async function tokens(params: Record<string, string>): Promise<Tokens> {
  const r = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${encodeURIComponent(requireEnv("X_CLIENT_ID"))}:${encodeURIComponent(requireEnv("X_CLIENT_SECRET"))}`).toString("base64")}` },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(20_000),
  });
  const d = (await r.json().catch(() => ({}))) as Tokens & { error_description?: string; error?: string };
  if (!r.ok || !d.access_token) throw new Error(`X: ${d.error_description ?? d.error ?? `sign-in answered ${r.status}`}`);
  return d;
}
export const exchangeXCode = (code: string, redirectUri: string, state: string) => tokens({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: xVerifier(state) });

const fresh = (c: { expiresAt: Date | null } | null) => !!c?.expiresAt && c.expiresAt.getTime() > Date.now() + 60_000;
export async function xAccessToken(connectionId: string): Promise<string> {
  const get = () => prisma.socialConnection.findUnique({ where: { id: connectionId } });
  const c = await get();
  if (!c) throw new Error("X account is no longer connected");
  if (fresh(c)) return decryptToken(c.accessToken);
  if (!c.refreshToken) throw new Error("X connection expired; reconnect the account");
  if (!xConfigured()) { await refreshOnWeb(c.id); return decryptToken((await get())!.accessToken); }
  try {
    const t = await tokens({ grant_type: "refresh_token", refresh_token: decryptToken(c.refreshToken) });
    await prisma.socialConnection.update({ where: { id: c.id }, data: { accessToken: encryptToken(t.access_token), ...(t.refresh_token ? { refreshToken: encryptToken(t.refresh_token) } : {}), expiresAt: new Date(Date.now() + t.expires_in * 1000) } });
    return t.access_token;
  } catch (e) {
    // X's renewal pass works once. Somebody else may have just used it and saved the new one.
    const now = await get();
    if (fresh(now)) return decryptToken(now!.accessToken);
    throw e;
  }
}

async function call<T>(token: string, path: string, init: { json?: unknown; form?: FormData; post?: boolean } = {}): Promise<T> {
  const post = init.post || init.json !== undefined || !!init.form;
  const r = await fetch(`${API}${path}`, {
    method: post ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}) },
    ...(init.form ? { body: init.form } : init.json !== undefined ? { body: JSON.stringify(init.json) } : {}),
    signal: AbortSignal.timeout(60_000),
  });
  const d = (await r.json().catch(() => ({}))) as T & { detail?: string; title?: string; errors?: { message?: string; detail?: string }[] };
  if (r.status === 402) throw new Error("X: the prepaid credit has finished. Add more in the X developer console");
  if (!r.ok) throw new Error(`X: ${d.detail ?? d.errors?.[0]?.detail ?? d.errors?.[0]?.message ?? d.title ?? `answered ${r.status}`}`);
  return d;
}

export async function getXUser(token: string) {
  return (await call<{ data: { id: string; name: string; username: string; profile_image_url?: string } }>(token, "/users/me?user.fields=profile_image_url")).data;
}

const CHUNK = 4_000_000;
type Work = { state: string; check_after_secs?: number; error?: { message?: string } };
async function upload(token: string, file: Blob, type: string, category: "tweet_image" | "tweet_video"): Promise<string> {
  const { data } = await call<{ data: { id: string } }>(token, "/media/upload/initialize", { json: { media_type: type, total_bytes: file.size, media_category: category } });
  for (let i = 0; i * CHUNK < file.size; i++) {
    const form = new FormData();
    form.set("segment_index", String(i));
    form.set("media", file.slice(i * CHUNK, (i + 1) * CHUNK, "application/octet-stream"), "part");
    await call(token, `/media/upload/${data.id}/append`, { form });
  }
  let work = (await call<{ data?: { processing_info?: Work } }>(token, `/media/upload/${data.id}/finalize`, { post: true })).data?.processing_info;
  for (let i = 0; i < 60 && work && work.state !== "succeeded"; i++) {
    if (work.state === "failed") throw new Error(`X could not read the file: ${work.error?.message ?? "no reason given"}`);
    await new Promise((r) => setTimeout(r, Math.min(work!.check_after_secs ?? 3, 10) * 1000));
    work = (await call<{ data?: { processing_info?: Work } }>(token, `/media/upload?command=STATUS&media_id=${data.id}`)).data?.processing_info;
  }
  if (work && work.state !== "succeeded") throw new Error("X is still working on the file. Try again in a few minutes");
  return data.id;
}

export async function postToX(connectionId: string, text: string, media: { images: string[]; video: string | null }, beforePublic: () => Promise<void>): Promise<string> {
  const words = text.trim();
  if (xLength(words) > X_LIMIT) throw new Error(`X takes up to ${X_LIMIT} characters. Write a shorter version for it`);
  const token = await xAccessToken(connectionId), ids: string[] = [];
  if (media.video) {
    const f = await openVideo(media.video);
    if (!f.ok) throw new Error("Could not read the video file");
    ids.push(await upload(token, await f.blob(), "video/mp4", "tweet_video"));
  } else for (const url of media.images.slice(0, 4)) {
    const f = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!f.ok) throw new Error("Could not read the picture");
    const b = await f.blob();
    ids.push(await upload(token, b, b.type || "image/jpeg", "tweet_image"));
  }
  if (!words && !ids.length) throw new Error("X needs words or a picture");
  await beforePublic();
  return (await call<{ data: { id: string } }>(token, "/tweets", { json: { ...(words ? { text: words } : {}), ...(ids.length ? { media: { media_ids: ids } } : {}) } })).data.id;
}

/** A post whose answer was lost. X adds its own short link for media, so only the start is compared. */
export async function findOnX(connectionId: string, userId: string, text: string, since: number): Promise<string | null | undefined> {
  const words = text.trim();
  if (!words) return undefined;
  const d = await call<{ data?: { id: string; text: string; created_at?: string }[] }>(await xAccessToken(connectionId), `/users/${userId}/tweets?max_results=5&tweet.fields=created_at`);
  const plain = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
  return (d.data ?? []).find((t) => plain(t.text).startsWith(words) && t.created_at && Date.parse(t.created_at) >= since)?.id ?? null;
}
