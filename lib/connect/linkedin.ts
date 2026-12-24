import { prisma } from "@/lib/db/client";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { requireEnv } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials LinkedIn connection (Community Management API). A client's
 * Company Page admin signs in; we save one connection per Page they administer.
 * Organic Page results only: paid LinkedIn ads are never mixed into these numbers.
 */

// r_organization_admin is not enabled on this app; rw_organization_admin already covers reading admin data.
export const LINKEDIN_SCOPES = ["r_organization_social", "w_organization_social", "rw_organization_admin"];
const REST = "https://api.linkedin.com/rest";

// LinkedIn retires each monthly API version about a year after release, and a
// retired version fails every call ("Requested version ... is not active").
// Pick a version a few months old, and if LinkedIn says it is not available,
// step back a month at a time, remembering whichever one works.
function versionFor(monthsBack: number): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - monthsBack);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
let workingVersion: string | null = null;

async function liFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
  const tries = workingVersion ? [workingVersion] : [];
  for (let back = 3; back <= 11; back++) tries.push(versionFor(back));
  let last: Response | null = null;
  for (const version of [...new Set(tries)]) {
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), "LinkedIn-Version": version, "X-Restli-Protocol-Version": "2.0.0" } });
    if (res.status === 426 || (res.status === 400 && /version/i.test(await res.clone().text().catch(() => "")))) {
      last = res;
      continue;
    }
    workingVersion = version;
    return res;
  }
  return last as Response;
}

export function linkedinAuthUrl(redirectUri: string, state: string) {
  const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", requireEnv("LINKEDIN_CLIENT_ID"));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", LINKEDIN_SCOPES.join(" "));
  url.searchParams.set("state", state);
  return url.toString();
}

type Token = { access_token: string; expires_in: number; refresh_token?: string; refresh_token_expires_in?: number; error_description?: string };

async function tokenRequest(params: Record<string, string>): Promise<Token> {
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: requireEnv("LINKEDIN_CLIENT_ID"), client_secret: requireEnv("LINKEDIN_CLIENT_SECRET") }),
  });
  const data = (await res.json().catch(() => ({}))) as Token;
  if (!res.ok || !data.access_token) throw new Error(`LinkedIn: ${data.error_description ?? res.status}`);
  return data;
}

export function exchangeLinkedinCode(code: string, redirectUri: string) {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
}

export async function linkedinGet<T>(path: string, token: string): Promise<T> {
  const res = await liFetch(`${REST}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`LinkedIn: ${(data as { message?: string }).message ?? res.status}`);
  return data;
}

export type LinkedinPage = { id: string; name: string; vanity?: string; logo?: string };

/** Company Pages the signed-in member administers. */
export async function linkedinAdminPages(token: string): Promise<LinkedinPage[]> {
  type Acl = { elements?: Array<{ organization?: string; state?: string }> };
  const acl = await linkedinGet<Acl>("/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED", token);
  const ids = [...new Set((acl.elements ?? []).map((e) => e.organization?.split(":").pop()).filter(Boolean) as string[])];
  const pages: LinkedinPage[] = [];
  for (const id of ids) {
    const o = await linkedinGet<{ localizedName?: string; vanityName?: string }>(`/organizations/${id}`, token).catch(() => ({}) as { localizedName?: string; vanityName?: string });
    pages.push({ id, name: o.localizedName ?? `LinkedIn Page ${id}`, vanity: o.vanityName });
  }
  return pages;
}

/** A valid access token for a saved connection, refreshing it when possible. */
export async function linkedinAccessToken(connectionId: string): Promise<string> {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || c.platform !== "linkedin") throw new Error("LinkedIn Page is no longer connected");
  if (!c.expiresAt || c.expiresAt.getTime() > Date.now() + 24 * 3600_000) return decryptToken(c.accessToken);
  if (!c.refreshToken) throw new Error("LinkedIn connection expired; reconnect the Page");
  if (!hasEnv("LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET")) {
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

/** Upload one image for the Page and return its LinkedIn image URN. */
export async function linkedinUploadImage(token: string, pageId: string, imageUrl: string): Promise<string> {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const init = await liFetch(`${REST}/images?action=initializeUpload`, {
    method: "POST",
    headers,
    body: JSON.stringify({ initializeUploadRequest: { owner: `urn:li:organization:${pageId}` } }),
  });
  const initData = (await init.json().catch(() => ({}))) as { value?: { uploadUrl?: string; image?: string }; message?: string };
  if (!init.ok || !initData.value?.uploadUrl || !initData.value.image) throw new Error(`LinkedIn: ${initData.message ?? init.status}`);
  const src = await fetch(imageUrl);
  if (!src.ok) throw new Error("LinkedIn: could not read the image to upload");
  const bytes = Buffer.from(await src.arrayBuffer());
  const put = await fetch(initData.value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: bytes });
  if (!put.ok) throw new Error(`LinkedIn: image upload failed (${put.status})`);
  return initData.value.image;
}

/**
 * Publish a post as the Page: text, text with a link, or text with images.
 * Returns the post URN.
 */
export async function linkedinPublish(token: string, pageId: string, text: string, opts: { link?: string; imageUrls?: string[] } = {}): Promise<string> {
  const body: Record<string, unknown> = {
    author: `urn:li:organization:${pageId}`,
    commentary: text,
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
  const urls = (opts.imageUrls ?? []).slice(0, 9);
  if (urls.length === 1) {
    body.content = { media: { id: await linkedinUploadImage(token, pageId, urls[0]) } };
  } else if (urls.length > 1) {
    const ids: string[] = [];
    for (const u of urls) ids.push(await linkedinUploadImage(token, pageId, u));
    body.content = { multiImage: { images: ids.map((id) => ({ id, altText: "" })) } };
  } else if (opts.link) {
    body.content = { article: { source: opts.link, title: text.slice(0, 200) } };
  }
  const res = await liFetch(`${REST}/posts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`LinkedIn: ${((await res.json().catch(() => ({}))) as { message?: string }).message ?? res.status}`);
  return res.headers.get("x-restli-id") ?? "";
}

export type LinkedinOrganic = { followers: number; impressions: number; clicks: number; reactions: number; comments: number; shares: number };

/** Organic Page results for [sinceMs, untilMs]. */
export async function linkedinOrganic(token: string, pageId: string, sinceMs: number, untilMs: number): Promise<LinkedinOrganic> {
  const org = encodeURIComponent(`urn:li:organization:${pageId}`);
  type Stats = { elements?: Array<{ totalShareStatistics?: Record<string, number> }> };
  const s = await linkedinGet<Stats>(
    `/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${org}&timeIntervals=(timeRange:(start:${sinceMs},end:${untilMs}),timeGranularityType:DAY)`,
    token,
  );
  const tot = (k: string) => (s.elements ?? []).reduce((t, e) => t + (Number(e.totalShareStatistics?.[k]) || 0), 0);
  const f = await linkedinGet<{ firstDegreeSize?: number }>(`/networkSizes/${org}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`, token).catch(() => ({ firstDegreeSize: 0 }));
  return { followers: f.firstDegreeSize ?? 0, impressions: tot("impressionCount"), clicks: tot("clickCount"), reactions: tot("likeCount"), comments: tot("commentCount"), shares: tot("shareCount") };
}
