"use client";

/** Beside the chat: who this is, saving them as a lead, labels and the team note. */
import { useState } from "react";
import { api } from "@/components/flows/ui";
import { Ico, short, Who } from "@/components/inbox/parts";
import { bare, found, HEATS, heatOf, LABELS, otherLabels, withHeat, type Heat, type Contact, type Msg, type State, type Thread } from "@/components/inbox/types";

export type Known = { contact: Contact | null; activity: { id: string; summary: string; at: string }[] };

/** Hot, Warm or Cold. Tapping the chosen one again clears it, where that is allowed. */
function HeatPick({ value, onPick, clear }: { value: Heat | null; onPick: (h: Heat | null) => void; clear?: boolean }) {
  return <div className="ib-heats"><div role="group" aria-label="How ready are they to buy">{HEATS.map(([h, t]) => <button key={h} type="button" title={t} className={h.toLowerCase()} aria-pressed={value === h} onClick={() => onPick(clear && value === h ? null : h)}><i aria-hidden />{h}</button>)}</div><p className="fx-s fx-g">{HEATS.find(([h]) => h === value)?.[1] ?? "Not rated yet"}</p></div>;
}

export function Lead({ t, st, messages, known, onSaved, close }: { t: Thread; st?: State; messages: Msg[]; known: Known | null; onSaved: (c: Contact, labels: string[], board: boolean | null) => void; close: () => void }) {
  const c = known?.contact, theirs = messages.filter((m) => !m.fromMe).map((m) => m.text), seen = found(t.kind === "comment" ? [t.preview] : theirs);
  const [name, setName] = useState(c?.name && c.name !== bare(t.name) ? c.name : t.platform !== "ig" && t.name !== "A LinkedIn member" && t.name !== "TikTok user" && !/^\+?\d+$/.test(t.name) ? bare(t.name) : "");
  const [phone, setPhone] = useState(c?.phone ?? (t.platform === "wa" ? `+${t.contactId}` : seen.phone));
  const [email, setEmail] = useState(c?.email ?? seen.email);
  const [wants, setWants] = useState(() => (t.kind === "comment" ? t.preview : [...theirs].reverse().find((x) => x.trim().split(/\s+/).length > 3) ?? "").slice(0, 300));
  const [heat, setHeat] = useState<Heat>(heatOf(st) ?? HEATS.find(([h]) => c?.tags.includes(`${h.toLowerCase()} lead`))?.[0] ?? "Warm");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ contact: Contact; labels: string[]; board: boolean | null }>("/api/inbox/lead", { body: { key: t.key, client: t.account, platform: t.platform, kind: t.kind, contactId: t.contactId || null, username: bare(t.name), name, phone, email, wants, heat } });
      onSaved(r.contact, r.labels, r.board);
    } catch (e) { setErr(e instanceof Error ? e.message : "Not saved. Try again."); } finally { setBusy(false); }
  };
  return <form className="ib-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <h3>{c?.tags.includes("lead") ? "Update this lead" : "Save as a lead"}</h3>
    {t.platform !== "wa" && (seen.phone || seen.email) && !c && <p className="fx-s fx-g">We picked up their {seen.phone && seen.email ? "phone and email" : seen.phone ? "phone number" : "email"} from the chat.</p>}
    <label>Name<input className="fx-in" value={name} placeholder={bare(t.name)} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>
    <label>Phone or WhatsApp<input className="fx-in" type="tel" value={phone} placeholder="080" onChange={(e) => setPhone(e.target.value)} /></label>
    <label>Email<input className="fx-in" type="email" value={email} placeholder="If they gave one" onChange={(e) => setEmail(e.target.value)} /></label>
    <label>What they want<textarea className="fx-in" rows={3} maxLength={600} value={wants} onChange={(e) => setWants(e.target.value)} /></label>
    <HeatPick value={heat} onPick={(h) => h && setHeat(h)} />
    {err && <p className="ib-err" role="alert">{err}</p>}
    <div className="flex gap-2"><button type="submit" className="fx-btn flex-1" disabled={busy}>{busy ? "Saving" : "Save lead"}</button><button type="button" className="fx-btn w" onClick={close}>Cancel</button></div>
  </form>;
}

export function About({ t, st, known, client, now, team, me, onLead, save }: { t: Thread; st?: State; known: Known | null; client: string; now: number; team: { id: string; name: string }[]; me: string; onLead: () => void; save: (p: Partial<State>) => void }) {
  const [note, setNote] = useState(st?.note ?? "");
  const c = known?.contact, lead = c?.tags.includes("lead"), labels = st?.labels ?? [];
  return <>
    <Who name={t.name} size={68} /><h3>{c?.name && c.name !== bare(t.name) ? c.name : bare(t.name)}</h3>
    <p className="fx-s fx-g">Talking to {t.platform === "ig" || t.platform === "fb" ? `@${client}` : client}</p>
    {t.platform === "wa" && <a className="fx-s ib-prof" href={`tel:+${t.contactId}`}>+{t.contactId}</a>}
    {t.platform === "ig" && <a className="fx-s ib-prof" href={`https://instagram.com/${encodeURIComponent(bare(t.name))}`} target="_blank" rel="noopener noreferrer"><Ico n="out" size={14} />See their profile</a>}
    {lead ? <div className="ib-lead"><b>Lead</b>
      {c!.phone && <div><a href={`tel:${c!.phone}`}>{c!.phone}</a><a className="fx-chip o" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${c!.phone.replace(/\D/g, "")}`}>WhatsApp</a></div>}
      {c!.email && <div><a href={`mailto:${c!.email}`}>{c!.email}</a></div>}
      {c!.notes && <p>{c!.notes.slice(0, 260)}</p>}
      <div><button type="button" className="fx-link fx-s" onClick={onLead}>Change</button><a className="fx-link fx-s" href={`/contacts?q=${encodeURIComponent(c!.phone ?? c!.email ?? c!.name)}`}>Open in Contacts</a></div></div>
      : <button type="button" className="fx-btn mt-4 w-full" onClick={onLead}><Ico n="lead" size={17} />Save as a lead</button>}
    <h4>How ready are they?</h4><HeatPick value={heatOf(st)} clear onPick={(h) => save({ labels: withHeat(st?.labels, h) })} />
    <div className="ib-marks"><button type="button" className={`fx-chip ${st?.priority ? "y" : "o"}`} aria-pressed={!!st?.priority} onClick={() => save({ priority: !st?.priority })}><Ico n="star" size={15} />Priority</button><button type="button" className={`fx-chip ${st?.followUp ? "y" : "o"}`} aria-pressed={!!st?.followUp} onClick={() => save({ followUp: !st?.followUp })}><Ico n="flag" size={15} />Follow up</button></div>
    <h4>Given to</h4><select className="fx-in" aria-label="Given to" value={st?.assigneeId ?? ""} onChange={(e) => save({ assigneeId: e.target.value || null })}><option value="">Nobody</option>{team.map((m) => <option key={m.id} value={m.id}>{m.id === me ? `${m.name} (me)` : m.name}</option>)}</select>
    <h4>Labels</h4><div className="flex flex-wrap gap-2">{LABELS.map((l) => { const on = labels.includes(l); return <button key={l} type="button" className={`fx-chip ${on ? "y" : "o"}`} aria-pressed={on} onClick={() => save({ labels: on ? labels.filter((x) => x !== l) : withHeat([...otherLabels(labels), l].slice(-6), heatOf(st)) })}>{l}</button>; })}</div>
    <h4>Team note</h4><textarea className="fx-in" rows={3} value={note} maxLength={2000} placeholder="Asked for the price list. Call back on Monday." onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note.trim() !== (st?.note ?? "")) save({ note: note.trim() || null }); }} /><p className="fx-s fx-g mt-1">Only the team sees this. It saves by itself.</p>
    {!!known?.activity.length && <><h4>Before today</h4><ul className="ib-past">{known.activity.map((a) => <li key={a.id}><p>{a.summary}</p><time>{short(a.at, now)}</time></li>)}</ul></>}
  </>;
}
