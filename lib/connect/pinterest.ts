import { openVideo } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { requireEnv } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials Pinterest connection (API v5): reporting and posting. We read
 * the account, its boards, Pins and ad results, and create Pins on a board
 * the team chooses. Organic and paid results are always reported separately.
 *
 * While the Pinterest app is on Trial access, Pins it creates are visible
 * only to the connected account (Pinterest calls them Sandbox Pins). Standard
 * access, granted after Pinterest reviews a demo, makes them public.
 */

export const PINTEREST_SCOPES = ["user_accounts:read", "boards:read", "boards:write", "pins:read", "pins:write", "ads:read", "ads:write"];
const API = "https://api.pinterest.com/v5";

export function pinterestAuthUrl(redirectUri: string, state: string) {
  const url = new URL("https://www.pinterest.com/oauth/");
  url.searchParams.set("client_id", requireEnv("PINTEREST_APP_ID"));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", PINTEREST_SCOPES.join(","));
  url.searchParams.set("state", state);
  return url.toString();
}

type Token = { access_token: string; refresh_token?: string; expires_in: number; refresh_token_expires_in?: number; scope?: string; message?: string; code?: number };

async function tokenRequest(params: Record<string, string>): Promise<Token> {
  const basic = Buffer.from(`${requireEnv("PINTEREST_APP_ID")}:${requireEnv("PINTEREST_APP_SECRET")}`).toString("base64");
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const data = (await res.json().catch(() => ({}))) as Token;
  if (!res.ok || !data.access_token) throw new Error(`Pinterest: ${data.message ?? res.status}`);
  return data;
}

export function exchangePinterestCode(code: string, redirectUri: string) {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
}

export async function pinterestGet<T>(path: string, token: string, query: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`Pinterest: ${(data as { message?: string }).message ?? res.status}`);
  return data;
}

export type PinterestUser = { username?: string; business_name?: string; profile_image?: string; account_type?: string };

export function getPinterestUser(token: string) {
  return pinterestGet<PinterestUser>("/user_account", token);
}

/** A valid access token for a saved connection, refreshing it when it is about to expire. */
export async function pinterestAccessToken(connectionId: string): Promise<string> {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || c.platform !== "pinterest") throw new Error("Pinterest account is no longer connected");
  if (!c.expiresAt || c.expiresAt.getTime() > Date.now() + 5 * 60_000) return decryptToken(c.accessToken);
  if (!c.refreshToken) throw new Error("Pinterest connection expired; reconnect the account");
  if (!hasEnv("PINTEREST_APP_ID", "PINTEREST_APP_SECRET")) {
    // The worker does not hold this app secret: the web app refreshes the token.
    await refreshOnWeb(c.id);
    const fresh = await prisma.socialConnection.findUnique({ where: { id: c.id } });
    return decryptToken(fresh!.accessToken);
  }
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decryptToken(c.refreshToken) });
  await prisma.socialConnection.update({
    where: { id: c.id },
    data: {
      accessToken: encryptToken(t.access_token),
      ...(t.refresh_token ? { refreshToken: encryptToken(t.refresh_token) } : {}),
      expiresAt: new Date(Date.now() + t.expires_in * 1000),
    },
  });
  return t.access_token;
}

const sum = (rows: Array<Record<string, unknown>> | undefined, key: string) =>
  (rows ?? []).reduce((t, r) => t + (Number(r[key]) || 0), 0);

export type PinterestOrganic = { impressions: number; engagements: number; saves: number; pinClicks: number; outboundClicks: number };
export type PinterestPaid = { adAccount: string; currency: string; spend: number; impressions: number; clicks: number; outboundClicks: number; saves: number };

/**
 * Organic results for [since, until] (YYYY-MM-DD). Pinterest keeps 90 days of
 * account analytics. content_type ORGANIC keeps paid activity out of these numbers.
 */
export async function pinterestOrganic(token: string, since: string, until: string): Promise<PinterestOrganic> {
  type R = { all?: { daily_metrics?: Array<{ data_status?: string; metrics?: Record<string, number> }> } };
  const r = await pinterestGet<R>("/user_account/analytics", token, {
    start_date: since,
    end_date: until,
    content_type: "ORGANIC",
    metric_types: "IMPRESSION,ENGAGEMENT,SAVE,PIN_CLICK,OUTBOUND_CLICK",
  });
  const days = (r.all?.daily_metrics ?? []).filter((d) => d.data_status === "READY" || !d.data_status).map((d) => d.metrics ?? {});
  return {
    impressions: sum(days, "IMPRESSION"),
    engagements: sum(days, "ENGAGEMENT"),
    saves: sum(days, "SAVE"),
    pinClicks: sum(days, "PIN_CLICK"),
    outboundClicks: sum(days, "OUTBOUND_CLICK"),
  };
}

/**
 * Paid results from every ad account the connected user can see, totalled per
 * account. Pinterest leaves out campaigns whose numbers are all zero, so an
 * account with no rows is reported as having no activity, not as missing.
 */
export async function pinterestPaid(token: string, since: string, until: string): Promise<PinterestPaid[]> {
  type Acct = { id: string; name: string; currency?: string };
  const accts = await pinterestGet<{ items?: Acct[] }>("/ad_accounts", token, { page_size: "25" }).catch(() => ({ items: [] as Acct[] }));
  const out: PinterestPaid[] = [];
  for (const a of accts.items ?? []) {
    const rows = await pinterestGet<Array<Record<string, number>>>(`/ad_accounts/${a.id}/analytics`, token, {
      start_date: since,
      end_date: until,
      granularity: "TOTAL",
      columns: "SPEND_IN_DOLLAR,TOTAL_IMPRESSION,TOTAL_CLICKTHROUGH,OUTBOUND_CLICK_1,TOTAL_ENGAGEMENT_SAVE",
      click_window_days: "30",
      engagement_window_days: "30",
      view_window_days: "1",
      conversion_report_time: "TIME_OF_AD_ACTION",
    }).catch(() => [] as Array<Record<string, number>>);
    out.push({
      adAccount: a.name || a.id,
      currency: a.currency ?? "",
      spend: sum(rows, "SPEND_IN_DOLLAR"),
      impressions: sum(rows, "TOTAL_IMPRESSION"),
      clicks: sum(rows, "TOTAL_CLICKTHROUGH"),
      outboundClicks: sum(rows, "OUTBOUND_CLICK_1"),
      saves: sum(rows, "TOTAL_ENGAGEMENT_SAVE"),
    });
  }
  return out;
}

export type PinterestPin = { id: string; title: string; board: string; createdAt: string | null; link: string; image: string | null };

/** The latest Pins on the connected account with their board names (pins:read, boards:read). */
export async function pinterestRecentPins(token: string, limit = 6): Promise<{ boards: number; pins: PinterestPin[] }> {
  type Board = { id: string; name: string };
  type Pin = { id: string; title?: string; description?: string; board_id?: string; created_at?: string; media?: { images?: Record<string, { url?: string }> } };
  const [boards, pins] = await Promise.all([
    pinterestGet<{ items?: Board[] }>("/boards", token, { page_size: "100" }).catch(() => ({ items: [] as Board[] })),
    pinterestGet<{ items?: Pin[] }>("/pins", token, { page_size: String(limit) }).catch(() => ({ items: [] as Pin[] })),
  ]);
  const boardName = new Map((boards.items ?? []).map((b) => [b.id, b.name]));
  return {
    boards: boards.items?.length ?? 0,
    pins: (pins.items ?? []).slice(0, limit).map((p) => ({
      id: p.id,
      title: (p.title || p.description || "Untitled Pin").slice(0, 120),
      board: (p.board_id && boardName.get(p.board_id)) || "",
      createdAt: p.created_at ?? null,
      link: `https://www.pinterest.com/pin/${p.id}/`,
      image: p.media?.images?.["236x"]?.url ?? p.media?.images?.["150x150"]?.url ?? null,
    })),
  };
}

export type PinterestBoard = { id: string; name: string; privacy?: string };

/** Every board the connected account can pin to, by name. */
export async function pinterestBoards(token: string): Promise<PinterestBoard[]> {
  const out: PinterestBoard[] = [];
  let bookmark: string | undefined;
  for (let page = 0; page < 5; page++) {
    const r = await pinterestGet<{ items?: PinterestBoard[]; bookmark?: string | null }>("/boards", token, { page_size: "100", ...(bookmark ? { bookmark } : {}) });
    out.push(...(r.items ?? []).map((b) => ({ id: b.id, name: b.name, privacy: b.privacy })));
    if (!r.bookmark) break;
    bookmark = r.bookmark;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function pinterestPost<T>(path: string, token: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; code?: number };
  if (!res.ok) throw new Error(`Pinterest: ${(data as { message?: string }).message ?? res.status}`);
  return data;
}

/** Uploads a video to Pinterest and waits until it is ready to pin. */
async function uploadPinterestVideo(token: string, videoUrl: string): Promise<string> {
  const reg = await pinterestPost<{ media_id: string; upload_url: string; upload_parameters: Record<string, string> }>("/media", token, { media_type: "video" });
  const file = await openVideo(videoUrl);
  if (!file.ok) throw new Error("The video file can no longer be reached. Upload it again.");
  const form = new FormData();
  for (const [k, v] of Object.entries(reg.upload_parameters ?? {})) form.set(k, v);
  form.set("file", new Blob([await file.arrayBuffer()], { type: file.headers.get("content-type") ?? "video/mp4" }), "video.mp4");
  const up = await fetch(reg.upload_url, { method: "POST", body: form });
  if (!up.ok) throw new Error(`Pinterest could not take the video (${up.status})`);
  for (let i = 0; i < 60; i++) {
    const m = await pinterestGet<{ status?: string }>(`/media/${reg.media_id}`, token);
    if (m.status === "succeeded") return reg.media_id;
    if (m.status === "failed") throw new Error("Pinterest could not process the video");
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error("Pinterest took too long to process the video");
}

export type NewPin = {
  boardId: string;
  description: string;
  title?: string;
  link?: string;
  altText?: string;
  imageUrls: string[];
  videoUrl?: string | null;
  coverUrl?: string | null;
};

/** Creates a Pin (image, carousel of 2 to 5, or video) and returns its id. */
export async function createPin(connectionId: string, pin: NewPin, beforePublic: (ref?: string) => Promise<void> = async () => {}): Promise<string> {
  const token = await pinterestAccessToken(connectionId);
  let media_source: Record<string, unknown>;
  if (pin.videoUrl) {
    const mediaId = await uploadPinterestVideo(token, pin.videoUrl);
    // Pinterest needs a cover for a video Pin; without one it takes the first second.
    media_source = { source_type: "video_id", media_id: mediaId, ...(pin.coverUrl ? { cover_image_url: pin.coverUrl } : { cover_image_key_frame_time: 1 }) };
  } else if (pin.imageUrls.length > 1) {
    media_source = { source_type: "multiple_image_urls", items: pin.imageUrls.slice(0, 5).map((url) => ({ url, ...(pin.altText ? { alt_text: pin.altText } : {}) })) };
  } else if (pin.imageUrls[0]) {
    media_source = { source_type: "image_url", url: pin.imageUrls[0] };
  } else {
    throw new Error("Pinterest needs an image or a video");
  }
  await beforePublic();
  const created = await pinterestPost<{ id: string }>("/pins", token, {
    board_id: pin.boardId,
    description: pin.description.slice(0, 500),
    ...(pin.title ? { title: pin.title.slice(0, 100) } : {}),
    ...(pin.link ? { link: pin.link } : {}),
    ...(pin.altText && pin.imageUrls.length <= 1 ? { alt_text: pin.altText.slice(0, 500) } : {}),
    media_source,
  });
  return created.id;
}
