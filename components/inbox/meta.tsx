"use client";

/**
 * Instagram and Facebook inbox for every client at once.
 *
 * Messages and comments are kept per client, so a slow answer for one client
 * can never land under another. The team's work on a chat (given to, labels,
 * note, done, remind, lead) is saved in InboxThreadState and shared.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AccountOption } from "@/components/account-select";
import { Ico, Lines, Nobody, Places, short, Who } from "@/components/inbox/parts";
import { SavedReplies } from "@/components/inbox/saved";
import { About, Lead, type Known } from "@/components/inbox/side";
import { bare, firstName, LABELS, reminders, type Msg, type Saved, type Source, type State, type Thread } from "@/components/inbox/types";
import { onClientChange, readClient, writeClient } from "@/lib/client-selection";

const WINDOW_MS = 24 * 3_600_000, WAIT_MS = 2 * 3_600_000;
const EMOJIS = ["🙏", "❤️", "😊", "😂", "🔥", "👏", "🎉", "✨", "👍", "🤗", "💛", "📩"];
const SOURCES: Record<Source, string> = { ig: "Instagram messages", fb: "Messenger", igc: "Instagram comments", fbc: "Facebook comments" };
type Box = Partial<Record<Source, Thread[]>>;
type Errs = Partial<Record<Source, string>>;
type Mate = { id: string; name: string };
type Filter = "all" | "waiting" | "priority" | "follow" | "mine" | "ig" | "fb" | `label:${string}`;

function friendly(raw: string): string {
  if (/validating access token|session has been invalidated/i.test(raw)) return "Signed out. Open Clients and press Sign in again.";
  if (/administrator, editor, or moderator|Two Factor/i.test(raw)) return "Meta is blocking this client. Your Facebook profile needs full control of their Page, with two-factor turned on. Then open Clients and sign in again.";
  if (/disabled access to Instagram/i.test(raw)) return "Message access is switched off in their Instagram app. Settings, Messages and story replies, Message controls, Connected tools, then allow access to messages.";
  if (/pages_messaging|pages_read_user_content|pages_manage_engagement|permission|\(#10\)|\(#200\)/i.test(raw)) return "Facebook needs one more permission. Open Clients, sign in again and tick everything.";
  if (/timeout|aborted|Failed to load/i.test(raw)) return "Very slow to answer. We keep trying by ourselves.";
  return raw;
}
function readLocal<T>(key: string, fallback: T): T { try { const v = window.localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } }
function writeLocal(key: string, v: unknown) { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* not remembered */ } }
/** At most four client requests at a time. The database is small, and eight clients at once would crowd out everyone else. */
const line = { busy: 0, waiting: [] as (() => void)[] };
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (line.busy >= 4) await new Promise<void>((go) => line.waiting.push(go)); else line.busy++;
  try { return await job(); } finally { const nextUp = line.waiting.shift(); if (nextUp) nextUp(); else line.busy--; }
}
/** Slow clients get under a minute, without holding up the others. */
const getJson = async (url: string) => (await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(55_000) })).json();
const post = (url: string, body: object): Promise<{ success?: boolean; error?: string }> => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ error: "Not sent. Check the internet and try again." }));

type Conv = { id: string; contact: { id: string; username?: string | null; name?: string | null }; updatedTime: string | null; lastMessage: { text: string; fromMe: boolean } | null; detailsUnavailable?: boolean };
type Comment = { id: string; text: string; username: string | null; timestamp: string; replied: boolean; media: Thread["media"] };
const PICTURE = "Sent a picture or post";
const dm = (src: "ig" | "fb", account: string, c: Conv): Thread => ({
  key: `${src}:${c.id}`, account, platform: src, kind: "dm", id: c.id, contactId: c.contact.id, time: c.updatedTime, fromMe: !!c.lastMessage?.fromMe, blind: !c.lastMessage,
  name: c.detailsUnavailable ? "Name hidden" : src === "ig" ? `@${c.contact.username ?? "unknown"}` : c.contact.name ?? "Facebook user", preview: c.lastMessage ? c.lastMessage.text || PICTURE : "Open to read",
});
const comment = (src: "igc" | "fbc", account: string, c: Comment): Thread => ({
  key: `${src}:${c.id}`, account, platform: src === "igc" ? "ig" : "fb", kind: "comment", id: c.id, contactId: "", time: c.timestamp, preview: c.text, fromMe: false, replied: c.replied, media: c.media,
  name: src === "igc" ? `@${c.username ?? "unknown"}` : c.username ?? "Facebook user",
});

export default function MetaInbox() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [scope, setScope] = useState("");
  const [mine, setMine] = useState<string[]>([]);
  const [mineOpen, setMineOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [errs, setErrs] = useState<Record<string, Errs>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const [side, setSide] = useState<"dm" | "comment">("dm");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [activeKey, setActiveKey] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadErr, setThreadErr] = useState("");
  const [known, setKnown] = useState<Known | null>(null);
  // One unfinished reply per chat, so opening another never loses it.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const [panel, setPanel] = useState<"" | "about" | "lead">("");
  const [pop, setPop] = useState<"" | "emoji" | "saved" | "remind">("");
  const [ideas, setIdeas] = useState<{ key: string; v: string[] | "loading" } | null>(null);
  const [polishing, setPolishing] = useState(false);
  const [toast, setToast] = useState("");

  const [seen, setSeen] = useState<Record<string, string>>({});
  const [states, setStates] = useState<Record<string, State>>({});
  const [team, setTeam] = useState<Mate[]>([]);
  const [me, setMe] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);

  const scroller = useRef<HTMLDivElement>(null), writer = useRef<HTMLTextAreaElement>(null), finder = useRef<HTMLInputElement>(null);
  /** The chat on screen right now. A slow answer for any other chat is thrown away. */
  const onScreen = useRef("");

  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(""), 4500); return () => window.clearTimeout(t); }, [toast]);

  const loadStates = useCallback(() => getJson("/api/inbox/state").then((p) => { if (!p.success) return; setMe(p.data.me); setTeam(p.data.team); setStates(Object.fromEntries((p.data.states as State[]).map((s) => [s.key, s]))); }).catch(() => undefined), []);
  useEffect(() => {
    queueMicrotask(() => { setMine(readLocal<string[]>("bliz.myClients", [])); setSeen(readLocal("inbox:seen", {})); });
    getJson("/api/instagram/accounts").then((p) => {
      const list: AccountOption[] = p?.data?.instagramAccounts ?? [], was = readClient();
      setAccounts(list);
      setScope((s) => s || (was && list.some((a) => a.id === was) ? was : list.length > 1 ? "all" : list[0]?.id ?? ""));
    }).catch(() => undefined);
    void loadStates();
    getJson("/api/inbox/replies").then((p) => p.success && setSaved(p.data)).catch(() => undefined);
    return onClientChange((id) => setScope(id || "all"));
  }, [loadStates]);

  const inScope = useMemo(() => (scope === "all" ? accounts.filter((a) => !mine.length || mine.includes(a.id)) : accounts.filter((a) => a.id === scope)).map((a) => a.id), [scope, accounts, mine]);
  const scopeKey = inScope.join(",");
  const running = useRef(new Set<string>());

  const loadOne = useCallback(async (account: string) => {
    // A client that is still answering is not asked again on top.
    if (running.current.has(account)) return;
    running.current.add(account);
    setBusy((b) => ({ ...b, [account]: true }));
    const q = `instagramAccountId=${account}`;
    const put = async (src: Source, url: string, read: (data: { conversations?: Conv[]; comments?: Comment[] }) => Thread[]) => {
      const ask = () => inTurn(() => getJson(url)).catch(() => ({ success: false, error: "timeout" }));
      let p = await ask();
      // A crowded moment can be refused. Wait a little and ask once more before worrying anyone.
      if (!p.success && /unauthorized|too many|connection/i.test(p.error ?? "")) { await new Promise((r) => setTimeout(r, 3000)); p = await ask(); }
      if (p.success) setBoxes((b) => ({ ...b, [account]: { ...b[account], [src]: read(p.data ?? {}) } }));
      setErrs((e) => { const mineErrs = { ...e[account] }; if (p.success) delete mineErrs[src]; else mineErrs[src] = p.error ?? "Failed to load"; return { ...e, [account]: mineErrs }; });
    };
    await Promise.all([
      put("fb", `/api/facebook/inbox?kind=messenger&${q}`, (d) => (d.conversations ?? []).map((c) => dm("fb", account, c))),
      put("igc", `/api/instagram/comments?${q}`, (d) => (d.comments ?? []).map((c) => comment("igc", account, c))),
      put("fbc", `/api/facebook/inbox?kind=comments&${q}`, (d) => (d.comments ?? []).map((c) => comment("fbc", account, c))),
      put("ig", `/api/instagram/conversations?${q}`, (d) => (d.conversations ?? []).map((c) => dm("ig", account, c))),
    ]);
    running.current.delete(account);
    setBusy((b) => ({ ...b, [account]: false }));
  }, []);
  const load = useCallback(() => { scopeKey.split(",").filter(Boolean).forEach((id) => void loadOne(id)); void loadStates(); }, [scopeKey, loadOne, loadStates]);
  useEffect(() => {
    queueMicrotask(load);
    // One client refreshes every 30 seconds. All of them together, every two minutes.
    const t = window.setInterval(() => { if (!document.hidden) load(); }, scopeKey.includes(",") ? 120_000 : 30_000);
    return () => window.clearInterval(t);
  }, [load, scopeKey]);

  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.username ?? "";
  const everything = inScope.flatMap((id) => { const b = boxes[id] ?? {}; return [...(b.ig ?? []), ...(b.fb ?? []), ...(b.igc ?? []), ...(b.fbc ?? [])]; });
  const active = everything.find((t) => t.key === activeKey) ?? null;
  const st = active ? states[active.key] : undefined;

  const closed = (t: Thread) => t.kind === "dm" && !t.fromMe && !!t.time && now - Date.parse(t.time) > WINDOW_MS;
  const snoozed = (t: Thread) => { const r = states[t.key]?.remindAt; return !!r && Date.parse(r) > now; };
  const back = (t: Thread) => { const r = states[t.key]?.remindAt; return !!r && Date.parse(r) <= now; };
  const done = (t: Thread) => { const d = states[t.key]?.doneAt; return !!d && (!t.time || d >= t.time); };
  /** Theirs is the last word, we may still answer, and nobody has put it aside. */
  const toAnswer = (t: Thread) => !snoozed(t) && !done(t) && (t.kind === "comment" ? !t.replied : !t.fromMe && !t.blind && !!t.time && !closed(t));
  const fresh = (t: Thread) => toAnswer(t) && (t.kind === "comment" || !seen[t.key] || (t.time ?? "") > seen[t.key]);
  const hoursOn = (t: Thread) => (t.time ? (WINDOW_MS - (now - Date.parse(t.time))) / 3_600_000 : 0);
  const waited = (t: Thread) => toAnswer(t) && !!t.time && now - Date.parse(t.time) > WAIT_MS;

  const q = query.trim().toLowerCase().replace(/^@/, "");
  const shown = everything.filter((t) => t.kind === side).sort((a, b) => (b.time ?? "").localeCompare(a.time ?? "")).filter((t) => {
    if (q && ![t.name, t.preview, nameOf(t.account), states[t.key]?.note ?? ""].some((x) => x.toLowerCase().includes(q))) return false;
    const s = states[t.key];
    return filter === "all" || (filter === "priority" ? !!s?.priority : filter === "follow" ? !!s?.followUp : filter === "mine" ? !!me && s?.assigneeId === me : filter === "waiting" ? waited(t) : filter === "ig" || filter === "fb" ? t.platform === filter : !!s?.labels?.includes(filter.slice(6)));
  });
  // Soonest to run out comes first, so nobody is lost to the 24-hour rule.
  const due = shown.filter((t) => !back(t) && toAnswer(t)).sort((a, b) => Number(!!states[b.key]?.priority) - Number(!!states[a.key]?.priority) || (side === "dm" ? (a.time ?? "").localeCompare(b.time ?? "") : (b.time ?? "").localeCompare(a.time ?? "")));
  const groups = ([["Back for you", shown.filter(back)], ["Answer these", due], ["Coming back later", shown.filter(snoozed)], [side === "dm" ? "Earlier" : "Answered", shown.filter((t) => !back(t) && !snoozed(t) && !toAnswer(t))]] as const).filter((g) => g[1].length);
  const order = groups.flatMap((g) => g[1]);
  const open24 = (k: "dm" | "comment") => everything.filter((t) => t.kind === k && (back(t) || toAnswer(t))).length;
  const next = order.find((t) => t.key !== activeKey && (back(t) || toAnswer(t)));
  const waitingNow = open24("dm") + open24("comment");
  useEffect(() => { const was = document.title; document.title = waitingNow ? `(${waitingNow}) Inbox` : "Inbox"; return () => { document.title = was; }; }, [waitingNow]);

  const loadThread = useCallback(async (t: Thread, quiet: boolean) => {
    if (t.kind !== "dm") return;
    if (!quiet) { setThreadBusy(true); setThreadErr(""); }
    const p = await getJson(t.platform === "ig" ? `/api/instagram/conversations/${t.id}?instagramAccountId=${t.account}` : `/api/facebook/inbox?kind=thread&id=${encodeURIComponent(t.id)}&instagramAccountId=${t.account}`).catch(() => null);
    if (onScreen.current !== t.key) return;
    if (p?.success) { setThreadErr(""); setMessages(Array.isArray(p.data?.messages) ? p.data.messages : []); } else if (!quiet) setThreadErr(friendly(p?.error ?? "Failed to load"));
    if (!quiet) setThreadBusy(false);
  }, []);
  const openDm = active?.kind === "dm" ? active : null;
  useEffect(() => {
    if (!openDm) return;
    const t = window.setInterval(() => { if (!document.hidden) void loadThread(openDm, true); }, 15_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDm?.key, loadThread]);
  const lastId = messages[messages.length - 1]?.id ?? "";
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [lastId, activeKey]);

  function open(t: Thread) {
    onScreen.current = t.key;
    setActiveKey(t.key); setSide(t.kind); setMessages([]); setThreadErr(""); setThreadBusy(false); setSendErr(""); setPanel(""); setPop(""); setKnown(null);
    setSeen((s) => { const n = { ...s, [t.key]: new Date().toISOString() }; writeLocal("inbox:seen", Object.fromEntries(Object.entries(n).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 800))); return n; });
    void loadThread(t, false);
    const p = new URLSearchParams({ key: t.key, client: t.account, platform: t.platform, kind: t.kind, contactId: t.contactId, username: bare(t.name) });
    void getJson(`/api/inbox/lead?${p}`).then((r) => { if (r.success && onScreen.current === t.key) setKnown(r.data); }).catch(() => undefined);
    if (window.matchMedia("(pointer:fine)").matches) requestAnimationFrame(() => writer.current?.focus());
  }
  const shut = () => { onScreen.current = ""; setActiveKey(""); setPanel(""); setPop(""); };

  async function save(key: string, patch: Partial<State>) {
    const was = states[key];
    setStates((s) => ({ ...s, [key]: { ...(s[key] ?? { key, assigneeId: null, priority: false, followUp: false, note: null, labels: [] }), ...patch } }));
    const ok = await fetch("/api/inbox/state", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, ...patch }) }).then((r) => r.ok).catch(() => false);
    if (!ok) { setStates((s) => { const n = { ...s }; if (was) n[key] = was; else delete n[key]; return n; }); setToast("That did not save. Check the internet and try again."); }
  }
  const setDraft = (key: string, v: string) => setDrafts((d) => ({ ...d, [key]: v }));
  const patchThread = (t: Thread, change: Partial<Thread>) => setBoxes((b) => { const src = t.key.split(":")[0] as Source; return { ...b, [t.account]: { ...b[t.account], [src]: (b[t.account]?.[src] ?? []).map((x) => (x.key === t.key ? { ...x, ...change } : x)) } }; });

  const draft = (activeKey && drafts[activeKey]) || "";
  async function send() {
    const t = active, text = draft.trim();
    if (!t || !text || sending) return;
    setSending(true); setSendErr("");
    const base = { instagramAccountId: t.account, text };
    const r = t.platform === "ig"
      ? t.kind === "dm" ? await post("/api/instagram/conversations", { ...base, recipientId: t.contactId }) : await post("/api/instagram/comments", { ...base, commentId: t.id, mediaId: t.media?.id })
      : await post("/api/facebook/inbox", t.kind === "dm" ? { ...base, kind: "message", recipientId: t.contactId } : { ...base, kind: "comment", commentId: t.id });
    setSending(false);
    if (!r.success) { if (onScreen.current === t.key) setSendErr(friendly(r.error ?? "Not sent. Try again.")); else setToast(`Your reply to ${bare(t.name)} was not sent. It is still saved as a draft.`); return; }
    setDraft(t.key, "");
    if (t.kind === "dm") {
      const at = new Date().toISOString();
      patchThread(t, { fromMe: true, preview: text, time: at });
      if (onScreen.current === t.key) { setMessages((m) => [...m, { id: `local-${at}`, text, fromMe: true, createdTime: at }]); window.setTimeout(() => void loadThread(t, true), 2500); }
    } else patchThread(t, { replied: true });
    if (states[t.key]?.remindAt) void save(t.key, { remindAt: null });
  }
  /** Put this chat aside and open the next person waiting. */
  const moveOn = (say: string) => { setToast(say); setPop(""); if (next) open(next); else shut(); };
  const finish = () => { if (!active) return; void save(active.key, { doneAt: new Date().toISOString(), remindAt: null }); moveOn("Done. It comes back if they write again."); };
  const remind = (iso: string, when: string) => { if (!active) return; void save(active.key, { remindAt: iso, doneAt: null }); moveOn(`It comes back ${when}.`); };

  const person = active ? firstName(active, known?.contact) : "";
  const putIn = (text: string) => { if (!active) return; setDraft(active.key, draft.startsWith("/") || !draft.trim() ? text : `${draft.trimEnd()} ${text}`); setPop(""); requestAnimationFrame(() => writer.current?.focus()); };
  const ai = (body: object) => fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ error: "" }));
  async function suggest() {
    const t = active; if (!t) return;
    setPop(""); setSendErr(""); setIdeas({ key: t.key, v: "loading" });
    const last = [...messages].reverse().find((m) => !m.fromMe && m.text)?.text ?? t.preview;
    const p = await ai({ tool: "reply", instagramAccountId: t.account, message: last, kind: t.kind, channel: t.platform === "ig" ? "Instagram" : "Facebook", history: messages.slice(-10).map((m) => ({ fromMe: m.fromMe, text: m.text })) });
    const list = p.success ? ((p.data.replies ?? []) as string[]).filter(Boolean).slice(0, 3) : [];
    setIdeas(list.length ? { key: t.key, v: list } : null);
    if (!list.length && onScreen.current === t.key) setSendErr(p.error || "No idea right now. Try again in a minute.");
  }
  async function polish() {
    const t = active, text = draft; if (!t || !text.trim()) return;
    setPolishing(true); setSendErr("");
    const p = await ai({ tool: "polish", text });
    setPolishing(false);
    const better = typeof p.data?.text === "string" ? p.data.text.trim() : "";
    // If they kept typing meanwhile, their words win.
    if (better) setDrafts((d) => (d[t.key] === text ? { ...d, [t.key]: better } : d)); else if (onScreen.current === t.key) setSendErr(p.error || "That did not work. Try again in a minute.");
  }

  // Keys for people who answer all day: J and K move, E is done, R replies, / searches.
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => { keys.current = (e) => {
    if (e.key === "Escape") { if (pop) setPop(""); else if (panel) setPanel(""); else (document.activeElement as HTMLElement | null)?.blur(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    const k = e.key.toLowerCase(), i = order.findIndex((t) => t.key === activeKey);
    if (k === "j" && order[i + 1]) open(order[i + 1]); else if (k === "k" && i > 0) open(order[i - 1]); else if (k === "e" && active) finish(); else if (k === "r" && active) { e.preventDefault(); writer.current?.focus(); } else if (k === "/") { e.preventDefault(); finder.current?.focus(); }
  }; });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);

  const lastTheirs = [...messages].reverse().find((m) => !m.fromMe)?.createdTime ?? null;
  const left = lastTheirs ? (WINDOW_MS - (now - Date.parse(lastTheirs))) / 3_600_000 : null;
  const late = active?.kind === "dm" && left !== null && left <= 0;
  const where = active ? (active.platform === "ig" ? "Instagram" : active.kind === "dm" ? "Messenger" : "Facebook") : "";
  const handle = active ? bare(active.name) : "";
  const isLead = !!known?.contact?.tags.includes("lead");
  const working = inScope.some((id) => busy[id]);
  const many = scope === "all";
  const troubles = inScope.flatMap((id) => (Object.entries(errs[id] ?? {}) as [Source, string][]).filter(([s]) => (side === "dm" ? s === "ig" || s === "fb" : s === "igc" || s === "fbc")).map(([s, e]) => ({ id, s, text: friendly(e) })));
  const found = ideas && ideas.key === activeKey ? ideas.v : null;
  const slash = draft.startsWith("/") && !draft.includes("\n") && draft.length < 30 ? draft.slice(1) : null;

  return (
    <div className={`fx ib${active ? " ib-open" : ""}`}>
      <aside className="ib-list">
        <header>
          <div className="ib-title"><h1>Inbox</h1><Places here="/inbox" /></div>
          <div className="ib-pickrow">
            <span className="fx-pick ib-client"><span>{many ? (mine.length ? `My ${mine.length} ${mine.length === 1 ? "client" : "clients"}` : "All clients") : `@${nameOf(scope) || "Loading"}`}</span><select aria-label="Client" value={scope} onChange={(e) => { setScope(e.target.value); writeClient(e.target.value); shut(); }}>{accounts.length > 1 && <option value="all">{mine.length ? "My clients" : "All clients"}</option>}{[...accounts].sort((a, b) => Number(mine.includes(b.id)) - Number(mine.includes(a.id))).map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}</select></span>
            {accounts.length > 1 && <span className="relative"><button type="button" className={`ib-ico${mine.length ? " on" : ""}`} aria-label="Choose the clients you handle" title="Clients you handle" aria-expanded={mineOpen} onClick={() => setMineOpen((o) => !o)}><Ico n="star" fill={mine.length ? "#FFD700" : "none"} /></button>
              {mineOpen && <><div className="fixed inset-0 z-20" onClick={() => setMineOpen(false)} /><div className="ib-pop right-0 top-full mt-2 w-64"><b>Clients you handle</b><p className="fx-s fx-g mb-2">Tick yours and you only see their people. Leave all empty to see everyone.</p>{accounts.map((a) => <label key={a.id}><input type="checkbox" checked={mine.includes(a.id)} onChange={() => setMine((m) => { const n = m.includes(a.id) ? m.filter((x) => x !== a.id) : [...m, a.id]; writeLocal("bliz.myClients", n); return n; })} />@{a.username}</label>)}</div></>}</span>}
            <button type="button" className="ib-ico" aria-label="Refresh" title="Refresh" disabled={working} onClick={load}><span className={working ? "animate-spin" : ""}><Ico n="refresh" /></span></button>
          </div>
          <div className="fx-seg ib-seg">{([["dm", "Messages"], ["comment", "Comments"]] as const).map(([id, t]) => <button key={id} type="button" aria-pressed={side === id} onClick={() => { setSide(id); shut(); }}>{t}{open24(id) > 0 && <em>{open24(id)}</em>}</button>)}</div>
          <div className="ib-find"><input ref={finder} className="fx-in" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search people, messages or notes" />
            <span className={`fx-pick ib-show${filter === "all" ? "" : " on"}`}><span>{({ all: "All", waiting: "Waiting", priority: "Priority", follow: "Follow up", mine: "Mine", ig: "Instagram", fb: "Facebook" } as Record<string, string>)[filter] ?? filter.slice(6)}</span><select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}><option value="all">All</option><option value="waiting">Waiting over 2 hours</option><option value="mine">Given to me</option><option value="priority">Priority</option><option value="follow">Follow up</option>{LABELS.map((l) => <option key={l} value={`label:${l}`}>{l}</option>)}<option value="ig">Only Instagram</option><option value="fb">Only Facebook</option></select></span></div>
        </header>
        <div className="ib-rows">
          {working && !shown.length && <div role="status" aria-label="Loading, Instagram can take a minute">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="ib-wait"><i /><span><i /><i /></span></div>)}<p className="fx-s fx-g px-5 pt-2">Instagram can take a minute</p></div>}
          {!working && !shown.length && !troubles.length && <p className="fx-g p-6 text-center">{q || filter !== "all" ? "Nothing matches that" : side === "dm" ? "No messages yet" : "No comments yet"}</p>}
          {groups.map(([title, list]) => <section key={title}><h2>{title}<span>{list.length}</span></h2>
            {list.map((t) => { const s = states[t.key], isNew = fresh(t) || back(t), need = toAnswer(t), h = hoursOn(t), hurry = need && t.kind === "dm" && h < 8; return (
              <button key={`${t.account}:${t.key}`} type="button" className={`ib-row${isNew ? " new" : ""}${need || back(t) ? "" : " old"}`} aria-current={t.key === activeKey ? "true" : undefined} onClick={() => open(t)}>
                <Who name={t.name} net={t.platform === "ig" ? "instagram" : "facebook"} />
                <span className="min-w-0 flex-1">
                  <span className="a"><b>{bare(t.name)}</b><time>{short(t.time, now)}</time></span>
                  <span className="b"><span>{drafts[t.key]?.trim() ? <><em>Draft</em> {drafts[t.key]}</> : <>{t.fromMe ? "You: " : ""}{t.preview}</>}</span>{isNew && <i />}</span>
                  {(many || hurry || s?.priority || s?.followUp || s?.assigneeId || s?.labels?.length || snoozed(t)) ? <span className="c">{hurry && <span className="hot"><Ico n="clock" size={12} />{h < 1 ? "Under an hour left" : `${Math.round(h)}h left`}</span>}{many && <span className="for">{nameOf(t.account)}</span>}{snoozed(t) && <span>{new Date(s!.remindAt!).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true })}</span>}{s?.priority && <span>Priority</span>}{s?.followUp && <span>Follow up</span>}{s?.labels?.map((l) => <span key={l}>{l}</span>)}{s?.assigneeId && <span><Ico n="person" size={12} />{team.find((m) => m.id === s.assigneeId)?.name.split(" ")[0] ?? "Given"}</span>}</span> : null}
                </span>
              </button>); })}</section>)}
          {troubles.length > 0 && <details className="ib-trouble"><summary>{troubles.length === 1 ? "1 inbox is not loading" : `${troubles.length} inboxes are not loading`}</summary>{troubles.map((x) => <p key={`${x.id}${x.s}`}><b>@{nameOf(x.id)}, {SOURCES[x.s]}</b><span>{x.text}</span></p>)}</details>}
        </div>
      </aside>

      <section className="ib-chat" aria-label="Conversation">
        {!active ? <Nobody title={waitingNow ? "Who is first?" : "Everyone is answered"} text={waitingNow ? `${waitingNow} ${waitingNow === 1 ? "person is" : "people are"} waiting. The ones running out of time are on top.` : working ? "Still checking for new ones." : "New messages show here by themselves."} /> : <>
          <header className="ib-head">
            <button type="button" className="ib-ico ib-back" aria-label="Back to the list" onClick={shut}><Ico n="back" /></button>
            <button type="button" className="ib-name" onClick={() => setPanel("about")} aria-label={`About ${handle}`}><Who name={active.name} size={42} net={active.platform === "ig" ? "instagram" : "facebook"} /><span className="min-w-0"><b className="block truncate">{handle}</b><span className="fx-s fx-g block truncate">{many || active.kind === "comment" ? `${active.kind === "comment" ? "Comment on" : "To"} @${nameOf(active.account)}` : where}</span></span></button>
            <span className={`fx-pick soft ib-give${st?.assigneeId ? " on" : ""}`}><Ico n="person" size={16} /><span>{team.find((m) => m.id === st?.assigneeId)?.name.split(" ")[0] ?? "Give to"}</span><select aria-label="Give this to" value={st?.assigneeId ?? ""} onChange={(e) => void save(active.key, { assigneeId: e.target.value || null })}><option value="">Nobody</option>{team.map((m) => <option key={m.id} value={m.id}>{m.id === me ? `${m.name} (me)` : m.name}</option>)}</select></span>
            <button type="button" className={`ib-act${isLead ? " on" : ""}`} onClick={() => setPanel(isLead ? "about" : "lead")} title={isLead ? "Saved as a lead" : "Save as a lead"}><Ico n={isLead ? "check" : "lead"} size={17} /><span>{isLead ? "Lead" : "Save lead"}</span></button>
            <span className="relative"><button type="button" className={`ib-ico${st?.remindAt ? " on" : ""}`} aria-label="Remind me later" title="Remind me later" aria-expanded={pop === "remind"} onClick={() => setPop(pop === "remind" ? "" : "remind")}><Ico n="clock" /></button>
              {pop === "remind" && <><div className="fixed inset-0 z-20" onClick={() => setPop("")} /><div className="ib-pop ib-remind right-0 top-full mt-2"><b>Bring this back</b>{reminders(now).map(([t, iso, when]) => <button key={t} type="button" onClick={() => remind(iso, when)}><span>{t}</span><span className="fx-s fx-g">{when}</span></button>)}<label className="top">Another time<input type="datetime-local" onChange={(e) => { const ms = Date.parse(`${e.target.value}:00+01:00`); if (ms > Date.now()) remind(new Date(ms).toISOString(), "then"); }} /></label>{active.kind === "dm" && left !== null && left > 0 && <p className="fx-s fx-g">{where} stops replies in {left < 1 ? "under an hour" : `${Math.round(left)} hours`}, so answer before then if you can.</p>}{st?.remindAt && <button type="button" onClick={() => { void save(active.key, { remindAt: null }); setPop(""); }}>Cancel the reminder</button>}</div></>}</span>
            <button type="button" className="ib-act done" onClick={finish} title="Done, no answer needed (E)"><Ico n="check" size={17} /><span>Done</span></button>
          </header>

          <div ref={scroller} className={`ib-body${active.kind === "comment" ? " top" : ""}`}>
            {active.kind === "comment" ? <>
              <a className="ib-post" href={active.media?.permalink ?? undefined} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {active.media?.thumb && <img src={active.media.thumb} alt="" />}
                <span><b>On this post</b><span className="fx-s fx-g">{active.media?.caption || "No caption"}</span></span><Ico n="out" size={16} /></a>
              <Lines now={now} items={[{ id: active.key, text: active.preview, mine: false, at: active.time }]} />
              {active.replied && <p className="ib-day">Answered</p>}
            </> : threadBusy && !messages.length ? <div className="ib-load" role="status" aria-label="Loading"><i /><i /><i /></div>
              : threadErr ? <p className="ib-err">{threadErr} <button type="button" className="fx-link" onClick={() => void loadThread(active, false)}>Try again</button></p>
              : !messages.length ? <p className="fx-g text-center">No messages</p>
              : <Lines now={now} items={messages.map((m) => ({ id: m.id, text: m.text || (m.media?.length ? "" : "Something only the app can show"), media: m.media, mine: m.fromMe, at: m.createdTime }))} />}
            {st?.note && <p className="ib-tnote"><Ico n="note" size={15} /><span>{st.note}</span></p>}
          </div>

          {next && !draft.trim() && (active.kind === "comment" ? active.replied : active.fromMe) && <button type="button" className="ib-next" onClick={() => open(next)}><span className="fx-s">Next</span><Who name={next.name} size={28} /><b>{bare(next.name)}</b><span className="fx-s min-w-0 flex-1 truncate">{next.preview}</span><Ico n="send" size={17} /></button>}
          {late ? <div className="ib-shut"><span><Ico n="clock" size={20} /></span><div><b>Too late to answer from here</b><p className="fx-s fx-g">{where} allows 24 hours after their last message. You can still answer in the app.</p></div><a className="fx-btn k sm" target="_blank" rel="noopener noreferrer" href={active.platform === "ig" ? `https://ig.me/m/${encodeURIComponent(handle)}` : "https://business.facebook.com/latest/inbox"}>Open {where}</a></div>
            : <div className="ib-write">
              {pop === "emoji" && <div className="ib-pop bottom-full left-0 mb-2 grid grid-cols-6 gap-1">{EMOJIS.map((e) => <button key={e} type="button" className="text-xl" aria-label={`Add ${e}`} onClick={() => { setDraft(active.key, draft + e); setPop(""); writer.current?.focus(); }}>{e}</button>)}</div>}
              {(pop === "saved" || slash !== null) && <SavedReplies all={saved} setAll={setSaved} client={active.account} clientName={nameOf(active.account)} name={person} draft={slash === null ? draft : ""} find={pop === "saved" ? null : slash} pick={putIn} close={() => { setPop(""); if (slash !== null) setDraft(active.key, ""); }} />}
              {Array.isArray(found) && <div className="ib-ideas"><p className="fx-s fx-g"><span>Tap one, then check it before sending</span><button type="button" aria-label="Close ideas" onClick={() => setIdeas(null)}><Ico n="x" size={15} /></button></p>{found.map((r, i) => <button key={i} type="button" onClick={() => { setDraft(active.key, r); setIdeas(null); writer.current?.focus(); }}>{r}</button>)}</div>}
              {sendErr && <p className="ib-err" role="alert">{sendErr}</p>}
              <div className="ib-box">
                <textarea ref={writer} value={draft} rows={2} maxLength={1000} aria-label={`Reply on ${where}`} placeholder={active.kind === "comment" ? "Write a public reply, or / for saved ones" : `Reply to ${person || handle}, or / for saved ones`} onChange={(e) => setDraft(active.key, e.target.value)}
                  onKeyDown={(e) => { if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return; if (slash !== null) { e.preventDefault(); const word = slash.trim().toLowerCase(); const hit = saved.filter((r) => (!r.client || r.client === active.account) && `${r.title} ${r.text}`.toLowerCase().includes(word)).sort((a, b) => Number(!!b.client) - Number(!!a.client) || b.uses - a.uses)[0]; if (hit) (e.currentTarget.closest(".ib-write")?.querySelector(".ib-saved .list button") as HTMLButtonElement | null)?.click(); return; } if (window.matchMedia("(pointer:fine)").matches) { e.preventDefault(); void send(); } }} />
                <div><button type="button" className="ib-ico" aria-label="Emoji" title="Emoji" aria-expanded={pop === "emoji"} onClick={() => setPop(pop === "emoji" ? "" : "emoji")}><Ico n="smile" /></button><button type="button" className="ib-ico" aria-label="Saved replies" title="Saved replies, or type /" aria-expanded={pop === "saved"} onClick={() => setPop(pop === "saved" ? "" : "saved")}><Ico n="saved" /></button>
                  {draft.trim() && slash === null ? <button type="button" className="ib-idea" disabled={polishing} onClick={() => void polish()}><Ico n="spark" size={16} />{polishing ? "Tidying" : "Tidy"}</button> : <button type="button" className="ib-idea" disabled={found === "loading"} onClick={() => void suggest()}><Ico n="spark" size={16} />{found === "loading" ? "Thinking" : "Suggest"}</button>}
                  <span className="fx-sp" />{active.kind === "comment" ? <span className="left">Everyone sees this</span> : left !== null && <span className={`left${left < 4 ? " hot" : ""}`}>{left < 1 ? "Under an hour left" : `${Math.round(left)}h left`}</span>}
                  <button type="button" className="fx-btn sm ib-send" disabled={sending || !draft.trim() || slash !== null} onClick={() => void send()}>{sending ? "Sending" : "Send"}</button></div>
              </div></div>}

          {panel && <><div className="ib-shade" onClick={() => setPanel("")} /><aside className="ib-info" aria-label={panel === "lead" ? "Save as a lead" : `About ${handle}`}>
            <button type="button" className="ib-ico x" aria-label="Close" onClick={() => setPanel("")}><Ico n="x" /></button>
            {panel === "lead" ? <Lead key={`${active.key}${known ? "k" : ""}${messages.length ? "m" : ""}`} t={active} messages={messages} known={known} close={() => setPanel(isLead ? "about" : "")} onSaved={(c, labels, board) => { setKnown((k) => ({ contact: c, activity: k?.activity ?? [] })); setStates((s) => ({ ...s, [active.key]: { ...(s[active.key] ?? { key: active.key, assigneeId: null, priority: false, followUp: false, note: null }), labels, leadId: c.id } })); setPanel("about"); setToast(board ? "Lead saved, and sent to Client Relations." : board === false ? "Lead saved in Contacts. Client Relations did not accept it, so tell Loveth." : "Lead saved in Contacts."); }} />
              : <About key={active.key} t={active} st={st} known={known} client={nameOf(active.account)} now={now} team={team} me={me} onLead={() => setPanel("lead")} save={(p) => void save(active.key, p)} />}
          </aside></>}
        </>}
        {toast && <p className="ib-toast" role="status">{toast}</p>}
      </section>
    </div>
  );
}
