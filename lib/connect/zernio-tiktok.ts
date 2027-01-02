import { randomUUID } from "crypto";
import { prisma } from "@/lib/db/client";
import { decryptToken } from "@/lib/meta/oauth";
import type { TiktokCreator, TiktokSettings } from "@/lib/connect/tiktok";

/**
 * TikTok through Zernio. TikTok's own review turns away tools an agency uses for
 * the accounts it manages, so posts of our own app stay private. Zernio's app is
 * already allowed to post publicly. Such an account is an ordinary "tiktok"
 * connection whose externalId is "zernio:<their account id>".
 */

const API = "https://api.zernio.com/v2";
const MARK = "zernio:";
/** Their first two accounts are free. We never open a third by accident. */
export const FREE_ACCOUNTS = 2;

export const isZernio = (externalId: string) => externalId.startsWith(MARK);
export const zernioExternalId = (accountId: string) => `${MARK}${accountId}`;
const accountOf = (externalId: string) => externalId.slice(MARK.length);

export async function zernio<T>(key: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${key}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const d = (await r.json().catch(() => null)) as (T & { error?: { message?: string } | string }) | null;
  if (!r.ok || !d) throw new Error(`TikTok: ${(typeof d?.error === "string" ? d.error : d?.error?.message) ?? `Zernio answered ${r.status}`}`);
  return d;
}

/** The workspace's key, kept encrypted. Null when TikTok has not been set up this way. */
export async function zernioKey(workspaceId: string): Promise<string | null> {
  const c = await prisma.zernioConnection.findUnique({ where: { workspaceId }, select: { apiKey: true } });
  return c ? decryptToken(c.apiKey) : null;
}

export async function open(connectionId: string) {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || !isZernio(c.externalId)) throw new Error("TikTok account is no longer connected");
  const key = await zernioKey(c.workspaceId);
  if (!key) throw new Error("TikTok: the Zernio key is missing. Add it again in Settings");
  let accountId = accountOf(c.externalId);
  if (!/^[0-9a-f]{24}$/i.test(accountId)) {
    // Saved without its number. Find it again by its TikTok username.
    const { data } = await zernio<{ data: ZernioAccount[] }>(key, "/accounts?platform=tiktok&limit=100");
    const found = data.find((a) => a.username && a.username.toLowerCase() === c.handle?.toLowerCase());
    if (!found) throw new Error("TikTok connection expired; reconnect the account");
    accountId = found.id;
    await prisma.socialConnection.update({ where: { id: c.id }, data: { externalId: zernioExternalId(accountId) } });
  }
  return { c, key, accountId };
}

export type ZernioAccount = { id: string; platform: string; username?: string; displayName?: string; profilePicture?: string | null; isActive?: boolean; needsReconnection?: boolean };
export const zernioAccount = (key: string, id: string) => zernio<ZernioAccount>(key, `/accounts/${encodeURIComponent(id)}`);

/** Throws when the account can no longer post. */
export async function zernioTiktokReady(connectionId: string): Promise<{ key: string; account: ZernioAccount }> {
  const { key, accountId } = await open(connectionId);
  const account = await zernioAccount(key, accountId);
  if (account.isActive === false || account.needsReconnection) throw new Error("TikTok connection expired; reconnect the account");
  return { key, account };
}

/** On this kind of account TikTok takes public videos only, up to 10 minutes. */
export async function zernioTiktokCreator(connectionId: string): Promise<TiktokCreator> {
  const { account } = await zernioTiktokReady(connectionId);
  return { nickname: account.displayName || account.username || "TikTok", avatar: account.profilePicture ?? null, privacyOptions: ["PUBLIC_TO_EVERYONE"], commentDisabled: false, duetDisabled: false, stitchDisabled: false, maxDurationSec: 600 };
}

type Leg = { status: string; platformPostUrl: string | null; error: { message: string } | null };
type ZernioPost = { id: string; status: string; platforms: Leg[] };
/** Its public address once TikTok gives one; Zernio's own id until then. */
const seenAt = (p: ZernioPost) => (p.platforms[0]?.platformPostUrl?.startsWith("https://") ? p.platforms[0].platformPostUrl : `${MARK}${p.id}`);
const ended = (p: ZernioPost) => ["published", "failed", "cancelled"].includes(p.platforms[0]?.status ?? p.status);
const failed = (p: ZernioPost) => ["failed", "cancelled"].includes(p.platforms[0]?.status ?? p.status);

export async function postToZernioTiktok(connectionId: string, videoUrl: string, caption: string, s: TiktokSettings, beforePublic: (ref?: string) => Promise<void>, wait = { every: 6_000, times: 20 }): Promise<string> {
  if (s.privacy !== "PUBLIC_TO_EVERYONE") throw new Error("TikTok: this account posts to Everyone only. Choose Everyone under who can view");
  const { key, account } = await zernioTiktokReady(connectionId);
  const ref = randomUUID();
  await beforePublic(ref);
  let post = await zernio<ZernioPost>(key, "/posts", {
    content: caption.slice(0, 2200),
    mediaItems: [{ type: "video", url: videoUrl }],
    platforms: [{
      platform: "tiktok", accountId: account.id,
      platformOptions: {
        privacyLevel: s.privacy, allowComment: s.allowComment, allowDuet: s.allowDuet, allowStitch: s.allowStitch,
        ...(s.commercial ? { isBrandOrganicPost: s.yourBrand, brandPartnerPromote: s.brandedContent } : { commercialContentType: "none" }),
        contentPreviewConfirmed: true, expressConsentGiven: true,
      },
    }],
    externalId: ref,
    publishNow: true,
  }, ref);
  // TikTok takes a minute or two with a video. Stay for the result when we can.
  for (let i = 0; i < wait.times && !ended(post); i++) {
    await new Promise((r) => setTimeout(r, wait.every));
    post = await zernio<ZernioPost>(key, `/posts/${post.id}`).catch(() => post);
  }
  if (failed(post)) throw new Error(`TikTok did not take the video: ${post.platforms[0]?.error?.message ?? "no reason given"}`);
  return seenAt(post);
}

/** A video whose answer was lost: its address, or null when it is certainly not on TikTok. */
export async function findZernioTiktok(connectionId: string, ref: string): Promise<string | null | undefined> {
  if (!ref) return undefined;
  const { key } = await open(connectionId);
  const { data } = await zernio<{ data: ZernioPost[] }>(key, `/posts?externalId=${encodeURIComponent(ref)}&limit=1`);
  return !data[0] || failed(data[0]) ? null : seenAt(data[0]);
}

export async function zernioTiktokStatus(connectionId: string, saved: string): Promise<{ status: string; reason: string | null }> {
  if (!saved.startsWith(MARK)) return { status: "PUBLISH_COMPLETE", reason: null };
  const { key } = await open(connectionId);
  const p = await zernio<ZernioPost>(key, `/posts/${encodeURIComponent(accountOf(saved))}`);
  return failed(p) ? { status: "FAILED", reason: p.platforms[0]?.error?.message ?? null } : { status: ended(p) ? "PUBLISH_COMPLETE" : "PROCESSING_UPLOAD", reason: null };
}
