import { prisma } from "@/lib/db/client";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { googleTokenRequest } from "@/lib/connect/youtube";
import { requireEnv } from "@/lib/env";
import { hasPhone } from "@/lib/schedule/media-fit";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

export const GOOGLE_BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";

export function googleBusinessAuthUrl(redirectUri: string, state: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", requireEnv("GOOGLE_CLIENT_ID"));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_BUSINESS_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent select_account");
  url.searchParams.set("state", state);
  return url.toString();
}

type BusinessAccount = { name: string; accountName?: string };
type BusinessLocation = { name: string; title?: string };
type GoogleResponse<T> = T & { error?: { message?: string } };

async function read<T>(url: URL, token: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(15000) });
  const body = await response.json().catch(() => ({})) as GoogleResponse<T>;
  if (!response.ok || body.error) throw new Error(`Google Business Profile: ${body.error?.message ?? response.status}`);
  return body;
}

/** Each location keeps its account ID because Local Posts v4 needs both IDs. */
export async function listGoogleBusinessLocations(token: string): Promise<Array<{ resource: string; title: string }>> {
  const results: Array<{ resource: string; title: string }> = [];
  const seen = new Set<string>();
  let accountPage = "";
  for (let a = 0; a < 10; a++) {
    const url = new URL("https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
    url.searchParams.set("pageSize", "20");
    if (accountPage) url.searchParams.set("pageToken", accountPage);
    const accounts = await read<{ accounts?: BusinessAccount[]; nextPageToken?: string }>(url, token);
    for (const account of accounts.accounts ?? []) {
      if (!/^accounts\/[^/]+$/.test(account.name)) continue;
      let locationPage = "";
      for (let l = 0; l < 20; l++) {
        const locationsUrl = new URL(`https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations`);
        locationsUrl.searchParams.set("readMask", "name,title");
        locationsUrl.searchParams.set("pageSize", "100");
        if (locationPage) locationsUrl.searchParams.set("pageToken", locationPage);
        const locations = await read<{ locations?: BusinessLocation[]; nextPageToken?: string }>(locationsUrl, token);
        for (const location of locations.locations ?? []) {
          if (!/^locations\/[^/]+$/.test(location.name)) continue;
          const resource = `${account.name}/${location.name}`;
          if (seen.has(resource)) continue;
          seen.add(resource);
          results.push({ resource, title: location.title || account.accountName || resource });
        }
        if (!locations.nextPageToken) break;
        if (l === 19) throw new Error("Google Business Profile returned too many location pages; no locations were connected");
        locationPage = locations.nextPageToken;
      }
    }
    if (!accounts.nextPageToken) return results;
    accountPage = accounts.nextPageToken;
  }
  throw new Error("Google Business Profile returned too many account pages; connect a smaller account set");
}

type LocalPost = { name?: string; summary?: string; createTime?: string; searchUrl?: string; state?: string };
const V4 = "https://mybusiness.googleapis.com/v4";

async function locationOf(connectionId: string): Promise<string> {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId }, select: { platform: true, externalId: true } });
  if (c?.platform !== "google_business" || !/^accounts\/[^/]+\/locations\/[^/]+$/.test(c.externalId)) throw new Error("Choose a connected Google Business Profile");
  return c.externalId;
}
/** Where people can see it, when Google gives an address; its own name otherwise. */
const seenAt = (p: LocalPost) => (p.searchUrl?.startsWith("https://") ? p.searchUrl : p.name ?? "");

/** One update on the profile: words, and a picture when there is one. Google takes no video here. */
export async function createGoogleBusinessPost(connectionId: string, summary: string, imageUrl: string | null, beforePublic: () => Promise<void>): Promise<string> {
  const text = summary.trim();
  if (!text || text.length > 1500) throw new Error("A Google Business update needs 1 to 1,500 characters");
  if (hasPhone(text)) throw new Error("Google does not accept phone numbers in an update. Take the number out of the words");
  const place = await locationOf(connectionId), token = await googleBusinessAccessToken(connectionId);
  await beforePublic();
  const r = await fetch(`${V4}/${place}/localPosts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ languageCode: "en", summary: text, topicType: "STANDARD", ...(imageUrl ? { media: [{ mediaFormat: "PHOTO", sourceUrl: imageUrl }] } : {}) }),
    signal: AbortSignal.timeout(30_000),
  });
  const p = (await r.json().catch(() => ({}))) as LocalPost & { error?: { message?: string } };
  if (!r.ok || !p.name) throw new Error(`Google Business: ${p.error?.message ?? `answered ${r.status}`}`);
  if (p.state === "REJECTED") throw new Error("Google Business turned this update down. Check the words and the picture against Google's rules");
  return seenAt(p);
}

/** An update that may have gone out before its answer was lost. null: it is not there. */
export async function findGoogleBusinessPost(connectionId: string, summary: string, since: number): Promise<string | null> {
  const place = await locationOf(connectionId);
  const d = await read<{ localPosts?: LocalPost[] }>(new URL(`${V4}/${place}/localPosts?pageSize=20`), await googleBusinessAccessToken(connectionId));
  const hit = (d.localPosts ?? []).find((p) => (p.summary ?? "").trim() === summary.trim() && p.createTime && Date.parse(p.createTime) >= since);
  return hit ? seenAt(hit) : null;
}

export async function googleBusinessAccessToken(connectionId: string): Promise<string> {
  const connection = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!connection || connection.platform !== "google_business") throw new Error("Google Business Profile location is not connected");
  if (!connection.expiresAt || connection.expiresAt.getTime() > Date.now() + 60_000) return decryptToken(connection.accessToken);
  if (!connection.refreshToken) throw new Error("Google Business Profile access expired; reconnect this location");
  if (!hasEnv("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")) {
    await refreshOnWeb(connection.id);
    const fresh = await prisma.socialConnection.findUnique({ where: { id: connection.id } });
    if (!fresh) throw new Error("Google Business Profile location was disconnected");
    return decryptToken(fresh.accessToken);
  }
  const tokens = await googleTokenRequest({ grant_type: "refresh_token", refresh_token: decryptToken(connection.refreshToken) });
  await prisma.socialConnection.update({ where: { id: connection.id }, data: { accessToken: encryptToken(tokens.access_token), expiresAt: new Date(Date.now() + tokens.expires_in * 1000) } });
  return tokens.access_token;
}
