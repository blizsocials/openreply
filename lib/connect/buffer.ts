import { prisma } from "@/lib/db/client";
import { decryptToken } from "@/lib/meta/oauth";
import { X_LIMIT, xLength } from "@/lib/schedule/media-fit";
import type { TiktokCreator, TiktokSettings } from "@/lib/connect/tiktok";

/**
 * TikTok and X through Buffer: TikTok beyond the two free places at Zernio, and X
 * without X's own prepaid credit.
 * Buffer's free plan holds three accounts and only posts: no comments, messages
 * or results. The account is connected inside Buffer; here it is a "tiktok" or "x"
 * connection whose externalId is "buffer:<channel id>", with Buffer's key as its
 * encrypted token.
 */

const MARK = "buffer:";
export const isBuffer = (externalId: string) => externalId.startsWith(MARK);
export const bufferExternalId = (channelId: string) => `${MARK}${channelId}`;

async function ask<T>(key: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch("https://api.buffer.com", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const d = (await r.json().catch(() => null)) as { data?: T; errors?: { message?: string }[] } | null;
  if (!r.ok || !d?.data || d.errors?.length) throw new Error(`Buffer: ${d?.errors?.[0]?.message ?? `Buffer answered ${r.status}`}`);
  return d.data;
}

export type BufferChannel = { id: string; name: string; displayName: string | null; service: string; avatar: string | null; isDisconnected: boolean; org: string };
const FIELDS = "id name displayName service avatar isDisconnected";

/** Buffer's name for a network, and ours. */
const OURS: Record<string, "tiktok" | "x"> = { tiktok: "tiktok", twitter: "x" };
export const bufferPlatform = (c: BufferChannel) => OURS[c.service];

export async function bufferChannels(key: string): Promise<BufferChannel[]> {
  const { account } = await ask<{ account: { organizations: { id: string }[] } }>(key, "query { account { organizations { id } } }");
  const lists = await Promise.all(account.organizations.map((o) => ask<{ channels: Omit<BufferChannel, "org">[] }>(key, `query($o: OrganizationId!) { channels(input: { organizationId: $o }) { ${FIELDS} } }`, { o: o.id }).then((l) => l.channels.map((c) => ({ ...c, org: o.id }))))));
  return lists.flat().filter((c) => c.service in OURS);
}

async function open(connectionId: string) {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || !isBuffer(c.externalId)) throw new Error("This account is no longer connected");
  return { c, key: decryptToken(c.accessToken), channelId: c.externalId.slice(MARK.length) };
}

export async function bufferReady(connectionId: string) {
  const { key, channelId, c } = await open(connectionId);
  const ch = (await bufferChannels(key)).find((x) => x.id === channelId);
  if (!ch || ch.isDisconnected) throw new Error(`${c.platform === "x" ? "X" : "TikTok"} connection expired; reconnect the account in Buffer`);
  return { key, channelId, c, ch };
}

const ENDING: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Buffer posts only from its own copy, so it fetches the picture or video first. Returns its number for that copy. */
export async function bufferUpload(key: string, org: string, url: string, kind: "image" | "video", first = 5_000): Promise<string> {
  let ending = "mp4";
  if (kind === "image") {
    const f = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    await f.body?.cancel().catch(() => {});
    if (!f.ok) throw new Error("Could not read the picture");
    ending = ENDING[(f.headers.get("content-type") ?? "").split(";")[0]] ?? "jpg";
  }
  const r = await fetch("https://uploads.buffer.com/uploads/url", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "wait=50" },
    body: JSON.stringify({ url, metadata: { filename: `${kind}.${ending}`, organizationId: org } }),
    signal: AbortSignal.timeout(95_000),
  });
  const d = (await r.json().catch(() => null)) as { id?: string; status?: string; error?: unknown } | null;
  if (r.status === 403) throw new Error("Buffer: this key may not upload pictures and videos. Make a new key with full access and paste it in Settings");
  if (!r.ok || !d?.id) throw new Error(`Buffer could not take the ${kind}: ${typeof d?.error === "string" ? d.error : `it answered ${r.status}`}`);
  let status = d.status;
  for (let wait = first, i = 0; status === "processing" && i < 7; i++, wait = Math.min(wait * 2, 60_000)) {
    await nap(wait);
    const a = await ask<{ assets: { edges: { node: { id: string; status: string } }[] } }>(key, "query($o: OrganizationId!, $i: [AssetId!]!) { assets(input: { organizationId: $o, ids: $i }) { edges { node { id status } } } }", { o: org, i: [d.id] }).catch(() => null);
    status = a?.assets.edges.find((e) => e.node.id === d.id)?.node.status ?? status;
  }
  if (status !== "ready") throw new Error(status === "failed" ? `Buffer could not read the ${kind}` : `Buffer is still copying the ${kind}. Try again in a few minutes`);
  return d.id;
}

/** Buffer gives no choice of audience: what it posts is public. Comment, duet and stitch follow the account's own TikTok settings. */
export async function bufferTiktokCreator(connectionId: string): Promise<TiktokCreator> {
  const { c, ch } = await bufferReady(connectionId);
  return { nickname: ch.displayName || ch.name || c.name, avatar: ch.avatar || null, privacyOptions: ["PUBLIC_TO_EVERYONE"], commentDisabled: false, duetDisabled: false, stitchDisabled: false, maxDurationSec: 600 };
}

type BufferPost = { id: string; status: string; externalLink: string | null; error: { message: string } | null };
const readPost = async (key: string, id: string) => (await ask<{ post: BufferPost }>(key, "query($id: PostId!) { post(input: { id: $id }) { id status externalLink error { message } } }", { id })).post;
const seenAt = (p: BufferPost) => (p.externalLink?.startsWith("https://") ? p.externalLink : `${MARK}${p.id}`);

export async function postToBufferTiktok(connectionId: string, videoUrl: string, caption: string, s: TiktokSettings, beforePublic: (ref?: string) => Promise<void>, wait = { every: 6_000, times: 20 }): Promise<string> {
  if (s.privacy !== "PUBLIC_TO_EVERYONE") throw new Error("TikTok: this account posts to Everyone only. Choose Everyone under who can view");
  return publish("TikTok", connectionId, { text: caption.slice(0, 2200) }, { images: [], video: videoUrl }, { ...(s.commercial ? { metadata: { tiktok: { isBrandOrganic: s.yourBrand, isBrandedContent: s.brandedContent } } } : {}) }, beforePublic, wait);
}

/** X through Buffer. Buffer pays X for the post, so a link costs nothing extra here. */
export async function postToBufferX(connectionId: string, text: string, media: { images: string[]; video: string | null }, beforePublic: () => Promise<void>, wait = { every: 6_000, times: 20 }): Promise<string> {
  const words = text.trim();
  if (xLength(words) > X_LIMIT) throw new Error(`X takes up to ${X_LIMIT} characters. Write a shorter version for it`);
  const few = { images: media.images.slice(0, 4), video: media.video };
  if (!words && !few.video && !few.images.length) throw new Error("X needs words or a picture");
  return publish("X", connectionId, { text: words }, few, {}, beforePublic, wait);
}

async function publish(name: string, connectionId: string, content: { text: string }, media: { images: string[]; video: string | null }, extra: Record<string, unknown>, beforePublic: () => Promise<void>, wait: { every: number; times: number }): Promise<string> {
  const { key, channelId, ch } = await bufferReady(connectionId);
  const assets: object[] = [];
  if (media.video) assets.push({ video: { id: await bufferUpload(key, ch.org, media.video, "video", wait.every) } });
  else for (const url of media.images) assets.push({ image: { id: await bufferUpload(key, ch.org, url, "image", wait.every) } });
  await beforePublic();
  const { createPost: made } = await ask<{ createPost: { post?: { id: string }; message?: string } }>(key,
    "mutation($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }",
    { input: { channelId, schedulingType: "automatic", mode: "shareNow", needsApproval: false, ...content, ...(assets.length ? { assets } : {}), ...extra } });
  if (!made.post?.id) throw new Error(`${name} did not take the post: ${made.message ?? "Buffer gave no reason"}`);
  let post: BufferPost = { id: made.post.id, status: "sending", externalLink: null, error: null };
  for (let i = 0; i < wait.times && !["sent", "error"].includes(post.status); i++) {
    await new Promise((r) => setTimeout(r, wait.every));
    post = await readPost(key, post.id).catch(() => post);
  }
  if (post.status === "error") throw new Error(`${name} did not take the post: ${post.error?.message ?? "Buffer gave no reason"}`);
  return seenAt(post);
}

/** A post whose answer was lost: Buffer's own list for this account says whether it got there. */
export async function findOnBuffer(connectionId: string, caption: string, since: number): Promise<string | null | undefined> {
  const { key, channelId } = await open(connectionId);
  const { account } = await ask<{ account: { organizations: { id: string }[] } }>(key, "query { account { organizations { id } } }");
  for (const o of account.organizations) {
    const d = await ask<{ posts: { edges: { node: BufferPost & { text: string; createdAt: string } }[] } }>(key,
      "query($o: OrganizationId!, $c: [ChannelId!]) { posts(first: 50, input: { organizationId: $o, filter: { channelIds: $c } }) { edges { node { id status externalLink error { message } text createdAt } } } }", { o: o.id, c: [channelId] });
    const hit = d.posts.edges.map((e) => e.node).find((p) => p.text.trim() === caption.slice(0, 2200).trim() && Date.parse(p.createdAt) >= since);
    if (hit) return hit.status === "error" ? null : seenAt(hit);
  }
  return null;
}

export async function bufferTiktokStatus(connectionId: string, saved: string): Promise<{ status: string; reason: string | null }> {
  if (!saved.startsWith(MARK)) return { status: "PUBLISH_COMPLETE", reason: null };
  const { key } = await open(connectionId);
  const p = await readPost(key, saved.slice(MARK.length));
  return p.status === "error" ? { status: "FAILED", reason: p.error?.message ?? null } : { status: p.status === "sent" ? "PUBLISH_COMPLETE" : "PROCESSING_UPLOAD", reason: null };
}
