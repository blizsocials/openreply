"use client";

/** TikTok comments and messages, LinkedIn comments on our Page posts, and Telegram messages, answered from one place. */
import { useEffect, useRef, useState } from "react";
import { api, useLoad } from "@/components/flows/ui";
import { Ico, Lines, Nobody, Places, short, Who } from "@/components/inbox/parts";
import { About, Lead, type Known } from "@/components/inbox/side";
import { HEATS, rank, firstName, LABELS, savedLead, type Msg, type State, type Thread as Shared } from "@/components/inbox/types";
import { Actions, Composer, NextUp, Tags, useWork } from "@/components/inbox/work";

type LiComment = { urn: string; actor: string; actorName: string | null; text: string; at: number; fromPage: boolean; parent: string | null };
type LiPost = { postId: string; urn: string; caption: string; publishedAt: string; comments: LiComment[] };
type LiPage = { connectionId: string; page: string; client: string | null; posts: LiPost[]; error: string | null; net?: "tiktok" };
type TtChat = { id: string; name: string; handle: string; last: string; at: string; unread: boolean };
type TtPage = { connectionId: string; page: string; client: string | null; posts: LiPost[]; chats: TtChat[]; postsError: string | null; chatsError: string | null };
type TtLine = { id: string; text: string; fromMe: boolean; at: string };
type TgMessage = { id: number; connection_id: string; chat_id: string; chat_title: string; chat_type: string; from_name: string; from_username: string; text: string; direction: string; sent_at: string };
type Data = { linkedin: LiPage[]; telegram: { connections: { id: string; name: string; client: string | null; error: string | null }[]; messages: TgMessage[] } };
type Filter = "all" | "priority" | "follow" | "mine" | `label:${string}`;
const SHOW: Record<string, string> = { all: "All", mine: "Mine", priority: "Priority", follow: "Follow up" };
const iso = (t: number) => (t ? new Date(t).toISOString() : null);

export default function SocialInbox() {
  const { data, error, loading, reload } = useLoad<Data>("/api/social-inbox");
  const tiktok = useLoad<TtPage[]>("/api/tiktok/inbox"), again2 = tiktok.reload;
  const [tab, setTab] = useState<"tiktok" | "linkedin" | "telegram">("tiktok");
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const work = useWork(setToast);
  const [now, setNow] = useState(() => Date.now());
  const again = useRef<() => void>(() => undefined);
  useEffect(() => { again.current = () => { reload(); again2(); void work.refresh(); }; });
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { const t = setInterval(() => { setNow(Date.now()); if (!document.hidden) again.current(); }, 60_000); return () => clearInterval(t); }, []);
  // A finished chat comes back when somebody writes again; a reminder brings it back on its day.
  const needs = (key: string, last: string | null, theirs: boolean) => work.back(key, now) || (theirs && !work.done(key, last) && !work.snoozed(key, now));
  const shows = (key: string) => { const s = work.states[key]; return filter === "all" || (filter === "priority" ? !!s?.priority : filter === "follow" ? !!s?.followUp : filter === "mine" ? !!work.me && s?.assigneeId === work.me : !!s?.labels?.includes(filter.slice(6))); };
  const has = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const listOf = (pages: LiPage[]) => pages.flatMap((pg) => pg.posts.map((p) => { const key = `${pg.net ? "tt" : "li"}:${pg.connectionId}:${p.urn}`, last = p.comments.length ? p.comments.reduce((a, b) => (b.at > a.at ? b : a)) : null; return { key, pg, p, people: p.comments.filter((c) => !c.fromPage).length, wait: needs(key, last ? iso(last.at) : null, !!last && !last.fromPage) }; })).filter((x) => shows(x.key) && has(`${x.pg.page} ${x.p.caption} ${x.p.comments.map((c) => c.text).join(" ")}`));
  const liPosts = listOf(data?.linkedin ?? []), ttPosts = listOf((tiktok.data ?? []).map((a) => ({ ...a, error: a.postsError, net: "tiktok" as const })));
  const posts = tab === "tiktok" ? ttPosts : liPosts;
  // TikTok tells us what is unread. Once somebody has dealt with a chat, it waits for the next message like the others.
  const ttChats = (tiktok.data ?? []).flatMap((a) => a.chats.map((c) => { const key = `tt:${a.connectionId}:${c.id}`; return { key, a, c, name: c.name, wait: needs(key, c.at, c.unread) }; })).filter((x) => shows(x.key) && has(`${x.name} ${x.c.last}`)).sort((a, b) => b.c.at.localeCompare(a.c.at));
  const msgs = data?.telegram.messages ?? [];
  const chats = [...new Set(msgs.map((m) => `${m.connection_id}:${m.chat_id}`))].map((key) => { const all = msgs.filter((m) => `${m.connection_id}:${m.chat_id}` === key).sort((a, b) => a.sent_at.localeCompare(b.sent_at)); const last = all[all.length - 1]; return { key: `tg:${key}`, all, last, name: last.chat_title || all.find((m) => m.direction === "in")?.from_name || "Private chat", wait: needs(`tg:${key}`, last.sent_at, last.direction === "in") }; }).filter((c) => shows(c.key) && has(`${c.name} ${c.last.text}`)).sort((a, b) => b.last.sent_at.localeCompare(a.last.sent_at));
  const post = posts.find((x) => x.key === open), tt = tab === "tiktok" ? ttChats.find((x) => x.key === open) : undefined, chat = chats.find((c) => c.key === open);
  const split = <T extends { wait: boolean; key: string }>(l: T[]) => { const star = (x: T) => rank(work.states[x.key]), later = (x: T) => !x.wait && work.snoozed(x.key, now); return ([["Answer these", l.filter((x) => x.wait).sort((a, b) => star(a) - star(b))], ["Coming back later", l.filter(later)], ["Earlier", l.filter((x) => !x.wait && !later(x))]] as const).filter((g) => g[1].length); };
  const line: { key: string; wait: boolean; name: string; preview: string }[] = tab !== "telegram" ? [...(tab === "tiktok" ? split(ttChats).flatMap((g) => g[1]).map((x) => ({ key: x.key, wait: x.wait, name: x.name, preview: x.c.last })) : []), ...split(posts).flatMap((g) => g[1]).map((x) => ({ key: x.key, wait: x.wait, name: x.pg.page, preview: x.p.caption || "Post with no text" }))] : split(chats).flatMap((g) => g[1]).map((c) => ({ key: c.key, wait: c.wait, name: c.name, preview: c.last.text }));
  const next = line.find((x) => x.wait && x.key !== open);
  const moveOn = (say: string) => { setToast(say); setOpen(next?.key ?? ""); };
  const finish = () => { if (!open) return; void work.save(open, { doneAt: new Date().toISOString(), remindAt: null }); moveOn("Done. It comes back if they write again."); };
  const remind = (iso: string, when: string) => { if (!open) return; void work.save(open, { remindAt: iso, doneAt: null }); moveOn(`It comes back ${when}.`); };
  const shared = (key: string) => ({ k: key, now, work, draft: drafts[key] ?? "", setDraft: (v: string | ((was: string) => string)) => setDrafts((d) => ({ ...d, [key]: typeof v === "function" ? v(d[key] ?? "") : v })), next: next ?? null, goNext: () => setOpen(next?.key ?? ""), say: setToast, onDone: finish, onRemind: remind, back: () => setOpen(""), reload: () => { reload(); again2(); } });
  const finder = useRef<HTMLInputElement>(null), keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => { keys.current = (e) => {
    if (e.key === "Escape") { (document.activeElement as HTMLElement | null)?.blur(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    const k = e.key.toLowerCase(), i = line.findIndex((x) => x.key === open);
    if (k === "j" && line[i + 1]) setOpen(line[i + 1].key); else if (k === "k" && i > 0) setOpen(line[i - 1].key); else if (k === "e") finish(); else if (k === "/") { e.preventDefault(); finder.current?.focus(); }
  }; });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);
  const troubles = tab === "tiktok" ? (tiktok.data ?? []).flatMap((a) => [a.postsError && `${a.page}, comments: ${a.postsError}`, a.chatsError && `${a.page}, messages: ${a.chatsError}`].filter((x): x is string => !!x)) : tab === "linkedin" ? (data?.linkedin ?? []).filter((p) => p.error).map((p) => `${p.page}: LinkedIn has not fully approved comments for our app yet.`) : (data?.telegram.connections ?? []).filter((c) => c.error).map((c) => `${c.name}: ${c.error}${/webhook/i.test(c.error ?? "") ? ". This bot sends its messages somewhere else, so they cannot show here until that is removed." : ""}`);
  const none = tab === "tiktok" && !tiktok.data ? "" : tab !== "tiktok" && !data ? "" : q || filter !== "all" ? "Nothing matches that" : tab === "tiktok" ? (tiktok.data!.length ? "No TikTok comments or messages in the last 30 days" : "No TikTok account is connected yet. Add one in Clients.") : !data ? "" : tab === "linkedin" ? (data.linkedin.length ? "No LinkedIn posts from Schedule in the last 30 days" : "No LinkedIn Page is connected yet. Add one in Clients.") : data.telegram.connections.length ? "No messages in the last 30 days. In groups, the bot must be an admin." : "No Telegram bot is connected yet. Add one in Clients.";

  return (
    <div className={`fx ib${post || tt || chat ? " ib-open" : ""}`}>
      <aside className="ib-list">
        <header><div className="ib-title"><h1>Inbox</h1><Places here="/social-inbox" /></div>
          <div className="fx-seg ib-seg">{([["tiktok", "TikTok", [...ttChats, ...ttPosts]], ["linkedin", "LinkedIn", liPosts], ["telegram", "Telegram", chats]] as const).map(([id, t, l]) => { const n = l.filter((x) => x.wait).length; return <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setOpen(""); }}>{t}{n > 0 && <em>{n}</em>}</button>; })}</div>
          <div className="ib-find"><input ref={finder} className="fx-in" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" /><span className={`fx-pick ib-show${filter === "all" ? "" : " on"}`}><span>{SHOW[filter] ?? filter.slice(6)}</span><select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}><option value="all">All</option><option value="mine">Given to me</option><option value="priority">Priority</option><option value="follow">Follow up</option><optgroup label="Leads">{HEATS.map(([h]) => <option key={h} value={`label:${h}`}>{h}</option>)}</optgroup>{LABELS.map((l) => <option key={l} value={`label:${l}`}>{l}</option>)}</select></span></div></header>
        <div className="ib-rows">
          {((tab === "tiktok" ? tiktok.error : error) || troubles.length > 0) && <p className="ib-err">{(tab === "tiktok" ? tiktok.error : error) || troubles.map((t) => <span key={t} className="block">{t}</span>)}</p>}
          {(tab === "tiktok" ? tiktok.loading && !tiktok.data : loading && !data) && <div role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="ib-wait"><i /><span><i /><i /></span></div>)}</div>}
          {none && !(tab === "tiktok" ? [...ttChats, ...posts] : tab === "linkedin" ? posts : chats).length && <p className="fx-g p-6 text-center">{none}</p>}
          {tab === "tiktok" && split(ttChats).map(([t, l]) => <section key={`m${t}`}><h2>{t === "Earlier" ? "Messages" : t}<span>{l.length}</span></h2>{l.map((x) => <button key={x.key} type="button" className={`ib-row${x.wait ? " new" : " old"}`} aria-current={open === x.key ? "true" : undefined} onClick={() => setOpen(x.key)}><Who name={x.name} net="tiktok" /><span className="min-w-0 flex-1"><span className="a"><b>{x.name}</b><time>{short(x.c.at, now)}</time></span><span className="b"><span>{drafts[x.key]?.trim() ? <><em>Draft</em> {drafts[x.key]}</> : x.c.last || "Open to read"}</span>{x.wait && <i />}</span><Tags st={work.states[x.key]} left={null} snoozed={work.snoozed(x.key, now)} team={work.team} /></span></button>)}</section>)}
          {tab !== "telegram" ? split(posts).map(([t, l]) => <section key={t}><h2>{tab === "tiktok" && t === "Earlier" ? "Comments" : t}<span>{l.length}</span></h2>{l.map(({ key, pg, p, people, wait }) => <button key={key} type="button" className={`ib-row${wait ? " new" : " old"}`} aria-current={open === key ? "true" : undefined} onClick={() => setOpen(key)}><Who name={pg.page} net={pg.net ?? "linkedin"} /><span className="min-w-0 flex-1"><span className="a"><b>{pg.page}</b><time>{short(p.publishedAt, now)}</time></span><span className="b"><span>{p.caption || "Post with no text"}</span>{wait && <i />}</span><span className="c"><span>{people ? `${people} ${people === 1 ? "comment" : "comments"}` : "No comments"}</span></span><Tags st={work.states[key]} left={null} snoozed={work.snoozed(key, now)} team={work.team} /></span></button>)}</section>)
            : split(chats).map(([t, l]) => <section key={t}><h2>{t}<span>{l.length}</span></h2>{l.map((c) => <button key={c.key} type="button" className={`ib-row${c.wait ? " new" : " old"}`} aria-current={open === c.key ? "true" : undefined} onClick={() => setOpen(c.key)}><Who name={c.name} net="telegram" /><span className="min-w-0 flex-1"><span className="a"><b>{c.name}</b><time>{short(c.last.sent_at, now)}</time></span><span className="b"><span>{drafts[c.key]?.trim() ? <><em>Draft</em> {drafts[c.key]}</> : <>{c.last.direction === "in" ? "" : "You: "}{c.last.text}</>}</span>{c.wait && <i />}</span><Tags st={work.states[c.key]} left={null} snoozed={work.snoozed(c.key, now)} team={work.team} /></span></button>)}</section>)}
        </div>
      </aside>
      <section className="ib-chat" aria-label="Conversation">
        {post ? <LinkedIn key={post.key} pg={post.pg} p={post.p} {...shared(post.key)} /> : tt ? <TikTokChat key={tt.key} a={tt.a} c={tt.c} {...shared(tt.key)} /> : chat ? <Telegram key={chat.key} name={chat.name} group={chat.last.chat_type !== "private"} all={chat.all} bot={data?.telegram.connections.find((c) => c.id === chat.last.connection_id)} {...shared(chat.key)} /> : <Nobody title={tab === "linkedin" ? "Choose a post" : tab === "tiktok" ? "Choose a chat or a post" : "Choose a chat"} text={(tab === "tiktok" ? [...ttChats, ...posts] : tab === "linkedin" ? posts : chats).some((x) => x.wait) ? "Start with the ones under “Answer these”." : "Nobody is waiting for an answer."} />}
        {toast && <p className="ib-toast" role="status">{toast}</p>}
      </section>
    </div>
  );
}

type Common = {
  k: string; now: number; work: ReturnType<typeof useWork>; draft: string; setDraft: (v: string | ((was: string) => string)) => void;
  next: { key: string; name: string; preview: string } | null; goNext: () => void; say: (t: string) => void; onDone: () => void; onRemind: (iso: string, when: string) => void; back: () => void; reload: () => void;
};

/** Who this is, saving them as a lead, labels and the team note, beside the chat. */
function Side({ panel, setPanel, t, messages, client, work, now, say }: { panel: "about" | "lead"; setPanel: (p: "" | "about" | "lead") => void; t: Shared; messages: Msg[]; client: string; work: Common["work"]; now: number; say: (t: string) => void }) {
  const [known, setKnown] = useState<Known | null>(null);
  useEffect(() => { let on = true; fetch(`/api/inbox/lead?${new URLSearchParams({ key: t.key, client: "", platform: t.platform, kind: t.kind })}`).then((r) => r.json()).then((p) => { if (on && p.success) setKnown(p.data); }).catch(() => undefined); return () => { on = false; }; }, [t.key, t.platform, t.kind]);
  const lead = !!known?.contact?.tags.includes("lead");
  return <><div className="ib-shade" onClick={() => setPanel("")} /><aside className="ib-info" aria-label={panel === "lead" ? "Save as a lead" : `About ${t.name}`} onKeyDown={(e) => e.key === "Escape" && setPanel("")}>
    <button type="button" className="ib-ico x" aria-label="Close" onClick={() => setPanel("")}><Ico n="x" /></button>
    {panel === "lead" ? <Lead key={known ? "k" : ""} t={t} st={work.states[t.key]} messages={messages} known={known} close={() => setPanel(lead ? "about" : "")} onSaved={(c, labels, board) => { setKnown((x) => ({ contact: c, activity: x?.activity ?? [] })); work.local(t.key, { labels, leadId: c.id }); setPanel("about"); say(savedLead(board)); }} />
      : <About t={t} st={work.states[t.key]} known={known} client={client} now={now} team={work.team} me={work.me} onLead={() => setPanel("lead")} save={(p) => void work.save(t.key, p)} />}
  </aside></>;
}

const Head = ({ name, sub, net, back, onName, children }: { name: string; sub: string; net: "tiktok" | "linkedin" | "telegram"; back: () => void; onName?: () => void; children: React.ReactNode }) => {
  const who = <><Who name={name} size={42} net={net} /><span className="min-w-0"><b className="block truncate">{name}</b><span className="fx-s fx-g block truncate">{sub}</span></span></>;
  return <header className="ib-head"><button type="button" className="ib-ico ib-back" aria-label="Back to the list" onClick={back}><Ico n="back" /></button>{onName ? <button type="button" className="ib-name" aria-label={`About ${name}`} onClick={onName}>{who}</button> : <div className="ib-name still">{who}</div>}{children}</header>;
};
const failed = (e: unknown) => (e instanceof Error ? e.message : "Not sent. Try again.");

function LinkedIn({ pg, p, k, now, work, draft, setDraft, next, goNext, say, onDone, onRemind, back, reload }: Common & { pg: LiPage; p: LiPost }) {
  const [to, setTo] = useState<LiComment | null>(null), [sent, setSent] = useState(false), [lead, setLead] = useState<LiComment | null>(null), [panel, setPanel] = useState<"" | "about" | "lead">("");
  const st: State | undefined = work.states[k], net = pg.net ?? "linkedin", tk = net === "tiktok", at = tk ? "tt" : "li", where = tk ? "TikTok" : "LinkedIn", who = (c: LiComment) => c.actorName ?? (tk ? "TikTok user" : "A LinkedIn member");
  const person = (c: LiComment): Shared => ({ key: `${at}:${pg.connectionId}:${c.urn}`, account: pg.client ?? "", platform: at, kind: "comment", id: c.urn, name: who(c), contactId: "", time: iso(c.at), preview: c.text, fromMe: false });
  return <><Head name={pg.page} sub={`${where} post`} net={net} back={back}>
      <Actions st={st} team={work.team} me={work.me} now={now} stops="" save={(x) => void work.save(k, x)} onDone={onDone} onRemind={onRemind} /></Head>
    <div className="ib-body top"><div className="ib-post"><span><b>{new Date(p.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</b><span className="fx-s fx-g full">{p.caption || "No text"}</span></span></div>
      {!p.comments.length && <p className="ib-day">No comments yet</p>}
      {p.comments.map((c) => <div key={c.urn} className={`ib-com${c.parent ? " in" : ""}${to?.urn === c.urn ? " on" : ""}`}><Who name={c.fromPage ? pg.page : who(c)} size={34} /><div><b>{c.fromPage ? pg.page : who(c)}</b> <time>{short(iso(c.at), now)}</time><p>{c.text}</p>{!c.fromPage && <span className="ib-two"><button type="button" onClick={() => { setTo(c); setDraft(""); }}>Reply</button><button type="button" onClick={() => { setLead(c); setPanel(work.states[`${at}:${pg.connectionId}:${c.urn}`]?.leadId ? "about" : "lead"); }}>{work.states[`${at}:${pg.connectionId}:${c.urn}`]?.leadId ? "Lead" : "Save lead"}</button></span>}</div></div>)}</div>
    {sent && next && !to && <NextUp name={next.name} preview={next.preview} onClick={goNext} />}
    {to && <><p className="ib-to">Replying to {who(to)}<button type="button" aria-label="Stop replying to this person" onClick={() => setTo(null)}><Ico n="x" size={14} /></button></p>
      <Composer key={to.urn} draft={draft} setDraft={setDraft} where={where} to={who(to)} person={firstName(person(to))} isPublic left={null} client={pg.client ?? ""} clientName={pg.page} saved={work.saved} setSaved={work.setSaved} ai={{ account: pg.client, channel: where, kind: "comment", last: to.text, history: [] }}
        onSend={async (text) => { try { await (tk ? api("/api/tiktok/inbox", { body: { connectionId: pg.connectionId, comment: to.parent ?? to.urn, text } }) : api("/api/social-inbox", { body: { action: "linkedin", connectionId: pg.connectionId, postUrn: p.urn, parent: to.parent ? null : to.urn, text } })); } catch (e) { return failed(e); } setDraft(""); setTo(null); setSent(true); reload(); }} /></>}
    {panel && lead && <Side panel={panel} setPanel={setPanel} t={person(lead)} messages={[]} client={pg.page} work={work} now={now} say={say} />}</>;
}

function Telegram({ name, group, all, bot, k, now, work, draft, setDraft, next, goNext, say, onDone, onRemind, back, reload }: Common & { name: string; group: boolean; all: TgMessage[]; bot?: { name: string; client: string | null } }) {
  const body = useRef<HTMLDivElement>(null), last = all[all.length - 1];
  const [panel, setPanel] = useState<"" | "about" | "lead">(""), [sent, setSent] = useState(false);
  useEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, [last?.id]);
  const target = [...all].reverse().find((m) => m.direction === "in"), st = work.states[k];
  const t: Shared = { key: k, account: bot?.client ?? "", platform: "tg", kind: "dm", id: last.chat_id, name: group && target ? target.from_name || name : name, contactId: "", time: last.sent_at, preview: last.text, fromMe: last.direction === "out" };
  const messages: Msg[] = all.slice(-60).map((m) => ({ id: String(m.id), text: m.text, fromMe: m.direction === "out", createdTime: m.sent_at }));
  return <><Head name={name} sub={group ? "Telegram group" : target?.from_username ? `@${target.from_username.replace(/^@/, "")}` : "Telegram message"} net="telegram" back={back} onName={() => setPanel("about")}>
      <Actions st={st} team={work.team} me={work.me} isLead={!!st?.leadId} now={now} stops="" save={(x) => void work.save(k, x)} onLead={() => setPanel(st?.leadId ? "about" : "lead")} onDone={onDone} onRemind={onRemind} /></Head>
    <div ref={body} className="ib-body"><Lines now={now} items={all.slice(-60).map((m) => ({ id: String(m.id), text: m.text, mine: m.direction === "out", at: m.sent_at, foot: group && m.direction === "in" ? m.from_name : "" }))} /></div>
    {sent && next && !draft.trim() && <NextUp name={next.name} preview={next.preview} onClick={goNext} />}
    {target && <Composer draft={draft} setDraft={setDraft} where="Telegram" to={group ? target.from_name : name} person={firstName(t)} isPublic={group} left={null} client={bot?.client ?? ""} clientName={bot?.name ?? ""} saved={work.saved} setSaved={work.setSaved} ai={{ account: bot?.client ?? null, channel: "Telegram", kind: "dm", last: target.text, history: messages.map((m) => ({ fromMe: m.fromMe, text: m.text })) }}
      onSend={async (text) => { try { await api("/api/social-inbox", { body: { action: "telegram", id: target.id, text } }); } catch (e) { return failed(e); } setDraft((d) => (d.trim() === text ? "" : d)); setSent(true); if (st?.remindAt) void work.save(k, { remindAt: null }); reload(); }} />}
    {panel && <Side panel={panel} setPanel={setPanel} t={t} messages={messages} client={bot?.name ?? "the bot"} work={work} now={now} say={say} />}</>;
}

function TikTokChat({ a, c, k, now, work, draft, setDraft, next, goNext, say, onDone, onRemind, back, reload }: Common & { a: TtPage; c: TtChat }) {
  const lines = useLoad<TtLine[]>(`/api/tiktok/inbox?${new URLSearchParams({ c: a.connectionId, chat: c.id })}`), all = lines.data ?? [], last = all[all.length - 1];
  const body = useRef<HTMLDivElement>(null), fresh = useRef(lines.reload);
  const [panel, setPanel] = useState<"" | "about" | "lead">(""), [sent, setSent] = useState(false);
  useEffect(() => { fresh.current = lines.reload; });
  useEffect(() => { fresh.current(); }, [c.at]);
  useEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, [last?.id]);
  const st = work.states[k], target = [...all].reverse().find((m) => !m.fromMe);
  const t: Shared = { key: k, account: a.client ?? "", platform: "tt", kind: "dm", id: c.id, name: c.name, contactId: "", time: c.at, preview: c.last, fromMe: !!last?.fromMe };
  const messages: Msg[] = all.map((m) => ({ id: m.id, text: m.text, fromMe: m.fromMe, createdTime: m.at }));
  return <><Head name={c.name} sub={c.handle ? `@${c.handle.replace(/^@/, "")}` : "TikTok message"} net="tiktok" back={back} onName={() => setPanel("about")}>
      <Actions st={st} team={work.team} me={work.me} isLead={!!st?.leadId} now={now} stops="" save={(x) => void work.save(k, x)} onLead={() => setPanel(st?.leadId ? "about" : "lead")} onDone={onDone} onRemind={onRemind} /></Head>
    <div ref={body} className="ib-body">{lines.error && <p className="ib-err">{lines.error}</p>}{lines.loading && <p className="ib-day" role="status">Opening the chat</p>}<Lines now={now} items={all.map((m) => ({ id: m.id, text: m.text, mine: m.fromMe, at: m.at, foot: "" }))} /></div>
    {sent && next && !draft.trim() && <NextUp name={next.name} preview={next.preview} onClick={goNext} />}
    {target && <Composer draft={draft} setDraft={setDraft} where="TikTok" to={c.name} person={firstName(t)} left={null} client={a.client ?? ""} clientName={a.page} saved={work.saved} setSaved={work.setSaved} ai={{ account: a.client, channel: "TikTok", kind: "dm", last: target.text, history: messages.map((m) => ({ fromMe: m.fromMe, text: m.text })) }}
      onSend={async (text) => { try { await api("/api/tiktok/inbox", { body: { connectionId: a.connectionId, chat: c.id, text } }); } catch (e) { return failed(e); } setDraft((d) => (d.trim() === text ? "" : d)); setSent(true); if (st?.remindAt) void work.save(k, { remindAt: null }); lines.reload(); reload(); }} />}
    {panel && <Side panel={panel} setPanel={setPanel} t={t} messages={messages} client={a.page} work={work} now={now} say={say} />}</>;
}
