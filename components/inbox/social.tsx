"use client";

/** LinkedIn comments on our Page posts, and Telegram messages, answered from one place. */
import { useEffect, useRef, useState } from "react";
import { api, useLoad } from "@/components/flows/ui";
import { Ico, Lines, Nobody, Places, short, Who } from "@/components/inbox/parts";

type LiComment = { urn: string; actor: string; actorName: string | null; text: string; at: number; fromPage: boolean; parent: string | null };
type LiPost = { postId: string; urn: string; caption: string; publishedAt: string; comments: LiComment[] };
type LiPage = { connectionId: string; page: string; posts: LiPost[]; error: string | null };
type TgMessage = { id: number; connection_id: string; chat_id: string; chat_title: string; chat_type: string; from_name: string; from_username: string; text: string; direction: string; sent_at: string };
type Data = { linkedin: LiPage[]; telegram: { connections: { id: string; name: string; error: string | null }[]; messages: TgMessage[] } };
const iso = (t: number) => (t ? new Date(t).toISOString() : null);

export default function SocialInbox() {
  const { data, error, loading, reload } = useLoad<Data>("/api/social-inbox");
  const [tab, setTab] = useState<"linkedin" | "telegram">("linkedin");
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const again = useRef(reload);
  useEffect(() => { again.current = reload; });
  useEffect(() => { const t = setInterval(() => { setNow(Date.now()); if (!document.hidden) again.current(); }, 60_000); return () => clearInterval(t); }, []);
  const has = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const posts = (data?.linkedin ?? []).flatMap((pg) => pg.posts.map((p) => ({ pg, p, people: p.comments.filter((c) => !c.fromPage).length, wait: p.comments.length > 0 && !p.comments.reduce((a, b) => (b.at > a.at ? b : a)).fromPage }))).filter((x) => has(`${x.pg.page} ${x.p.caption} ${x.p.comments.map((c) => c.text).join(" ")}`));
  const msgs = data?.telegram.messages ?? [];
  const chats = [...new Set(msgs.map((m) => `${m.connection_id}:${m.chat_id}`))].map((key) => { const all = msgs.filter((m) => `${m.connection_id}:${m.chat_id}` === key).sort((a, b) => a.sent_at.localeCompare(b.sent_at)); const last = all[all.length - 1]; return { key, all, last, name: last.chat_title || all.find((m) => m.direction === "in")?.from_name || "Private chat", wait: last.direction === "in" }; }).filter((c) => has(`${c.name} ${c.last.text}`)).sort((a, b) => b.last.sent_at.localeCompare(a.last.sent_at));
  const post = posts.find((x) => x.p.urn === open), chat = chats.find((c) => c.key === open);
  const split = <T extends { wait: boolean }>(l: T[]) => ([["Answer these", l.filter((x) => x.wait)], ["Earlier", l.filter((x) => !x.wait)]] as const).filter((g) => g[1].length);
  const troubles = tab === "linkedin" ? (data?.linkedin ?? []).filter((p) => p.error).map((p) => `${p.page}: LinkedIn has not fully approved comments for our app yet.`) : (data?.telegram.connections ?? []).filter((c) => c.error).map((c) => `${c.name}: ${c.error}${/webhook/i.test(c.error ?? "") ? ". This bot sends its messages somewhere else, so they cannot show here until that is removed." : ""}`);
  const none = !data ? "" : q ? "Nothing matches that" : tab === "linkedin" ? (data.linkedin.length ? "No LinkedIn posts from Schedule in the last 30 days" : "No LinkedIn Page is connected yet. Add one in Clients.") : data.telegram.connections.length ? "No messages in the last 30 days. In groups, the bot must be an admin." : "No Telegram bot is connected yet. Add one in Clients.";

  return (
    <div className={`fx ib${post || chat ? " ib-open" : ""}`}>
      <aside className="ib-list">
        <header><div className="ib-title"><h1>Inbox</h1><Places here="/social-inbox" /></div>
          <div className="fx-seg ib-seg">{([["linkedin", "LinkedIn", posts], ["telegram", "Telegram", chats]] as const).map(([id, t, l]) => { const n = l.filter((x) => x.wait).length; return <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setOpen(""); }}>{t}{n > 0 && <em>{n}</em>}</button>; })}</div>
          <div className="ib-find"><input className="fx-in" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" /></div></header>
        <div className="ib-rows">
          {(error || troubles.length > 0) && <p className="ib-err">{error || troubles.map((t) => <span key={t} className="block">{t}</span>)}</p>}
          {loading && !data && <div role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="ib-wait"><i /><span><i /><i /></span></div>)}</div>}
          {data && !(tab === "linkedin" ? posts : chats).length && <p className="fx-g p-6 text-center">{none}</p>}
          {tab === "linkedin" ? split(posts).map(([t, l]) => <section key={t}><h2>{t}<span>{l.length}</span></h2>{l.map(({ pg, p, people, wait }) => <button key={p.urn} type="button" className={`ib-row${wait ? " new" : " old"}`} aria-current={open === p.urn ? "true" : undefined} onClick={() => setOpen(p.urn)}><Who name={pg.page} net="linkedin" /><span className="min-w-0 flex-1"><span className="a"><b>{pg.page}</b><time>{short(p.publishedAt, now)}</time></span><span className="b"><span>{p.caption || "Post with no text"}</span>{wait && <i />}</span><span className="c"><span>{people ? `${people} ${people === 1 ? "comment" : "comments"}` : "No comments"}</span></span></span></button>)}</section>)
            : split(chats).map(([t, l]) => <section key={t}><h2>{t}<span>{l.length}</span></h2>{l.map((c) => <button key={c.key} type="button" className={`ib-row${c.wait ? " new" : " old"}`} aria-current={open === c.key ? "true" : undefined} onClick={() => setOpen(c.key)}><Who name={c.name} net="telegram" /><span className="min-w-0 flex-1"><span className="a"><b>{c.name}</b><time>{short(c.last.sent_at, now)}</time></span><span className="b"><span>{c.wait ? "" : "You: "}{c.last.text}</span>{c.wait && <i />}</span></span></button>)}</section>)}
        </div>
      </aside>
      <section className="ib-chat" aria-label="Conversation">
        {post ? <LinkedIn key={post.p.urn} pg={post.pg} p={post.p} now={now} back={() => setOpen("")} reload={reload} /> : chat ? <Telegram key={chat.key} name={chat.name} group={chat.last.chat_type !== "private"} all={chat.all} now={now} back={() => setOpen("")} reload={reload} /> : <Nobody title={tab === "linkedin" ? "Choose a post" : "Choose a chat"} text={(tab === "linkedin" ? posts : chats).some((x) => x.wait) ? "Start with the ones under “Answer these”." : "Nobody is waiting for an answer."} />}
      </section>
    </div>
  );
}

const Head = ({ name, sub, net, back }: { name: string; sub: string; net: "linkedin" | "telegram"; back: () => void }) => <header className="ib-head"><button type="button" className="ib-ico ib-back" aria-label="Back to the list" onClick={back}><Ico n="back" /></button><Who name={name} size={42} net={net} /><div className="min-w-0 flex-1"><b className="block truncate">{name}</b><span className="fx-s fx-g">{sub}</span></div></header>;

function Write({ to, onSend, note, clear }: { to: string; onSend: (t: string) => Promise<unknown>; note?: string; clear?: () => void }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const send = async () => { if (busy || !text.trim()) return; setBusy(true); setErr(""); try { await onSend(text); setText(""); } catch (e) { setErr(e instanceof Error ? e.message : "Not sent. Try again."); } finally { setBusy(false); } };
  return <div className="ib-write">{err && <p className="ib-err" role="alert">{err}</p>}<div className="ib-box">{clear && <p className="to">Replying to {to}<button type="button" aria-label="Stop replying to this person" onClick={clear}><Ico n="x" size={14} /></button></p>}<textarea rows={2} maxLength={1250} value={text} aria-label={`Reply to ${to}`} placeholder={`Reply to ${to}`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer:fine)").matches) { e.preventDefault(); void send(); } }} /><div><span className="fx-sp" />{note && <span className="left">{note}</span>}<button type="button" className="fx-btn sm ib-send" disabled={busy || !text.trim()} onClick={() => void send()}>{busy ? "Sending" : "Send"}</button></div></div></div>;
}

function LinkedIn({ pg, p, now, back, reload }: { pg: LiPage; p: LiPost; now: number; back: () => void; reload: () => void }) {
  const [to, setTo] = useState<LiComment | null>(null);
  return <><Head name={pg.page} sub="LinkedIn post" net="linkedin" back={back} />
    <div className="ib-body top"><div className="ib-post"><span><b>{new Date(p.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</b><span className="fx-s fx-g full">{p.caption || "No text"}</span></span></div>
      {!p.comments.length && <p className="ib-day">No comments yet</p>}
      {p.comments.map((c) => <div key={c.urn} className={`ib-com${c.parent ? " in" : ""}${to?.urn === c.urn ? " on" : ""}`}><Who name={c.fromPage ? pg.page : c.actorName ?? "L"} size={34} /><div><b>{c.fromPage ? pg.page : c.actorName ?? "A LinkedIn member"}</b> <time>{short(iso(c.at), now)}</time><p>{c.text}</p>{!c.fromPage && <button type="button" onClick={() => setTo(c)}>Reply</button>}</div></div>)}</div>
    {to && <Write key={to.urn} to={to.actorName ?? "this comment"} note="Everyone sees this" clear={() => setTo(null)} onSend={async (text) => { await api("/api/social-inbox", { body: { action: "linkedin", connectionId: pg.connectionId, postUrn: p.urn, parent: to.parent ? null : to.urn, text } }); setTo(null); reload(); }} />}</>;
}

function Telegram({ name, group, all, now, back, reload }: { name: string; group: boolean; all: TgMessage[]; now: number; back: () => void; reload: () => void }) {
  const body = useRef<HTMLDivElement>(null), last = all[all.length - 1]?.id;
  useEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, [last]);
  const target = [...all].reverse().find((m) => m.direction === "in");
  return <><Head name={name} sub={group ? "Telegram group" : "Telegram message"} net="telegram" back={back} />
    <div ref={body} className="ib-body"><Lines now={now} items={all.slice(-60).map((m) => ({ id: String(m.id), text: m.text, mine: m.direction === "out", at: m.sent_at, foot: group && m.direction === "in" ? m.from_name : "" }))} /></div>
    {target && <Write to={group ? target.from_name : name} note={group ? "The whole group sees this" : undefined} onSend={async (text) => { await api("/api/social-inbox", { body: { action: "telegram", id: target.id, text } }); reload(); }} />}</>;
}
