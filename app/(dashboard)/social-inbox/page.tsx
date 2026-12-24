"use client";

/** Inbox, LinkedIn and Telegram: comments on our LinkedIn Page posts and Telegram messages, answered from one place. */

import { useState } from "react";
import { api, Box, Msg, Tabs, useLoad } from "@/components/growth/ui";

type LiComment = { urn: string; actor: string; actorName: string | null; text: string; at: number; fromPage: boolean; parent: string | null };
type LiPost = { postId: string; urn: string; caption: string; publishedAt: string; comments: LiComment[] };
type LiPage = { connectionId: string; page: string; posts: LiPost[]; error: string | null };
type TgMessage = { id: number; connection_id: string; chat_id: string; chat_title: string; chat_type: string; message_id: number; reply_to: number | null; from_name: string; from_username: string; text: string; direction: string; sent_at: string };
type Data = { linkedin: LiPage[]; telegram: { connections: { id: string; name: string; error: string | null; checkedAt: string | null }[]; messages: TgMessage[] } };

const when = (t: number | string) => new Date(t).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function ReplyBox({ onSend, label }: { onSend: (text: string) => Promise<void>; label: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-1 text-[13px] font-semibold underline">Reply</button>;
  return (
    <div className="mt-2 space-y-2">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1250} aria-label={label} className="w-full rounded-xl border border-border p-2.5 text-sm" placeholder="Write your reply" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !text.trim()} onClick={async () => { setBusy(true); setErr(null); try { await onSend(text); setText(""); setOpen(false); } catch (e) { setErr(e instanceof Error ? e.message : "Could not send"); } finally { setBusy(false); } }} className="min-h-[40px] rounded-xl bg-[#FFD701] px-4 text-sm font-bold disabled:opacity-50">{busy ? "Sending…" : "Send reply"}</button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-[40px] rounded-xl border border-border px-3 text-sm font-semibold">Cancel</button>
        {err && <span className="text-sm text-red-700">{err}</span>}
      </div>
    </div>
  );
}

export default function SocialInboxPage() {
  const { data, error, reload } = useLoad<Data>("/api/social-inbox");
  const [tab, setTab] = useState<"linkedin" | "telegram">("linkedin");
  if (error) return <Msg error={error} />;
  if (!data) return <Msg text="Loading LinkedIn comments and Telegram messages…" />;

  const liCount = data.linkedin.reduce((n, p) => n + p.posts.reduce((m, x) => m + x.comments.filter((c) => !c.fromPage).length, 0), 0);
  const tgIn = data.telegram.messages.filter((m) => m.direction === "in");
  const chats = [...new Map(data.telegram.messages.map((m) => [`${m.connection_id}:${m.chat_id}`, m])).values()];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Tabs tabs={[["linkedin", `LinkedIn comments${liCount ? ` (${liCount})` : ""}`], ["telegram", `Telegram${tgIn.length ? ` (${tgIn.length})` : ""}`]] as const} value={tab} onChange={setTab} />

      {tab === "linkedin" && (
        data.linkedin.length === 0 ? <Box><p className="text-sm text-muted">No LinkedIn Page is connected. Connect one on Clients, then posts published from Schedule show their comments here.</p></Box> : data.linkedin.map((pg) => (
          <Box key={pg.connectionId} className="space-y-3">
            <p className="font-semibold">{pg.page}</p>
            {pg.error && <p className="rounded-xl bg-[#FFF1E0] p-3 text-sm text-[#8A4B08]">{pg.error}. LinkedIn may still be limiting this app until Community Management access is approved.</p>}
            {pg.posts.length === 0 && !pg.error && <p className="text-sm text-muted">No posts published to this Page from Schedule in the last 30 days.</p>}
            {pg.posts.map((p) => (
              <div key={p.urn} className="rounded-xl border border-border p-3">
                <p className="text-[13px] text-muted">Your post, {when(p.publishedAt)}</p>
                <p className="text-sm">{p.caption || "(no text)"}</p>
                {p.comments.length === 0 ? <p className="mt-2 text-[13px] text-muted">No comments yet.</p> : (
                  <ul className="mt-2 space-y-2">
                    {p.comments.map((c) => (
                      <li key={c.urn} className={`rounded-lg p-2.5 text-sm ${c.fromPage ? "ml-6 bg-[#FFFBE0]" : c.parent ? "ml-6 bg-[#F7F6F1]" : "bg-[#F7F6F1]"}`}>
                        <p className="text-[12px] font-semibold">{c.fromPage ? "Your Page" : c.actorName ?? "A LinkedIn member"} <span className="font-normal text-muted">{c.at ? when(c.at) : ""}</span></p>
                        <p className="whitespace-pre-wrap">{c.text}</p>
                        {!c.fromPage && <ReplyBox label={`Reply to ${c.actorName ?? "this comment"}`} onSend={async (text) => { await api("/api/social-inbox", { action: "linkedin", connectionId: pg.connectionId, postUrn: p.urn, parent: c.parent ? null : c.urn, text }); reload(); }} />}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </Box>
        ))
      )}

      {tab === "telegram" && (
        data.telegram.connections.length === 0 ? <Box><p className="text-sm text-muted">No Telegram bot is connected. Connect one on Clients and make the bot an admin of the group.</p></Box> : (
          <>
            {data.telegram.connections.filter((c) => c.error).map((c) => (
              <p key={c.id} className="rounded-xl bg-[#FFF1E0] p-3 text-sm text-[#8A4B08]">{c.name}: {c.error}{/webhook/i.test(c.error ?? "") ? ". This bot is set up to send its messages somewhere else (a webhook), so it cannot be read here until that is removed." : ""}</p>
            ))}
            {chats.length === 0 ? <Box><p className="text-sm text-muted">No messages in the last 30 days. Messages appear here within a minute. In groups the bot must be an admin to see every message; in a private chat the person must press Start first.</p></Box> : chats.map((chat) => {
              const thread = data.telegram.messages.filter((m) => m.connection_id === chat.connection_id && m.chat_id === chat.chat_id).slice().reverse();
              return (
                <Box key={`${chat.connection_id}:${chat.chat_id}`} className="space-y-2">
                  <p className="font-semibold">{chat.chat_title || "Private chat"} <span className="text-[12px] font-normal text-muted">{chat.chat_type === "private" ? "Direct message" : "Group"}</span></p>
                  <ul className="space-y-2">
                    {thread.slice(-15).map((m) => (
                      <li key={m.id} className={`rounded-lg p-2.5 text-sm ${m.direction === "out" ? "ml-8 bg-[#FFFBE0]" : "mr-8 bg-[#F7F6F1]"}`}>
                        <p className="text-[12px] font-semibold">{m.direction === "out" ? "You" : m.from_name}{m.from_username ? <span className="font-normal text-muted"> @{m.from_username}</span> : null} <span className="font-normal text-muted">{when(m.sent_at)}</span></p>
                        <p className="whitespace-pre-wrap">{m.text}</p>
                        {m.direction === "in" && <ReplyBox label={`Reply to ${m.from_name}`} onSend={async (text) => { await api("/api/social-inbox", { action: "telegram", id: m.id, text }); reload(); }} />}
                      </li>
                    ))}
                  </ul>
                </Box>
              );
            })}
          </>
        )
      )}
    </div>
  );
}
