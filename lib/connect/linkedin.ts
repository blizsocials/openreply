import { openVideo } from "@/lib/connect/gdrive";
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
/**
 * Upload one MP4 for the Page (Videos API: initialise, upload each part,
 * finalise, then wait until LinkedIn has processed it). Returns the video URN.
 */
export async function linkedinUploadVideo(token: string, pageId: string, videoUrl: string, opts: { maxWaitMs?: number } = {}): Promise<string> {
  const src = await openVideo(videoUrl);
  if (!src.ok) throw new Error("LinkedIn: could not read the video to upload");
  const bytes = Buffer.from(await src.arrayBuffer());
  if (bytes.length < 75 * 1024) throw new Error("LinkedIn: videos must be at least 75 KB");
  if (bytes.length > 500 * 1024 * 1024) throw new Error("LinkedIn: videos can be up to 500 MB");
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const init = await liFetch(`${REST}/videos?action=initializeUpload`, {
    method: "POST",
    headers,
    body: JSON.stringify({ initializeUploadRequest: { owner: `urn:li:organization:${pageId}`, fileSizeBytes: bytes.length, uploadCaptions: false, uploadThumbnail: false } }),
  });
  type Init = { value?: { video?: string; uploadToken?: string; uploadInstructions?: Array<{ uploadUrl: string; firstByte: number; lastByte: number }> }; message?: string };
  const data = (await init.json().catch(() => ({}))) as Init;
  const video = data.value?.video;
  const parts = data.value?.uploadInstructions ?? [];
  if (!init.ok || !video || !parts.length) throw new Error(`LinkedIn: ${data.message ?? init.status}`);
  const etags: string[] = [];
  for (const part of parts) {
    const put = await fetch(part.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: bytes.subarray(part.firstByte, part.lastByte + 1) });
    const etag = put.headers.get("etag");
    if (!put.ok || !etag) throw new Error(`LinkedIn: video upload failed (${put.status})`);
    etags.push(etag.replace(/^"|"$/g, ""));
  }
  const fin = await liFetch(`${REST}/videos?action=finalizeUpload`, {
    method: "POST",
    headers,
    body: JSON.stringify({ finalizeUploadRequest: { video, uploadToken: data.value?.uploadToken ?? "", uploadedPartIds: etags } }),
  });
  if (!fin.ok) throw new Error(`LinkedIn: ${((await fin.json().catch(() => ({}))) as { message?: string }).message ?? fin.status}`);
  // A post that points at a video still processing fails, so wait for AVAILABLE.
  const deadline = Date.now() + (opts.maxWaitMs ?? 8 * 60_000);
  while (Date.now() < deadline) {
    const st = await linkedinGet<{ status?: string; processingFailureReason?: string }>(`/videos/${encodeURIComponent(video)}`, token).catch(() => ({ status: "PROCESSING" }) as { status?: string; processingFailureReason?: string });
    if (st.status === "AVAILABLE") return video;
    if (st.status === "PROCESSING_FAILED") throw new Error(`LinkedIn could not process the video${st.processingFailureReason ? `: ${st.processingFailureReason}` : ""}`);
    await new Promise((r) => setTimeout(r, 10_000));
  }
  throw new Error("LinkedIn is still processing the video. It will be retried.");
}

export async function linkedinPublish(token: string, pageId: string, text: string, opts: { link?: string; imageUrls?: string[]; videoUrl?: string | null; title?: string } = {}, beforePublic: (ref?: string) => Promise<void> = async () => {}): Promise<string> {
  const body: Record<string, unknown> = {
    author: `urn:li:organization:${pageId}`,
    commentary: text,
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
  const urls = (opts.imageUrls ?? []).slice(0, 9);
  if (opts.videoUrl) {
    body.content = { media: { id: await linkedinUploadVideo(token, pageId, opts.videoUrl), title: (opts.title ?? text).replace(/\s+/g, " ").slice(0, 200) } };
  } else if (urls.length === 1) {
    body.content = { media: { id: await linkedinUploadImage(token, pageId, urls[0]) } };
  } else if (urls.length > 1) {
    const ids: string[] = [];
    for (const u of urls) ids.push(await linkedinUploadImage(token, pageId, u));
    body.content = { multiImage: { images: ids.map((id) => ({ id, altText: "" })) } };
  } else if (opts.link) {
    body.content = { article: { source: opts.link, title: text.slice(0, 200) } };
  }
  await beforePublic();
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

export type LinkedinComment = { urn: string; id: string; actor: string; actorName: string | null; text: string; at: number; fromPage: boolean; parent: string | null };

/** Comments on one Page post (newest first), with replies flagged by their parent. */
export async function linkedinComments(token: string, pageId: string, postUrn: string): Promise<LinkedinComment[]> {
  type El = { id?: string; commentUrn?: string; $URN?: string; actor?: string; message?: { text?: string }; created?: { time?: number; actor?: string }; parentComment?: string };
  const data = await linkedinGet<{ elements?: El[] }>(`/socialActions/${encodeURIComponent(postUrn)}/comments?count=50`, token);
  const org = `urn:li:organization:${pageId}`;
  const out = (data.elements ?? []).map((e) => {
    const actor = e.actor ?? e.created?.actor ?? "";
    return { urn: e.commentUrn ?? e.$URN ?? "", id: String(e.id ?? ""), actor, actorName: null as string | null, text: e.message?.text ?? "", at: e.created?.time ?? 0, fromPage: actor === org, parent: e.parentComment ?? null };
  }).filter((c) => c.urn && c.text);
  // Names of the people who commented (best effort; members' names may be private).
  for (const c of out) {
    if (!c.actor.startsWith("urn:li:person:") || c.fromPage) continue;
    const p = await linkedinGet<{ localizedFirstName?: string; localizedLastName?: string }>(`/people/(id:${encodeURIComponent(c.actor.split(":").pop() ?? "")})`, token).catch(() => null);
    if (p?.localizedFirstName) c.actorName = `${p.localizedFirstName} ${p.localizedLastName ?? ""}`.trim();
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Reply as the Page: to the post itself, or to one comment (nested reply). */
export async function linkedinReply(token: string, pageId: string, postUrn: string, text: string, parentCommentUrn?: string | null): Promise<string> {
  const target = parentCommentUrn || postUrn;
  // The object is the post's activity; a comment URN carries it: urn:li:comment:(urn:li:activity:1,2).
  const object = parentCommentUrn?.match(/\((urn:li:[a-zA-Z]+:\d+),/)?.[1] ?? postUrn;
  const res = await liFetch(`${REST}/socialActions/${encodeURIComponent(target)}/comments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ actor: `urn:li:organization:${pageId}`, object, message: { text: text.slice(0, 1250) }, ...(parentCommentUrn ? { parentComment: parentCommentUrn } : {}) }),
  });
  if (!res.ok) throw new Error(`LinkedIn: ${((await res.json().catch(() => ({}))) as { message?: string }).message ?? res.status}`);
  return res.headers.get("x-restli-id") ?? "";
}
