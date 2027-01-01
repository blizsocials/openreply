import { prisma } from "@/lib/db/client";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { requireEnv } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials Threads connection (Threads API, Meta). The client signs in on
 * Threads and approves posting and insights for their own profile.
 *   threads_basic            the profile name and picture
 *   threads_content_publish  posts the team schedules
 *   threads_manage_insights  the profile's results for client reports
 */

export const THREADS_SCOPES = ["threads_basic", "threads_content_publish", "threads_manage_insights"];
const GRAPH = "https://graph.threads.net";

export function threadsConfigured() {
  return !!process.env.THREADS_APP_ID && !!process.env.THREADS_APP_SECRET;
}

export function threadsAuthUrl(redirectUri: string, state: string) {
  const url = new URL("https://threads.net/oauth/authorize");
  url.searchParams.set("client_id", requireEnv("THREADS_APP_ID"));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", THREADS_SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return url.toString();
}

async function read<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok || data.error) throw new Error(`Threads: ${data.error?.message ?? res.status}`);
  return data;
}

/** Exchanges the sign-in code for a long-lived (60 day) token. */
export async function exchangeThreadsCode(code: string, redirectUri: string): Promise<{ token: string; userId: string; expiresIn: number }> {
  const short = await read<{ access_token: string; user_id: string | number }>(await fetch(`${GRAPH}/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requireEnv("THREADS_APP_ID"),
      client_secret: requireEnv("THREADS_APP_SECRET"),
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    }),
  }));
  const long = new URL(`${GRAPH}/access_token`);
  long.searchParams.set("grant_type", "th_exchange_token");
  long.searchParams.set("client_secret", requireEnv("THREADS_APP_SECRET"));
  long.searchParams.set("access_token", short.access_token);
  const l = await read<{ access_token: string; expires_in: number }>(await fetch(long));
  return { token: l.access_token, userId: String(short.user_id), expiresIn: l.expires_in };
}

export type ThreadsProfile = { id: string; username: string; name?: string; threads_profile_picture_url?: string };

export async function getThreadsProfile(token: string): Promise<ThreadsProfile> {
  const url = new URL(`${GRAPH}/v1.0/me`);
  url.searchParams.set("fields", "id,username,name,threads_profile_picture_url");
  url.searchParams.set("access_token", token);
  return read<ThreadsProfile>(await fetch(url));
}

/** A valid token for a saved connection, refreshed when it has under a week left. */
export async function threadsAccessToken(connectionId: string): Promise<string> {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || c.platform !== "threads") throw new Error("Threads account is no longer connected");
  const token = decryptToken(c.accessToken);
  if (!c.expiresAt || c.expiresAt.getTime() > Date.now() + 7 * 86_400_000) return token;
  if (c.expiresAt.getTime() < Date.now()) throw new Error("Threads connection expired; reconnect the account");
  if (!hasEnv("THREADS_APP_SECRET")) {
    // The worker does not hold this app secret: the web app refreshes the token.
    await refreshOnWeb(c.id);
    const fresh = await prisma.socialConnection.findUnique({ where: { id: c.id } });
    return decryptToken(fresh!.accessToken);
  }
  const url = new URL(`${GRAPH}/refresh_access_token`);
  url.searchParams.set("grant_type", "th_refresh_token");
  url.searchParams.set("access_token", token);
  const t = await read<{ access_token: string; expires_in: number }>(await fetch(url));
  await prisma.socialConnection.update({
    where: { id: c.id },
    data: { accessToken: encryptToken(t.access_token), expiresAt: new Date(Date.now() + t.expires_in * 1000) },
  });
  return t.access_token;
}

async function post<T>(path: string, token: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${GRAPH}/v1.0${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  try {
    return await read<T>(await fetch(url, { method: "POST" }));
  } catch (error) {
    // Keep the failing Graph operation visible without logging the token or
    // post text from the URL. Container creation and publishing have different
    // remedies, but Meta may return the same short error for both.
    const operation = path.endsWith("/threads_publish") ? "publish container" : "create container";
    const reason = error instanceof Error ? error.message.replace(/^Threads: /, "") : String(error);
    throw new Error(`Threads ${operation}: ${reason}`);
  }
}

async function waitUntilReady(containerId: string, token: string) {
  for (let i = 0; i < 30; i++) {
    const url = new URL(`${GRAPH}/v1.0/${containerId}`);
    url.searchParams.set("fields", "status,error_message");
    url.searchParams.set("access_token", token);
    const s = await read<{ status?: string; error_message?: string }>(await fetch(url));
    if (s.status === "FINISHED") return;
    if (s.status === "ERROR" || s.status === "EXPIRED") throw new Error(`Threads: ${s.error_message ?? "the media could not be processed"}`);
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error("Threads is still processing the media; it will be retried");
}

/**
 * Publishes a post on the connected Threads profile: text alone, one image,
 * up to 20 images as a carousel, or a video. Returns the Threads media id.
 */
export async function postToThreads(connectionId: string, text: string, media: { images: string[]; video: string | null }, beforePublic: (ref?: string) => Promise<void> = async () => {}): Promise<string> {
  const token = await threadsAccessToken(connectionId);
  const caption = text.slice(0, 500);
  let creation: string;
  if (media.video) {
    creation = (await post<{ id: string }>("/me/threads", token, { media_type: "VIDEO", video_url: media.video, text: caption })).id;
    await waitUntilReady(creation, token);
  } else if (media.images.length > 1) {
    const children: string[] = [];
    for (const image of media.images.slice(0, 20)) {
      children.push((await post<{ id: string }>("/me/threads", token, { media_type: "IMAGE", image_url: image, is_carousel_item: "true" })).id);
    }
    for (const child of children) await waitUntilReady(child, token);
    creation = (await post<{ id: string }>("/me/threads", token, { media_type: "CAROUSEL", children: children.join(","), text: caption })).id;
    await waitUntilReady(creation, token);
  } else if (media.images.length === 1) {
    creation = (await post<{ id: string }>("/me/threads", token, { media_type: "IMAGE", image_url: media.images[0], text: caption })).id;
    await waitUntilReady(creation, token);
  } else {
    if (!caption.trim()) throw new Error("Threads: write the post text");
    creation = (await post<{ id: string }>("/me/threads", token, { media_type: "TEXT", text: caption })).id;
    await waitUntilReady(creation, token);
  }
  await beforePublic(creation);
  const done = await post<{ id: string }>("/me/threads_publish", token, { creation_id: creation });
  return done.id;
}

/** Recent threads on the profile, for choosing which one an automation watches. */
export async function threadsRecent(connectionId: string): Promise<{ id: string; text: string; at: string | null; thumb: string | null; permalink: string | null }[]> {
  const token = await threadsAccessToken(connectionId);
  const url = new URL(`${GRAPH}/v1.0/me/threads`);
  url.searchParams.set("fields", "id,text,timestamp,permalink,media_url,thumbnail_url,media_type");
  url.searchParams.set("limit", "25");
  url.searchParams.set("access_token", token);
  const r = await read<{ data?: { id: string; text?: string; timestamp?: string; permalink?: string; media_url?: string; thumbnail_url?: string; media_type?: string }[] }>(await fetch(url));
  return (r.data ?? []).map((t) => ({ id: t.id, text: t.text ?? "", at: t.timestamp ?? null, thumb: t.thumbnail_url ?? (t.media_type === "IMAGE" ? t.media_url ?? null : null), permalink: t.permalink ?? null }));
}

/** Replies under one thread. Needs threads_read_replies. */
export async function threadsReplies(token: string, threadId: string): Promise<{ id: string; text: string; username: string; at: Date }[]> {
  const url = new URL(`${GRAPH}/v1.0/${threadId}/replies`);
  url.searchParams.set("fields", "id,text,username,timestamp");
  url.searchParams.set("access_token", token);
  const r = await read<{ data?: { id: string; text?: string; username?: string; timestamp?: string }[] }>(await fetch(url));
  return (r.data ?? []).filter((x) => x.text).map((x) => ({ id: x.id, text: x.text!, username: x.username ?? "", at: new Date(x.timestamp ?? Date.now()) }));
}

/** A public reply under someone's reply. Needs threads_manage_replies. */
export async function replyOnThreads(token: string, replyToId: string, text: string): Promise<string> {
  const c = await post<{ id: string }>("/me/threads", token, { media_type: "TEXT", text: text.slice(0, 500), reply_to_id: replyToId });
  await waitUntilReady(c.id, token);
  return (await post<{ id: string }>("/me/threads_publish", token, { creation_id: c.id })).id;
}

export async function hideThreadsReply(token: string, replyId: string) {
  await post(`/${replyId}/manage_reply`, token, { hide: "true" });
}

/** The link to a published Threads post. */
export async function threadsPermalink(connectionId: string, mediaId: string): Promise<string | null> {
  const token = await threadsAccessToken(connectionId);
  const url = new URL(`${GRAPH}/v1.0/${mediaId}`);
  url.searchParams.set("fields", "permalink");
  url.searchParams.set("access_token", token);
  return (await read<{ permalink?: string }>(await fetch(url))).permalink ?? null;
}

export type ThreadsResults = { followers: number | null; views: number; likes: number; replies: number; reposts: number; quotes: number };

/** The profile's organic results for [since, until] (YYYY-MM-DD, Lagos time). */
export async function threadsInsights(connectionId: string, since: string, until: string): Promise<ThreadsResults> {
  const token = await threadsAccessToken(connectionId);
  const from = Math.max(1712991600, Math.floor(new Date(`${since}T00:00:00+01:00`).getTime() / 1000));
  const to = Math.floor(new Date(`${until}T23:59:59+01:00`).getTime() / 1000);
  type Metric = { name: string; values?: Array<{ value: number }>; total_value?: { value: number } };
  const profileId = (await getThreadsProfile(token)).id;
  const get = async (metric: string, ranged: boolean) => {
    const url = new URL(`${GRAPH}/v1.0/${profileId}/threads_insights`);
    url.searchParams.set("metric", metric);
    if (ranged) { url.searchParams.set("since", String(from)); url.searchParams.set("until", String(to)); }
    url.searchParams.set("access_token", token);
    return (await read<{ data?: Metric[] }>(await fetch(url))).data ?? [];
  };
  const [ranged, followers] = await Promise.all([get("views,likes,replies,reposts,quotes", true), get("followers_count", false).catch(() => [] as Metric[])]);
  const value = (name: string) => {
    const m = ranged.find((x) => x.name === name);
    if (!m) return 0;
    return m.total_value ? m.total_value.value : (m.values ?? []).reduce((t, v) => t + (Number(v.value) || 0), 0);
  };
  return {
    followers: followers[0]?.total_value?.value ?? null,
    views: value("views"),
    likes: value("likes"),
    replies: value("replies"),
    reposts: value("reposts"),
    quotes: value("quotes"),
  };
}

/** After a lost answer: did this container go out? Its id or "confirmed" if so, null if not, undefined if Threads will not say. */
export async function findOnThreads(connectionId: string, container: string, text: string): Promise<string | null | undefined> {
  const token = await threadsAccessToken(connectionId);
  const ask = async <T>(path: string, fields: string) => { const url = new URL(`${GRAPH}/v1.0/${path}`); url.searchParams.set("fields", fields); url.searchParams.set("access_token", token); return read<T>(await fetch(url)); };
  const { status } = await ask<{ status?: string }>(container, "status");
  if (status === "FINISHED" || status === "ERROR" || status === "EXPIRED") return null;
  if (status !== "PUBLISHED") return undefined;
  const recent = await ask<{ data?: { id: string; text?: string }[] }>("me/threads", "id,text").catch(() => ({ data: [] }));
  return (recent.data ?? []).find((t) => (t.text ?? "").trim() === text.slice(0, 500).trim())?.id ?? "confirmed";
}
