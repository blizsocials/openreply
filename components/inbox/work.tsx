"use client";

/** What every inbox shares: the team's work on a chat, the buttons above it and the reply box below it. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Ico, Who } from "@/components/inbox/parts";
import { SavedReplies } from "@/components/inbox/saved";
import { HEATS, heatOf, otherLabels, reminders, withHeat, type Heat, type Saved, type State } from "@/components/inbox/types";

const EMOJIS = ["🙏", "❤️", "😊", "😂", "🔥", "👏", "🎉", "✨", "👍", "🤗", "💛", "📩"];
export type Mate = { id: string; name: string };

/** Notes, labels, done, reminders and saved replies, shared by the whole team. */
export function useWork(say: (t: string) => void) {
  const [states, setStates] = useState<Record<string, State>>({});
  const [team, setTeam] = useState<Mate[]>([]);
  const [me, setMe] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const tell = useRef(say);
  useEffect(() => { tell.current = say; });
  const refresh = useCallback(() => fetch("/api/inbox/state", { cache: "no-store" }).then((r) => r.json()).then((p) => { if (!p.success) return; setMe(p.data.me); setTeam(p.data.team); setStates(Object.fromEntries((p.data.states as State[]).map((s) => [s.key, s]))); }).catch(() => undefined), []);
  useEffect(() => { queueMicrotask(() => void refresh()); fetch("/api/inbox/replies").then((r) => r.json()).then((p) => p.success && setSaved(p.data)).catch(() => undefined); }, [refresh]);
  const local = (key: string, patch: Partial<State>) => setStates((s) => ({ ...s, [key]: { ...(s[key] ?? { key, assigneeId: null, priority: false, followUp: false, note: null, labels: [] }), ...patch } }));
  async function save(key: string, patch: Partial<State>) {
    const was = states[key];
    local(key, patch);
    const ok = await fetch("/api/inbox/state", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, ...patch }) }).then((r) => r.ok).catch(() => false);
    if (!ok) { setStates((s) => { const n = { ...s }; if (was) n[key] = was; else delete n[key]; return n; }); tell.current("That did not save. Check the internet and try again."); }
  }
  const snoozed = (key: string, now: number) => { const r = states[key]?.remindAt; return !!r && Date.parse(r) > now; };
  const back = (key: string, now: number) => { const r = states[key]?.remindAt; return !!r && Date.parse(r) <= now; };
  const done = (key: string, time: string | null) => { const d = states[key]?.doneAt; return !!d && (!time || Date.parse(d) >= Date.parse(time)); };
  return { states, team, me, saved, setSaved, save, local, refresh, snoozed, back, done };
}

export function Actions({ st, team, me, isLead, now, stops, save, onLead, onDone, onRemind }: { st?: State; team: Mate[]; me: string; isLead?: boolean; now: number; /** "Instagram stops replies in 5 hours", when that matters. */ stops: string; save: (p: Partial<State>) => void; /** Left out where a lead belongs to one comment, not the whole post. */ onLead?: () => void; onDone: () => void; onRemind: (iso: string, when: string) => void }) {
  const [open, setOpen] = useState(false);
  const heat = heatOf(st);
  const go = (iso: string, when: string) => { setOpen(false); onRemind(iso, when); };
  return <>
    <span className={`fx-pick soft ib-give${st?.assigneeId ? " on" : ""}`}><Ico n="person" size={16} /><span>{team.find((m) => m.id === st?.assigneeId)?.name.split(" ")[0] ?? "Give to"}</span><select aria-label="Give this to" value={st?.assigneeId ?? ""} onChange={(e) => save({ assigneeId: e.target.value || null })}><option value="">Nobody</option>{team.map((m) => <option key={m.id} value={m.id}>{m.id === me ? `${m.name} (me)` : m.name}</option>)}</select></span>
    {onLead && <span className={`fx-pick soft ib-heat ${heat?.toLowerCase() ?? ""}`}><i aria-hidden /><span>{heat ?? "Rate"}</span><select aria-label="How ready are they to buy" title="How ready are they to buy" value={heat ?? ""} onChange={(e) => save({ labels: withHeat(st?.labels, (e.target.value || null) as Heat | null) })}><option value="">Not rated</option>{HEATS.map(([h, t]) => <option key={h} value={h}>{h}: {t.toLowerCase()}</option>)}</select></span>}
    {onLead && <button type="button" className={`ib-act${isLead ? " on" : ""}`} onClick={onLead} title={isLead ? "Saved as a lead" : "Save as a lead"}><Ico n={isLead ? "check" : "lead"} size={17} /><span>{isLead ? "Lead" : "Save lead"}</span></button>}
    <span className="relative"><button type="button" className={`ib-ico${st?.remindAt ? " on" : ""}`} aria-label="Remind me later" title="Remind me later" aria-expanded={open} onClick={() => setOpen(!open)}><Ico n="clock" /></button>
      {open && <><div className="fixed inset-0 z-20" onClick={() => setOpen(false)} /><div className="ib-pop ib-remind right-0 top-full mt-2" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}><b>Bring this back</b>{reminders(now).map(([t, iso, when]) => <button key={t} type="button" onClick={() => go(iso, when)}><span>{t}</span><span className="fx-s fx-g">{when}</span></button>)}<label className="top">Another time<input type="datetime-local" onChange={(e) => { const ms = Date.parse(`${e.target.value}:00+01:00`); if (ms > Date.now()) go(new Date(ms).toISOString(), "then"); }} /></label>{stops && <p className="fx-s fx-g">{stops}, so answer before then if you can.</p>}{st?.remindAt && <button type="button" onClick={() => { save({ remindAt: null }); setOpen(false); }}>Cancel the reminder</button>}</div></>}</span>
    <button type="button" className="ib-act done" onClick={onDone} title="Done, no answer needed (E)"><Ico n="check" size={17} /><span>Done</span></button>
  </>;
}

/** The small line under a chat in the list: what is urgent, whose it is, and the team's marks. */
export function Tags({ st, left, who = "", snoozed, team }: { st?: State; /** Hours left, only when it is getting close. */ left: number | null; who?: string; snoozed: boolean; team: Mate[] }) {
  if (left === null && !who && !snoozed && !st?.priority && !st?.followUp && !st?.assigneeId && !st?.labels?.length) return null;
  const heat = heatOf(st);
  return <span className="c">{heat && <span className={`heat ${heat.toLowerCase()}`}>{heat}</span>}{left !== null && <span className="hot"><Ico n="clock" size={12} />{left < 1 ? "Under an hour left" : `${Math.round(left)}h left`}</span>}{who && <span className="for">{who}</span>}{snoozed && <span>{new Date(st!.remindAt!).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true })}</span>}{st?.priority && <span>Priority</span>}{st?.followUp && <span>Follow up</span>}{otherLabels(st?.labels).map((l) => <span key={l}>{l}</span>)}{st?.assigneeId && <span><Ico n="person" size={12} />{team.find((m) => m.id === st.assigneeId)?.name.split(" ")[0] ?? "Given"}</span>}</span>;
}

export const NextUp = ({ name, preview, onClick }: { name: string; preview: string; onClick: () => void }) => <button type="button" className="ib-next" onClick={onClick}><span className="fx-s">Next</span><Who name={name} size={28} /><b>{name}</b><span className="fx-s min-w-0 flex-1 truncate">{preview}</span><Ico n="send" size={17} /></button>;

type AiContext = { account: string | null; channel: string; kind: "dm" | "comment"; last: string; history: { fromMe: boolean; text: string }[] };

/** The reply box. Mount it with the chat as its key, so nothing carries over to another person. */
export function Composer({ draft, setDraft, where, to, person, isPublic, left, client, clientName, saved, setSaved, ai, onSend }: {
  draft: string; setDraft: (v: string | ((was: string) => string)) => void; where: string; to: string; /** Their first name, when we know it. */ person: string; isPublic?: boolean; left: number | null;
  client: string; clientName: string; saved: Saved[]; setSaved: (l: Saved[]) => void; ai: AiContext; /** Returns what went wrong, or nothing. */ onSend: (text: string) => Promise<string | void>;
}) {
  const [pop, setPop] = useState<"" | "emoji" | "saved">("");
  const [ideas, setIdeas] = useState<string[] | "loading" | null>(null);
  const [busy, setBusy] = useState<"" | "send" | "tidy">("");
  const [err, setErr] = useState("");
  const writer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (window.matchMedia("(pointer:fine)").matches) writer.current?.focus(); }, []);
  const slash = draft.startsWith("/") && !draft.includes("\n") && draft.length < 30 ? draft.slice(1) : null;
  const focus = () => requestAnimationFrame(() => writer.current?.focus());
  const putIn = (text: string) => { setDraft((d) => (d.startsWith("/") || !d.trim() ? text : `${d.trimEnd()} ${text}`)); setPop(""); focus(); };
  const ask = (body: object) => fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ error: "" }));
  const send = async () => { const text = draft.trim(); if (!text || busy || slash !== null) return; setBusy("send"); setErr(""); const wrong = await onSend(text); setBusy(""); if (wrong) setErr(wrong); };
  const suggest = async () => {
    setPop(""); setErr(""); setIdeas("loading");
    const p = await ask({ tool: "reply", instagramAccountId: ai.account, message: ai.last, kind: ai.kind, channel: ai.channel, history: ai.history.slice(-10) });
    const list = p.success ? ((p.data.replies ?? []) as string[]).filter(Boolean).slice(0, 3) : [];
    setIdeas(list.length ? list : null);
    if (!list.length) setErr(p.error || "No idea right now. Try again in a minute.");
  };
  const tidy = async () => {
    const was = draft; setBusy("tidy"); setErr("");
    const p = await ask({ tool: "polish", text: was });
    setBusy("");
    const better = typeof p.data?.text === "string" ? p.data.text.trim() : "";
    // If they kept typing meanwhile, their words win.
    if (better) setDraft((d) => (d === was ? better : d)); else setErr(p.error || "That did not work. Try again in a minute.");
  };
  return <div className="ib-write" onKeyDown={(e) => { if (e.key === "Escape" && pop) { e.stopPropagation(); setPop(""); } }}>
    {pop === "emoji" && <div className="ib-pop bottom-full left-0 mb-2 grid grid-cols-6 gap-1">{EMOJIS.map((e) => <button key={e} type="button" className="text-xl" aria-label={`Add ${e}`} onClick={() => { setDraft((d) => d + e); setPop(""); focus(); }}>{e}</button>)}</div>}
    {(pop === "saved" || slash !== null) && <SavedReplies all={saved} setAll={setSaved} client={client} clientName={clientName} name={person} draft={slash === null ? draft : ""} find={pop === "saved" ? null : slash} pick={putIn} close={() => { setPop(""); if (slash !== null) setDraft(""); }} />}
    {Array.isArray(ideas) && <div className="ib-ideas"><p className="fx-s fx-g"><span>Tap one, then check it before sending</span><button type="button" aria-label="Close ideas" onClick={() => setIdeas(null)}><Ico n="x" size={15} /></button></p>{ideas.map((r, i) => <button key={i} type="button" onClick={() => { setDraft(r); setIdeas(null); focus(); }}>{r}</button>)}</div>}
    {err && <p className="ib-err" role="alert">{err}</p>}
    <div className="ib-box">
      <textarea ref={writer} value={draft} rows={2} maxLength={where === "WhatsApp" ? 4000 : 1000} aria-label={`Reply on ${where}`} placeholder={isPublic ? "Write a public reply, or / for saved ones" : `Reply to ${person || to}, or / for saved ones`} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return; if (slash !== null) { e.preventDefault(); (e.currentTarget.closest(".ib-write")?.querySelector(".ib-saved .list button") as HTMLButtonElement | null)?.click(); return; } if (window.matchMedia("(pointer:fine)").matches) { e.preventDefault(); void send(); } }} />
      <div><button type="button" className="ib-ico" aria-label="Emoji" title="Emoji" aria-expanded={pop === "emoji"} onClick={() => setPop(pop === "emoji" ? "" : "emoji")}><Ico n="smile" /></button><button type="button" className="ib-ico" aria-label="Saved replies" title="Saved replies, or type /" aria-expanded={pop === "saved"} onClick={() => setPop(pop === "saved" ? "" : "saved")}><Ico n="saved" /></button>
        {draft.trim() && slash === null ? <button type="button" className="ib-idea" disabled={!!busy} onClick={() => void tidy()}><Ico n="spark" size={16} />{busy === "tidy" ? "Tidying" : "Tidy"}</button> : <button type="button" className="ib-idea" disabled={ideas === "loading"} onClick={() => void suggest()}><Ico n="spark" size={16} />{ideas === "loading" ? "Thinking" : "Suggest"}</button>}
        <span className="fx-sp" />{isPublic ? <span className="left pub">Everyone sees this</span> : left !== null && left > 0 && <span className={`left${left < 4 ? " hot" : ""}`}>{left < 1 ? "Under an hour left" : `${Math.round(left)}h left`}</span>}
        <button type="button" className="fx-btn sm ib-send" disabled={!!busy || !draft.trim() || slash !== null} onClick={() => void send()}>{busy === "send" ? "Sending" : "Send"}</button></div>
    </div></div>;
}
