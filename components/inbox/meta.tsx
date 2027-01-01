"use client";

/**
 * Blizsocials unified inbox (Business Suite style).
 *
 * Channels per client: Instagram DMs, Facebook Messenger, Instagram comments
 * and Facebook comments. Team workflow (assign, Priority, Follow up, internal
 * note) is stored per thread in InboxThreadState so every staff member sees
 * the same state with their own login. Unread and saved replies stay per
 * browser.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AccountOption } from "@/components/account-select";
import { Ico, type Media, Lines, Nobody, Places, short, Who } from "@/components/inbox/parts";
import { PlatformIcon } from "@/components/platform-icon";
import { onClientChange, readClient, writeClient } from "@/lib/client-selection";

/** Shown when Instagram gave the chat but not its last words. */
const UNREAD_YET = "Open to read";
const WINDOW_MS = 24 * 3_600_000;
const EMOJIS = ["🙏", "❤️", "😊", "😂", "🔥", "👏", "🎉", "✨", "👍", "🤗", "💛", "📩"];
type Platform = "ig" | "fb";
type Tab = "ig" | "fb" | "igc" | "fbc";
type Thread = {
  key: string;
  platform: Platform;
  kind: "dm" | "comment";
  id: string;
  name: string;
  contactId: string;
  time: string | null;
  preview: string;
  fromMe: boolean;
  replied?: boolean;
  media?: { id: string; thumb: string | null; permalink: string | null; caption: string | null };
  fullText?: string;
};
type Msg = { id: string; text: string; fromMe: boolean; createdTime: string | null; media?: Media[] };
type State = { key: string; assigneeId: string | null; priority: boolean; followUp: boolean; note: string | null; labels?: string[] };

/** Labels the team puts on conversations, so leads and complaints are found in one tap. */
const LABELS = ["Lead", "Order", "Question", "Complaint", "Collab"];
/** A conversation whose last message is theirs and older than this is flagged as waiting too long. */
const WAIT_ALERT_MS = 2 * 60 * 60 * 1000;
type Mate = { id: string; name: string };

function friendlyError(raw: string): string {
  if (/administrator, editor, or moderator|Two Factor/i.test(raw))
    return "Meta is blocking this client because your Facebook profile does not have full access to their Page, or the Page needs two-factor authentication. Give your profile full control of the Page in their Business Manager, turn on two-factor authentication, then open Clients and sign in again.";
  if (/disabled access to Instagram messages/i.test(raw))
    return "The client has switched off message access. On their Instagram app: Settings, Messages and story replies, Message controls, Connected tools, then turn on Allow access to messages. Then press refresh.";
  if (/pages_messaging|pages_read_user_content|pages_manage_engagement|permission|\(#10\)|\(#200\)/i.test(raw))
    return "Facebook needs one more permission for this. Open Clients, sign in again and approve the new Messenger and comments access.";
  if (/not connected through Facebook/i.test(raw)) return raw;
  if (/validating access token|session has been invalidated|signin/i.test(raw)) return "This client is signed out. Open Clients and press Sign in again.";
  if (/timeout|aborted|Failed to load/i.test(raw)) return "The platform took too long to answer. Press refresh to try again.";
  return raw;
}

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const v = window.localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// A slow answer from Instagram must not hold the screen hostage, so every read
// gives up after 30 seconds and reports a failure for that one source.
async function getJson(url: string) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  return r.json();
}

export default function MetaInbox() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountId, setAccountId] = useState("");
  const [side, setSide] = useState<"dm" | "comment">("dm");
  // "My clients": each team member ticks the clients they handle (saved on this device).
  const [mine, setMine] = useState<string[]>(() => {
    if (typeof window === "undefined") return []; try { return JSON.parse(window.localStorage.getItem("bliz.myClients") ?? "[]"); } catch { return []; }
  });
  const [mineOnly, setMineOnly] = useState(true);
  const [mineOpen, setMineOpen] = useState(false);
  const toggleMine = (id: string) => setMine((m) => {
    const next = m.includes(id) ? m.filter((x) => x !== id) : [...m, id];
    try { window.localStorage.setItem("bliz.myClients", JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  const [now, setNow] = useState(() => Date.now());

  const [igDms, setIgDms] = useState<Thread[]>([]);
  const [fbDms, setFbDms] = useState<Thread[]>([]);
  const [igComments, setIgComments] = useState<Thread[]>([]);
  const [fbComments, setFbComments] = useState<Thread[]>([]);
  const [errors, setErrors] = useState<Partial<Record<Tab, string>>>({});
  const [loading, setLoading] = useState(false);

  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [threadErr, setThreadErr] = useState("");
  // What is on screen right now. A slow answer for anything else is thrown away.
  const onScreen = useRef({ account: "", key: "" });
  const [threadLoading, setThreadLoading] = useState(false);

  // One unfinished reply per conversation, so opening another chat never loses it.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draft = (activeKey && drafts[activeKey]) || "";
  const setDraft = (v: string | ((d: string) => string)) => { const k = activeKey; if (k) setDrafts((d) => ({ ...d, [k]: typeof v === "function" ? v(d[k] ?? "") : v })); };
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "waiting" | "priority" | "follow" | "mine" | "ig" | "fb" | `label:${string}`>("all");
  const [showInfo, setShowInfo] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  // AI reply ideas belong to one conversation and vanish when another is opened.
  const [ideas, setIdeas] = useState<{ key: string; v: string[] | "loading" } | null>(null);
  const [seen, setSeen] = useState<Record<string, string>>(() => readLocal("inbox:seen", {}));
  const [savedReplies, setSavedReplies] = useState<string[]>(() =>
    readLocal("inbox:savedReplies", ["Thank you so much! 🙏", "Please check your DM, we just sent you the details.", "We'll get back to you shortly."])
  );

  const [states, setStates] = useState<Record<string, State>>({});
  const [team, setTeam] = useState<Mate[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [saveErr, setSaveErr] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  // Clients + team state.
  useEffect(() => {
    getJson("/api/instagram/accounts")
      .then((p) => {
        const list: AccountOption[] = p?.data?.instagramAccounts ?? [];
        setAccounts(list);
        const saved = readClient();
        setAccountId((prev) => prev || (saved && saved !== "all" && list.some((a) => a.id === saved) ? saved : list[0]?.id ?? ""));
      })
      .catch(() => {});
    getJson("/api/inbox/state")
      .then((p) => {
        if (!p.success) return;
        setMe(p.data.me);
        setTeam(p.data.team);
        setStates(Object.fromEntries((p.data.states as State[]).map((s) => [s.key, s])));
      })
      .catch(() => {});
    return onClientChange((id) => {
      if (id && id !== "all") setAccountId(id);
    });
  }, []);

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    const still = () => onScreen.current.account === accountId;
    const q = `instagramAccountId=${accountId}`;
    type IgConv = { id: string; contact: { id: string; username: string | null }; updatedTime: string | null; lastMessage: { text: string; fromMe: boolean } | null; detailsUnavailable?: boolean };
    type FbConv = { id: string; contact: { id: string; name: string | null }; updatedTime: string | null; lastMessage: { text: string; fromMe: boolean } | null };
    type Cm = { id: string; text: string; username: string | null; timestamp: string; replied: boolean; media: Thread["media"] };
    const failed = { success: false, error: "Failed to load" };
    // Each source shows up as soon as it arrives. One slow source (Instagram
    // messages can take a long time) no longer keeps the others waiting.
    const settle = (key: Tab, res: { success?: boolean; error?: string }, apply: () => void) => {
      if (!still()) return;
      if (res.success) {
        apply();
        setErrors((prev) => {
          const { [key]: _removed, ...rest } = prev;
          void _removed;
          return rest;
        });
      } else {
        setErrors((prev) => ({ ...prev, [key]: res.error ?? "Failed to load" }));
      }
    };
    await Promise.all([
      getJson(`/api/instagram/conversations?${q}`).catch(() => failed).then((ig) =>
        settle("ig", ig, () =>
          setIgDms((ig.data.conversations as IgConv[]).map((c) => ({
            key: `ig:${c.id}`, platform: "ig", kind: "dm", id: c.id,
            name: c.detailsUnavailable ? "Details unavailable" : `@${c.contact.username ?? "unknown"}`,
            contactId: c.contact.id, time: c.updatedTime,
            preview: c.lastMessage ? c.lastMessage.text || "Sent a picture or post" : UNREAD_YET, fromMe: !!c.lastMessage?.fromMe,
          })))
        )
      ),
      getJson(`/api/instagram/comments?${q}`).catch(() => failed).then((igc) =>
        settle("igc", igc, () =>
          setIgComments((igc.data.comments as Cm[]).map((c) => ({
            key: `igc:${c.id}`, platform: "ig", kind: "comment", id: c.id, name: `@${c.username ?? "unknown"}`, contactId: "",
            time: c.timestamp, preview: c.text, fullText: c.text, fromMe: false, replied: c.replied, media: c.media,
          })))
        )
      ),
      getJson(`/api/facebook/inbox?kind=messenger&${q}`).catch(() => failed).then((fb) =>
        settle("fb", fb, () =>
          setFbDms((fb.data.conversations as FbConv[]).map((c) => ({
            key: `fb:${c.id}`, platform: "fb", kind: "dm", id: c.id, name: c.contact.name ?? "Facebook user",
            contactId: c.contact.id, time: c.updatedTime,
            preview: c.lastMessage ? c.lastMessage.text || "Sent a picture or post" : "No messages", fromMe: !!c.lastMessage?.fromMe,
          })))
        )
      ),
      getJson(`/api/facebook/inbox?kind=comments&${q}`).catch(() => failed).then((fbc) =>
        settle("fbc", fbc, () =>
          setFbComments((fbc.data.comments as Cm[]).map((c) => ({
            key: `fbc:${c.id}`, platform: "fb", kind: "comment", id: c.id, name: c.username ?? "Facebook user", contactId: "",
            time: c.timestamp, preview: c.text, fullText: c.text, fromMe: false, replied: c.replied, media: c.media,
          })))
        )
      ),
    ]);
    if (still()) setLoading(false);
  }, [accountId]);

  useEffect(() => {
    onScreen.current = { account: accountId, key: "" };
    void Promise.resolve().then(() => {
      setErrors({}); setIgDms([]); setFbDms([]); setIgComments([]); setFbComments([]); setActiveKey(null);
      void load();
    });
    const t = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(t);
  }, [load, accountId]);

  const all = useMemo(() => [...igDms, ...fbDms, ...igComments, ...fbComments], [igDms, fbDms, igComments, fbComments]);
  const active = all.find((t) => t.key === activeKey) ?? null;
  const suggestions = ideas && ideas.key === activeKey ? ideas.v : null;

  const loadThread = useCallback(async (t: Thread, silent: boolean) => {
    if (t.kind !== "dm") return;
    if (!silent) { setThreadLoading(true); setThreadErr(""); }
    const url = t.platform === "ig"
      ? `/api/instagram/conversations/${t.id}?instagramAccountId=${accountId}`
      : `/api/facebook/inbox?kind=thread&id=${encodeURIComponent(t.id)}&instagramAccountId=${accountId}`;
    const p = await getJson(url).catch(() => null);
    if (onScreen.current.key !== t.key || onScreen.current.account !== accountId) return;
    if (p?.success) { setThreadErr(""); setMessages(p.data.messages); } else if (!silent) setThreadErr(friendlyError(p?.error ?? "Failed to load"));
    if (!silent) setThreadLoading(false);
  }, [accountId]);

  // Keep the open chat fresh while someone is reading it.
  const openDm = active?.kind === "dm" ? active : null, openKey = openDm?.key ?? "", lastTime = openDm?.time ?? "";
  useEffect(() => {
    if (!openDm) return;
    const t = window.setInterval(() => { if (!document.hidden) void loadThread(openDm, true); }, 20_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, lastTime, loadThread]);

  const lastId = messages[messages.length - 1]?.id ?? "";
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId, activeKey]);

  function open(t: Thread) {
    onScreen.current.key = t.key;
    setActiveKey(t.key);
    setMessages([]);
    setSendError(null);
    setShowEmoji(false); setShowSaved(false);
    setNoteDraft(states[t.key]?.note ?? "");
    setSeen((prev) => {
      const next = { ...prev, [t.key]: new Date().toISOString() };
      writeLocal("inbox:seen", next);
      return next;
    });
    void loadThread(t, false);
  }

  async function saveState(key: string, patch: Partial<State>) {
    setStates((s) => {
      const base: State = s[key] ?? { key, assigneeId: null, priority: false, followUp: false, note: null, labels: [] };
      return { ...s, [key]: { ...base, ...patch } };
    });
    await fetch("/api/inbox/state", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, ...patch }) }).then((r) => { if (!r.ok) throw new Error(); setSaveErr(""); }).catch(() => setSaveErr("That did not save for the team. Check the internet and try again."));
  }

  async function send() {
    const text = draft.trim();
    if (!active || !text || sending) return;
    const key = active.key;
    setSending(true);
    setSendError(null);
    let res: { success?: boolean; error?: string } = {};
    if (active.kind === "dm" && active.platform === "ig")
      res = await fetch("/api/instagram/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instagramAccountId: accountId, recipientId: active.contactId, text }) }).then((r) => r.json()).catch(() => ({ error: "Send failed" }));
    else if (active.kind === "dm")
      res = await fetch("/api/facebook/inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "message", instagramAccountId: accountId, recipientId: active.contactId, text }) }).then((r) => r.json()).catch(() => ({ error: "Send failed" }));
    else if (active.platform === "ig")
      res = await fetch("/api/instagram/comments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instagramAccountId: accountId, commentId: active.id, mediaId: active.media?.id, text }) }).then((r) => r.json()).catch(() => ({ error: "Reply failed" }));
    else
      res = await fetch("/api/facebook/inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "comment", instagramAccountId: accountId, commentId: active.id, text }) }).then((r) => r.json()).catch(() => ({ error: "Reply failed" }));
    setSending(false);
    if (res.success) {
      setDrafts((d) => ({ ...d, [key]: "" }));
      if (active.kind === "dm") {
        const sent = (list: Thread[]) => list.map((t) => (t.key === key ? { ...t, fromMe: true, preview: text, time: new Date().toISOString() } : t));
        if (active.platform === "ig") setIgDms(sent); else setFbDms(sent);
        if (onScreen.current.key === key) setMessages((m) => [...m, { id: `local-${Date.now()}`, text, fromMe: true, createdTime: new Date().toISOString() }]);
        void loadThread(active, true);
      } else {
        const mark = (list: Thread[]) => list.map((t) => (t.key === active.key ? { ...t, replied: true } : t));
        if (active.platform === "ig") setIgComments(mark); else setFbComments(mark);
      }
    } else if (onScreen.current.key === key) setSendError(friendlyError(res.error ?? "Send failed"));
  }

  const windowClosed = (t: Thread) => t.kind === "dm" && !t.fromMe && !!t.time && now - new Date(t.time).getTime() > WINDOW_MS;
  /** Theirs is the last word and we are still allowed to answer. */
  const toAnswer = (t: Thread) => (t.kind === "comment" ? !t.replied : !t.fromMe && !!t.time && t.preview !== "No messages" && t.preview !== UNREAD_YET && !windowClosed(t));
  const isNew = (t: Thread) => toAnswer(t) && (t.kind === "comment" || !seen[t.key] || (t.time ?? "") > seen[t.key]);
  const waitingTooLong = (t: Thread) => toAnswer(t) && !!t.time && now - Date.parse(t.time) > WAIT_ALERT_MS;
  const hoursOn = (t: Thread) => (t.time ? (WINDOW_MS - (now - Date.parse(t.time))) / 3_600_000 : 0);

  const dms = [...igDms, ...fbDms], comments = [...igComments, ...fbComments];
  const q = query.trim().toLowerCase().replace(/^@/, "");
  const shown = (side === "dm" ? dms : comments).sort((a, b) => (b.time ?? "").localeCompare(a.time ?? "")).filter((t) => {
    if (q && !t.name.toLowerCase().includes(q) && !t.preview.toLowerCase().includes(q)) return false;
    const st = states[t.key];
    if (filter === "priority") return !!st?.priority;
    if (filter === "follow") return !!st?.followUp;
    if (filter === "mine") return !!me && st?.assigneeId === me;
    if (filter === "waiting") return waitingTooLong(t);
    if (filter === "ig" || filter === "fb") return t.platform === filter;
    if (filter.startsWith("label:")) return !!st?.labels?.includes(filter.slice(6));
    return true;
  });
  const groups = ([["Answer these", shown.filter(toAnswer)], [side === "dm" ? "Earlier" : "Answered", shown.filter((t) => !toAnswer(t))]] as const).filter((g) => g[1].length);
  const pickerAccounts = mineOnly && mine.length ? accounts.filter((a) => mine.includes(a.id) || a.id === accountId) : [...accounts].sort((x, y) => Number(mine.includes(y.id)) - Number(mine.includes(x.id)));
  const lastInbound = [...messages].reverse().find((m) => !m.fromMe)?.createdTime ?? null;
  const hoursLeft = lastInbound ? (WINDOW_MS - (now - new Date(lastInbound).getTime())) / 3_600_000 : null;
  const activeState = active ? states[active.key] : undefined;
  const nameOf = (id: string | null | undefined) => team.find((m) => m.id === id)?.name ?? null;
  const mineErrs = (Object.keys(errors) as Tab[]).filter((k) => (side === "dm" ? k === "ig" || k === "fb" : k === "igc" || k === "fbc"));
  const where = active ? (active.platform === "ig" ? "Instagram" : active.kind === "dm" ? "Messenger" : "Facebook") : "";
  const closed = active?.kind === "dm" && hoursLeft !== null && hoursLeft <= 0;
  const handle = active?.name.replace(/^@/, "") ?? "";
  const close = () => { onScreen.current.key = ""; setActiveKey(null); setShowInfo(false); };
  const pick = (id: string) => { setAccountId(id); writeClient(id); };
  const suggest = async () => {
    if (!active) return;
    setShowEmoji(false); setShowSaved(false); setSendError(null);
    const key = active.key, put = (v: string[] | "loading" | null) => setIdeas(v === null ? null : { key, v });
    const last = [...messages].reverse().find((m) => !m.fromMe)?.text ?? active.fullText ?? active.preview;
    put("loading");
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: "reply", instagramAccountId: accountId || null, message: last, kind: active.kind, channel: active.platform === "ig" ? "Instagram" : "Facebook", history: messages.slice(-10).map((m) => ({ fromMe: m.fromMe, text: m.text })) }) });
      const p = await r.json();
      put(p.success ? (p.data.replies as string[]).filter(Boolean).slice(0, 3) : null);
      if (!p.success) setSendError(p.error ?? "No suggestion right now. Try again in a minute.");
    } catch { put(null); setSendError("No suggestion right now. Try again in a minute."); }
  };

  return (
    <div className={`fx ib${active ? " ib-open" : ""}`}>
      <aside className="ib-list">
        <header>
          <div className="ib-title"><h1>Inbox</h1><Places here="/inbox" /></div>
          <div className="ib-pickrow">
            <span className="fx-pick ib-client"><span>@{accounts.find((a) => a.id === accountId)?.username ?? "Loading"}</span><select aria-label="Client" value={accountId} onChange={(e) => pick(e.target.value)}>{pickerAccounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}</select></span>
            {accounts.length > 1 && <span className="relative"><button type="button" className={`ib-ico${mine.length ? " on" : ""}`} aria-label="Choose the clients you handle" title="My clients" aria-expanded={mineOpen} onClick={() => setMineOpen((o) => !o)}><Ico n="star" fill={mine.length ? "#FFD700" : "none"} /></button>
              {mineOpen && <><div className="fixed inset-0 z-20" onClick={() => setMineOpen(false)} /><div className="ib-pop right-0 top-full mt-2 w-64"><b>Clients you handle</b><p className="fx-s fx-g mb-2">They come first in the list.</p>{accounts.map((a) => <label key={a.id}><input type="checkbox" checked={mine.includes(a.id)} onChange={() => toggleMine(a.id)} />@{a.username}</label>)}<label className="top"><input type="checkbox" checked={mineOnly} onChange={() => setMineOnly((v) => !v)} />Show only these</label></div></>}</span>}
            <button type="button" className="ib-ico" aria-label="Refresh" title="Refresh" disabled={loading} onClick={() => void load()}><span className={loading ? "animate-spin" : ""}><Ico n="refresh" /></span></button>
          </div>
          <div className="fx-seg ib-seg">{([["dm", "Messages", dms], ["comment", "Comments", comments]] as const).map(([id, t, list]) => { const n = list.filter(toAnswer).length; return <button key={id} type="button" aria-pressed={side === id} onClick={() => { setSide(id); close(); }}>{t}{n > 0 && <em>{n}</em>}</button>; })}</div>
          <div className="ib-find"><input className="fx-in" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search people or messages" />
            <span className={`fx-pick ib-show${filter === "all" ? "" : " on"}`}><span>{({ all: "All", waiting: "Waiting", priority: "Priority", follow: "Follow up", mine: "Mine", ig: "Instagram", fb: "Facebook" } as Record<string, string>)[filter] ?? filter.slice(6)}</span><select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">All</option><option value="waiting">Waiting over 2 hours</option><option value="priority">Priority</option><option value="follow">Follow up</option><option value="mine">Given to me</option><option value="ig">Only Instagram</option><option value="fb">Only Facebook</option>{LABELS.map((l) => <option key={l} value={`label:${l}`}>{l}</option>)}</select></span></div>
        </header>
        <div className="ib-rows">
          {mineErrs.length > 0 && <p className="ib-err" role="status">{mineErrs.map((k) => <span key={k} className="block"><b>{{ ig: "Instagram messages", fb: "Messenger", igc: "Instagram comments", fbc: "Facebook comments" }[k]}</b> {friendlyError(errors[k] ?? "")}</span>)}</p>}
          {loading && !shown.length && <div role="status" aria-label="Loading, Instagram can take half a minute">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="ib-wait"><i /><span><i /><i /></span></div>)}<p className="fx-s fx-g px-5 pt-2">Instagram can take half a minute</p></div>}
          {!loading && !shown.length && !mineErrs.length && <p className="fx-g p-6 text-center">{q || filter !== "all" ? "Nothing matches that" : side === "dm" ? "No messages yet" : "No comments yet"}</p>}
          {groups.map(([title, list]) => <section key={title}><h2>{title}<span>{list.length}</span></h2>
            {list.map((t) => { const st = states[t.key], fresh = isNew(t), left = hoursOn(t), need = toAnswer(t); return (
              <button key={t.key} type="button" className={`ib-row${fresh ? " new" : ""}${need ? "" : " old"}`} aria-current={t.key === activeKey ? "true" : undefined} onClick={() => open(t)}>
                <Who name={t.name} net={t.platform === "ig" ? "instagram" : "facebook"} />
                <span className="min-w-0 flex-1">
                  <span className="a"><b>{t.name.replace(/^@/, "")}</b><time>{short(t.time, now)}</time></span>
                  <span className="b"><span>{drafts[t.key]?.trim() ? <><em>Draft</em> {drafts[t.key]}</> : <>{t.fromMe ? "You: " : ""}{t.preview}</>}</span>{fresh && <i />}</span>
                  {(need && t.kind === "dm" && left < 8 || st?.priority || st?.followUp || st?.assigneeId || st?.labels?.length) ? <span className="c">{need && t.kind === "dm" && left < 8 && <span className="hot"><Ico n="clock" size={12} />{left < 1 ? "Under an hour left" : `${Math.round(left)}h left`}</span>}{st?.priority && <span>Priority</span>}{st?.followUp && <span>Follow up</span>}{st?.labels?.map((l) => <span key={l}>{l}</span>)}{st?.assigneeId && <span><Ico n="person" size={12} />{nameOf(st.assigneeId)?.split(" ")[0] ?? "Given"}</span>}</span> : null}
                </span>
              </button>); })}</section>)}
        </div>
      </aside>

      <section className="ib-chat" aria-label="Conversation">
        {!active ? <Nobody title={side === "dm" ? "Choose a conversation" : "Choose a comment"} text={shown.filter(toAnswer).length ? "Start with the ones under “Answer these”." : "Nobody is waiting for an answer."} /> : <>
          <header className="ib-head">
            <button type="button" className="ib-ico ib-back" aria-label="Back to the list" onClick={close}><Ico n="back" /></button>
            <Who name={active.name} size={42} net={active.platform === "ig" ? "instagram" : "facebook"} />
            <div className="min-w-0 flex-1"><b className="block truncate">{handle}</b><span className="fx-s fx-g block truncate">{active.kind === "dm" ? where : `${where} comment`}</span></div>
            <span className={`fx-pick soft ib-give${activeState?.assigneeId ? " on" : ""}`}><Ico n="person" size={16} /><span>{nameOf(activeState?.assigneeId)?.split(" ")[0] ?? "Give to"}</span><select aria-label="Give this to" value={activeState?.assigneeId ?? ""} onChange={(e) => void saveState(active.key, { assigneeId: e.target.value || null })}><option value="">Nobody</option>{team.map((m) => <option key={m.id} value={m.id}>{m.id === me ? `${m.name} (me)` : m.name}</option>)}</select></span>
            <button type="button" className={`ib-ico ib-mid${activeState?.priority ? " on" : ""}`} aria-pressed={!!activeState?.priority} aria-label="Priority" title="Priority" onClick={() => void saveState(active.key, { priority: !activeState?.priority })}><Ico n="star" fill={activeState?.priority ? "#FFD700" : "none"} /></button>
            <button type="button" className={`ib-ico ib-mid${activeState?.followUp ? " on" : ""}`} aria-pressed={!!activeState?.followUp} aria-label="Follow up" title="Follow up" onClick={() => void saveState(active.key, { followUp: !activeState?.followUp })}><Ico n="flag" fill={activeState?.followUp ? "#FFD700" : "none"} /></button>
            <button type="button" className={`ib-ico${showInfo ? " on" : ""}`} aria-expanded={showInfo} aria-label="Labels and team note" title="Labels and team note" onClick={() => setShowInfo((v) => !v)}><Ico n="note" />{(activeState?.note || activeState?.labels?.length || activeState?.priority || activeState?.followUp) ? <u /> : null}</button>
          </header>
          {saveErr && <p className="ib-err">{saveErr}</p>}

          <div ref={scrollRef} className={`ib-body${active.kind === "comment" ? " top" : ""}`}>
            {active.kind === "comment" ? <>
              <a className="ib-post" href={active.media?.permalink ?? undefined} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {active.media?.thumb && <img src={active.media.thumb} alt="" />}
                <span><b>On this post</b><span className="fx-s fx-g">{active.media?.caption || "No caption"}</span></span><Ico n="out" size={16} /></a>
              <Lines now={now} items={[{ id: active.key, text: active.fullText ?? active.preview, mine: false, at: active.time }]} />
              {active.replied && <p className="ib-day">Answered</p>}
            </> : threadLoading && !messages.length ? <div className="ib-load" role="status" aria-label="Loading"><i /><i /><i /></div>
              : threadErr ? <p className="ib-err">{threadErr} <button type="button" className="fx-link" onClick={() => void loadThread(active, false)}>Try again</button></p>
              : !messages.length ? <p className="fx-g text-center">No messages</p>
              : <Lines now={now} items={messages.map((m) => ({ id: m.id, text: m.text || (m.media?.length ? "" : "Something only the app can show"), media: m.media, mine: m.fromMe, at: m.createdTime }))} />}
          </div>

          {closed ? <div className="ib-shut"><span><Ico n="clock" size={20} /></span><div><b>Too late to answer from here</b><p className="fx-s fx-g">{where} allows 24 hours after their last message. You can still answer in the app.</p></div><a className="fx-btn k sm" target="_blank" rel="noopener noreferrer" href={active.platform === "ig" ? `https://ig.me/m/${encodeURIComponent(handle)}` : "https://business.facebook.com/latest/inbox"}>Open {where}</a></div>
            : <div className="ib-write">
              {showEmoji && <div className="ib-pop bottom-full left-0 mb-2 grid grid-cols-6 gap-1">{EMOJIS.map((e) => <button key={e} type="button" className="text-xl" aria-label={`Add ${e}`} onClick={() => { setDraft((d) => d + e); setShowEmoji(false); }}>{e}</button>)}</div>}
              {showSaved && <div className="ib-pop bottom-full left-0 mb-2 w-[min(100%,360px)]"><b>Saved replies</b>{savedReplies.map((r, i) => <div key={i} className="flex items-center gap-1"><button type="button" className="min-w-0 flex-1" onClick={() => { setDraft(r); setShowSaved(false); }}>{r}</button><button type="button" className="flex-none" aria-label={`Remove: ${r}`} onClick={() => { const n = savedReplies.filter((_, j) => j !== i); setSavedReplies(n); writeLocal("inbox:savedReplies", n); }}><Ico n="x" size={14} /></button></div>)}<button type="button" className="add" disabled={!draft.trim()} onClick={() => { const n = [...savedReplies, draft.trim()]; setSavedReplies(n); writeLocal("inbox:savedReplies", n); }}>Save what I have typed</button></div>}
              {Array.isArray(suggestions) && <div className="ib-ideas"><p className="fx-s fx-g"><span>Tap one, then check it before sending</span><button type="button" aria-label="Close ideas" onClick={() => setIdeas(null)}><Ico n="x" size={15} /></button></p>{suggestions.map((r, i) => <button key={i} type="button" onClick={() => { setDraft(r); setIdeas(null); }}>{r}</button>)}</div>}
              {sendError && <p className="ib-err" role="alert">{sendError}</p>}
              <div className="ib-box">
                <textarea value={draft} rows={2} aria-label={`Reply on ${where}`} placeholder={active.kind === "comment" ? "Write a public reply" : `Reply to ${handle}`} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer:fine)").matches) { e.preventDefault(); void send(); } }} />
                <div><button type="button" className="ib-ico" aria-label="Emoji" title="Emoji" aria-expanded={showEmoji} onClick={() => { setShowEmoji((v) => !v); setShowSaved(false); }}><Ico n="smile" /></button><button type="button" className="ib-ico" aria-label="Saved replies" title="Saved replies" aria-expanded={showSaved} onClick={() => { setShowSaved((v) => !v); setShowEmoji(false); }}><Ico n="saved" /></button><button type="button" className="ib-idea" disabled={suggestions === "loading"} onClick={() => void suggest()}><Ico n="spark" size={16} />{suggestions === "loading" ? "Thinking" : "Suggest"}</button>
                  <span className="fx-sp" />{active.kind === "comment" ? <span className="left">Everyone sees this</span> : hoursLeft !== null && <span className={`left${hoursLeft < 4 ? " hot" : ""}`}>{hoursLeft < 1 ? "Under an hour left" : `${Math.round(hoursLeft)}h left`}</span>}
                  <button type="button" className="fx-btn sm ib-send" disabled={sending || !draft.trim()} onClick={() => void send()}>{sending ? "Sending" : "Send"}</button></div>
              </div></div>}

          {showInfo && <><div className="ib-shade" onClick={() => setShowInfo(false)} /><aside className="ib-info" aria-label="Labels and team note">
            <button type="button" className="ib-ico x" aria-label="Close" onClick={() => setShowInfo(false)}><Ico n="x" /></button>
            <Who name={active.name} size={68} /><h3>{handle}</h3>
            {active.platform === "ig" && <a className="fx-s ib-prof" href={`https://instagram.com/${encodeURIComponent(handle)}`} target="_blank" rel="noopener noreferrer"><PlatformIcon id="instagram" size={14} />See their profile</a>}
            <div className="ib-marks"><button type="button" className={`fx-chip ${activeState?.priority ? "y" : "o"}`} aria-pressed={!!activeState?.priority} onClick={() => void saveState(active.key, { priority: !activeState?.priority })}><Ico n="star" size={15} />Priority</button><button type="button" className={`fx-chip ${activeState?.followUp ? "y" : "o"}`} aria-pressed={!!activeState?.followUp} onClick={() => void saveState(active.key, { followUp: !activeState?.followUp })}><Ico n="flag" size={15} />Follow up</button></div>
            <h4>Labels</h4><div className="flex flex-wrap gap-2">{LABELS.map((l) => { const on = !!activeState?.labels?.includes(l), cur = activeState?.labels ?? []; return <button key={l} type="button" className={`fx-chip ${on ? "y" : "o"}`} aria-pressed={on} onClick={() => void saveState(active.key, { labels: on ? cur.filter((x) => x !== l) : [...cur, l] })}>{l}</button>; })}</div>
            <h4>Team note</h4><textarea className="fx-in" rows={4} value={noteDraft} placeholder="Asked for the price list. Call back on Monday." onChange={(e) => setNoteDraft(e.target.value)} /><p className="fx-s fx-g mb-3 mt-1">Only the team sees this</p>
            <button type="button" className="fx-btn k sm" disabled={(activeState?.note ?? "") === noteDraft.trim()} onClick={() => void saveState(active.key, { note: noteDraft.trim() || null })}>Save note</button>
          </aside></>}
        </>}
      </section>
    </div>
  );
}
