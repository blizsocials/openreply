import { randomUUID } from "crypto";
import { open, zernio } from "@/lib/connect/zernio-tiktok";

/** TikTok comments and messages for the team's Inbox, read through Zernio. */

export type TtComment = { urn: string; actor: string; actorName: string | null; text: string; at: number; fromPage: boolean; parent: string | null };
export type TtPost = { postId: string; urn: string; caption: string; publishedAt: string; comments: TtComment[] };
export type TtChat = { id: string; name: string; handle: string; last: string; at: string; unread: boolean };
export type TtLine = { id: string; text: string; fromMe: boolean; at: string };
export type TtAccount = { posts: TtPost[]; chats: TtChat[]; postsError: string | null; chatsError: string | null };

type Raw = { id: string; message: string; createdTime: string; from?: { id?: string | null; name?: string | null; username?: string | null; isOwner?: boolean }; replies?: Raw[] };
const flat = (c: Raw, parent: string | null = null): TtComment[] => [
  { urn: c.id, actor: c.from?.id ?? "", actorName: c.from?.name || c.from?.username || null, text: c.message ?? "", at: Date.parse(c.createdTime) || 0, fromPage: !!c.from?.isOwner, parent },
  ...(c.replies ?? []).flatMap((r) => flat(r, c.id)),
];
const why = (e: unknown) => (e instanceof Error ? e.message.replace(/^TikTok: /, "") : "TikTok did not answer");

// Zernio allows 60 questions a minute, and every open Inbox asks once a minute, so an answer is shared for most of that time.
const KEEP = 50_000, POSTS = 8;
const kept = new Map<string, { at: number; data: Promise<TtAccount> }>();
export const forget = (connectionId: string) => void kept.delete(connectionId);
export function tiktokInbox(connectionId: string): Promise<TtAccount> {
  const old = kept.get(connectionId);
  if (old && Date.now() - old.at < KEEP) return old.data;
  const data = readAll(connectionId);
  kept.set(connectionId, { at: Date.now(), data });
  return data;
}

async function readAll(connectionId: string): Promise<TtAccount> {
  const out: TtAccount = { posts: [], chats: [], postsError: null, chatsError: null };
  let key: string, accountId: string;
  try { ({ key, accountId } = await open(connectionId)); } catch (e) { return { ...out, postsError: why(e), chatsError: why(e) }; }
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  await Promise.all([
    (async () => {
      const { data } = await zernio<{ data: { id: string; content: string; createdTime: string; commentCount: number }[] }>(key, `/comments/posts?accountId=${accountId}&minComments=1&since=${encodeURIComponent(since)}&limit=${POSTS}`);
      out.posts = await Promise.all(data.slice(0, POSTS).map(async (p) => {
        const c = await zernio<{ data: Raw[] }>(key, `/comments?accountId=${accountId}&postId=${encodeURIComponent(p.id)}&limit=50`).catch((e) => { out.postsError = why(e); return { data: [] as Raw[] }; });
        return { postId: p.id, urn: p.id, caption: (p.content ?? "").slice(0, 300), publishedAt: p.createdTime, comments: c.data.flatMap((x) => flat(x)) };
      }));
    })().catch((e) => { out.postsError = why(e); }),
    (async () => {
      const { data } = await zernio<{ data: { id: string | null; platformConversationId: string; participantName: string | null; participantUsername?: string | null; lastMessage: string | null; updatedTime: string; unreadCount?: number }[] }>(key, `/conversations?accountId=${accountId}&platform=tiktok&limit=50`);
      out.chats = data.filter((c) => c.id).map((c) => ({ id: c.id!, name: c.participantName || c.participantUsername || "TikTok user", handle: c.participantUsername ?? "", last: c.lastMessage ?? "", at: c.updatedTime, unread: (c.unreadCount ?? 0) > 0 }));
    })().catch((e) => { out.chatsError = why(e); }),
  ]);
  return out;
}

export async function tiktokChat(connectionId: string, chat: string): Promise<TtLine[]> {
  const { key, accountId } = await open(connectionId);
  const { data } = await zernio<{ data: { id: string; direction: string; message: string | null; attachments?: { type: string }[]; createdAt?: string; sentAt?: string }[] }>(key, `/conversations/${encodeURIComponent(chat)}/messages?accountId=${accountId}&sort=sent-desc&limit=50`);
  return data.reverse().map((m) => ({ id: m.id, text: m.message || (m.attachments?.length ? `(${m.attachments[0].type}) Open TikTok to see it.` : ""), fromMe: m.direction === "outgoing", at: m.sentAt ?? m.createdAt ?? "" }));
}

export async function sendTiktokMessage(connectionId: string, chat: string, text: string) {
  const { key, accountId } = await open(connectionId);
  await zernio(key, "/messages", { conversationId: chat, accountId, message: text }, randomUUID());
  forget(connectionId);
}

/** A comment's id starts with the account it was left for, so nobody can answer through another client's account. */
export async function replyTiktokComment(connectionId: string, comment: string, text: string) {
  const { key, accountId } = await open(connectionId);
  if (!comment.startsWith(`${accountId}:`)) throw new Error("Choose a comment to reply to.");
  await zernio(key, `/comments/${encodeURIComponent(comment)}/replies`, { text }, randomUUID());
  forget(connectionId);
}
