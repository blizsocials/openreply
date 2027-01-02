import { prisma } from "@/lib/db/client";
import { decryptToken } from "@/lib/meta/oauth";
import type { TiktokCreator, TiktokSettings } from "@/lib/connect/tiktok";

/**
 * TikTok through Buffer, for accounts beyond the two free places at Zernio.
 * Buffer's free plan holds three accounts and only posts: no comments, messages
 * or results. The account is connected inside Buffer; here it is a "tiktok"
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
  if (!r.ok || !d?.data || d.errors?.length) throw new Error(`TikTok: ${d?.errors?.[0]?.message ?? `Buffer answered ${r.status}`}`);
  return d.data;
}

export type BufferChannel = { id: string; name: string; displayName: string | null; service: string; avatar: string | null; isDisconnected: boolean };
const FIELDS = "id name displayName service avatar isDisconnected";

export async function bufferTiktoks(key: string): Promise<BufferChannel[]> {
  const { account } = await ask<{ account: { organizations: { id: string }[] } }>(key, "query { account { organizations { id } } }");
  const lists = await Promise.all(account.organizations.map((o) => ask<{ channels: BufferChannel[] }>(key, `query($o: OrganizationId!) { channels(input: { organizationId: $o }) { ${FIELDS} } }`, { o: o.id })));
  return lists.flatMap((l) => l.channels).filter((c) => c.service === "tiktok");
}

async function open(connectionId: string) {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || !isBuffer(c.externalId)) throw new Error("TikTok account is no longer connected");
  return { c, key: decryptToken(c.accessToken), channelId: c.externalId.slice(MARK.length) };
}

export async function bufferTiktokReady(connectionId: string) {
  const { key, channelId, c } = await open(connectionId);
  const ch = (await bufferTiktoks(key)).find((x) => x.id === channelId);
  if (!ch || ch.isDisconnected) throw new Error("TikTok connection expired; reconnect the account in Buffer");
  return { key, channelId, c, ch };
}

/** Buffer gives no choice of audience: what it posts is public. Comment, duet and stitch follow the account's own TikTok settings. */
export async function bufferTiktokCreator(connectionId: string): Promise<TiktokCreator> {
  const { c, ch } = await bufferTiktokReady(connectionId);
  return { nickname: ch.displayName || ch.name || c.name, avatar: ch.avatar || null, privacyOptions: ["PUBLIC_TO_EVERYONE"], commentDisabled: false, duetDisabled: false, stitchDisabled: false, maxDurationSec: 600 };
}

type BufferPost = { id: string; status: string; externalLink: string | null; error: { message: string } | null };
const readPost = async (key: string, id: string) => (await ask<{ post: BufferPost }>(key, "query($id: PostId!) { post(input: { id: $id }) { id status externalLink error { message } } }", { id })).post;
const seenAt = (p: BufferPost) => (p.externalLink?.startsWith("https://") ? p.externalLink : `${MARK}${p.id}`);

export async function postToBufferTiktok(connectionId: string, videoUrl: string, caption: string, s: TiktokSettings, beforePublic: (ref?: string) => Promise<void>, wait = { every: 6_000, times: 20 }): Promise<string> {
  if (s.privacy !== "PUBLIC_TO_EVERYONE") throw new Error("TikTok: this account posts to Everyone only. Choose Everyone under who can view");
  const { key, channelId } = await bufferTiktokReady(connectionId);
  await beforePublic();
  const { createPost: made } = await ask<{ createPost: { post?: { id: string }; message?: string } }>(key,
    "mutation($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }",
    { input: { channelId, text: caption.slice(0, 2200), schedulingType: "automatic", mode: "shareNow", needsApproval: false, assets: [{ video: { url: videoUrl } }], ...(s.commercial ? { metadata: { tiktok: { isBrandOrganic: s.yourBrand, isBrandedContent: s.brandedContent } } } : {}) } });
  if (!made.post?.id) throw new Error(`TikTok did not take the video: ${made.message ?? "Buffer gave no reason"}`);
  let post: BufferPost = { id: made.post.id, status: "sending", externalLink: null, error: null };
  for (let i = 0; i < wait.times && !["sent", "error"].includes(post.status); i++) {
    await new Promise((r) => setTimeout(r, wait.every));
    post = await readPost(key, post.id).catch(() => post);
  }
  if (post.status === "error") throw new Error(`TikTok did not take the video: ${post.error?.message ?? "Buffer gave no reason"}`);
  return seenAt(post);
}

/** A video whose answer was lost: Buffer's own list for this account says whether it got there. */
export async function findBufferTiktok(connectionId: string, caption: string, since: number): Promise<string | null | undefined> {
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
