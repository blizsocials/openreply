import { prisma } from "@/lib/db/client";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { requireEnv } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials Pinterest connection (API v5) for reporting. Read-only scopes:
 * we read the account, its boards and Pins, and its ad accounts' results.
 * Organic and paid results are always fetched and reported separately.
 */

export const PINTEREST_SCOPES = ["user_accounts:read", "boards:read", "pins:read", "ads:read"];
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
