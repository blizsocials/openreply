"use client";

import { useState } from "react";
import { api } from "@/components/growth/ui";
import { ago, Btn, field, Grow, Icon, useFast } from "@/components/studio/kit";
import { answersOf, cameFrom, showName, showPhone, tagKind, tagName, withStage } from "@/lib/growth/people";
import { Glyph, Stage, waLink, type Person } from "./shared";

type Activity = { id: string; kind: string; summary: string; at: string };
const big = "flex h-[58px] flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[13px] font-medium transition-colors";

const first = (q: string) => (/company|business name|^state|^city|date/i.test(q) ? 0 : 1);
/** One person: reach them, sort them, and everything they have said to this client. */
export function PersonCard({ id, client, onChanged, onGone }: { id: string; client: string; onChanged: (p: Person) => void; onGone: () => void }) {
  const { data, error, reload, put } = useFast<{ contact: Person; activity: Activity[] }>(`/api/contacts/${id}`);
  const [edit, setEdit] = useState<{ name: string; phone: string; email: string } | null>(null), [tag, setTag] = useState(""), [notes, setNotes] = useState<string | null>(null), [bad, setBad] = useState(""), [sure, setSure] = useState(false), [busy, setBusy] = useState(""), [now] = useState(() => Date.now());
  const c = data?.contact;
  if (!c) return error ? <p role="alert" className="text-[14.5px] text-[#8A1C1C]">{error}</p> : <div className="grid animate-pulse gap-4" aria-label="Loading"><div className="h-7 w-2/3 rounded-lg bg-[#EFEFEF]" /><div className="h-[58px] rounded-xl bg-[#EFEFEF]" /><div className="h-40 rounded-xl bg-[#F3F3F3]" /></div>;
  const save = async (patch: Partial<Person>, what: string) => {
    const before = c; setBad(""); put((d) => ({ ...d, contact: { ...d.contact, ...patch } })); onChanged({ ...c, ...patch });
    try { const r = await api<Person>(`/api/contacts/${id}`, patch, "PATCH"); put((d) => ({ ...d, contact: r })); onChanged(r); return true; }
    catch (e) { put((d) => ({ ...d, contact: before })); onChanged(before); setBad(`${what} was not saved. ${e instanceof Error ? e.message : ""}`); return false; }
  };
  const name = showName(c), form = data.activity.map((a) => answersOf(a.summary)).find((a) => a.length)?.sort((a, b) => first(a.q) - first(b.q)), own = c.tags.filter((t) => ["own", "form", "auto"].includes(tagKind(t)));
  const addTag = () => { const t = tag.trim(); if (t && !c.tags.includes(t)) void save({ tags: [...c.tags, t] }, "That tag"); setTag(""); };
  return <div className="text-[14.5px]">
    <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><h2 className="break-words text-[22px] font-semibold leading-tight tracking-[-.02em]">{name}</h2><p className="mt-1 text-[14px] leading-snug text-[#666]">{client ? `${client}. ` : ""}{cameFrom(c.source, c.tags)}, {ago(c.createdAt, now)}</p></div><Stage tags={c.tags} name={name} onPick={(s) => void save({ tags: withStage(c.tags, s) }, "That")} /></div>
    <div className="mt-4 flex gap-2">
      {c.phone && <a href={waLink(c.phone)} target="_blank" rel="noopener noreferrer" className={`${big} bg-[#FFD701] !font-semibold hover:bg-[#F5CE00]`}><Glyph n="wa" />WhatsApp</a>}
      {c.phone && <a href={`tel:${c.phone}`} className={`${big} bg-[#F3F3F3] hover:bg-[#E9E9E9]`}><Glyph n="call" />Call</a>}
      {c.email && <a href={`mailto:${c.email}`} className={`${big} bg-[#F3F3F3] hover:bg-[#E9E9E9]`}><Glyph n="mail" />Email</a>}
      {c.instagramUsername && <a href={`https://instagram.com/${encodeURIComponent(c.instagramUsername)}`} target="_blank" rel="noopener noreferrer" className={`${big} bg-[#F3F3F3] hover:bg-[#E9E9E9]`}><Glyph n="ig" />Instagram</a>}
    </div>
    {bad && <p role="alert" className="mt-3 rounded-xl bg-[#FDECEA] px-4 py-3 font-medium text-[#8A1C1C]">{bad}</p>}
    {form && <dl className="mt-4 grid gap-3 rounded-2xl bg-[#0E0E0E] px-5 py-4 text-white">{form.map((a) => <div key={a.q}><dt className="text-[13px] leading-snug text-white/65">{a.q}</dt><dd className="mt-0.5 break-words text-[16px] font-medium leading-snug">{a.a}</dd></div>)}</dl>}
    <label className="mt-5 block"><b className="text-[15px] font-semibold">Team notes</b><Grow value={notes ?? c.notes} onChange={setNotes} onDone={() => { if (notes != null && notes !== c.notes) void save({ notes }, "The note"); }} placeholder="What do they want? Budget? Best time to call?" className={`${field} mt-2 min-h-[76px]`} /></label>

    <div className="mt-6 flex items-center justify-between"><b className="text-[15px] font-semibold">Details</b><button type="button" onClick={() => setEdit(edit ? null : { name: c.name, phone: c.phone ?? "", email: c.email ?? "" })} className="h-9 text-[14px] font-medium underline underline-offset-4">{edit ? "Cancel" : "Change"}</button></div>
    {edit ? <form className="mt-1 grid gap-2" onSubmit={(e) => { e.preventDefault(); void save({ name: edit.name.trim(), phone: edit.phone, email: edit.email }, "The details").then((done) => done && setEdit(null)); }}>
      <input aria-label="Name" placeholder="Name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={field} /><input aria-label="Phone" inputMode="tel" placeholder="Phone" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} className={field} /><input aria-label="Email" type="email" placeholder="Email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} className={field} />
      <button className="h-11 rounded-xl bg-[#0E0E0E] text-[14px] font-medium text-white">Save details</button></form>
      : <dl className="mt-1 grid gap-2">{([["Phone", c.phone && showPhone(c.phone)], ["Email", c.email], ["Instagram", c.instagramUsername && `@${c.instagramUsername}`]] as const).map(([k, v]) => <div key={k} className="flex gap-3"><dt className="w-20 shrink-0 text-[#666]">{k}</dt><dd className="min-w-0 break-words">{v || <span className="text-[#8A8A8A]">Not known</span>}</dd></div>)}</dl>}
    <div className="mt-3 grid gap-1">
      <Agree on={c.whatsappOptIn} onChange={(v) => void save({ whatsappOptIn: v }, "That")}>Agreed to WhatsApp messages</Agree>
      {c.email && <Agree on={c.emailStatus === "subscribed"} onChange={(v) => void save({ emailStatus: v ? "subscribed" : "unsubscribed" }, "That")}>Agreed to emails{c.emailStatus === "unsubscribed" ? " (they unsubscribed)" : ""}</Agree>}
    </div>

    <b className="mt-6 block text-[15px] font-semibold">Tags</b>
    <div className="mt-2 flex flex-wrap gap-2">{own.map((t) => <span key={t} className="inline-flex h-9 max-w-full items-center rounded-lg bg-[#F1F1F1] pl-3 text-[13.5px]"><span className="truncate">{tagName(t)}</span><button type="button" aria-label={`Remove ${tagName(t)}`} onClick={() => void save({ tags: c.tags.filter((x) => x !== t) }, "That")} className="flex h-9 w-9 shrink-0 items-center justify-center text-[#777] hover:text-black"><Icon n="close" size={13} /></button></span>)}
      {!c.tags.includes("VIP") && <button type="button" onClick={() => void save({ tags: [...c.tags, "VIP"] }, "That tag")} className="h-9 rounded-lg border border-dashed border-[#BDBDBD] px-3 text-[13.5px] hover:border-[#0E0E0E]">VIP</button>}
      <form onSubmit={(e) => { e.preventDefault(); addTag(); }} className="flex min-w-[150px] flex-1"><input aria-label="Add a tag" value={tag} maxLength={40} enterKeyHint="done" onChange={(e) => setTag(e.target.value)} onBlur={addTag} placeholder="Add a tag" className="h-9 w-full rounded-lg border border-[#D6D6D6] px-3 text-[14px] outline-none focus:border-[#0E0E0E]" /></form></div>

    <b className="mt-6 block text-[15px] font-semibold">What has happened</b>
    {data.activity.length ? <ol className="mt-2 border-l border-[#DDD] pl-4">{data.activity.map((a) => <li key={a.id} className="relative pb-4 before:absolute before:-left-[20px] before:top-[7px] before:h-[7px] before:w-[7px] before:rounded-full before:bg-[#0E0E0E]"><p className="break-words leading-snug">{answersOf(a.summary).length ? a.summary.slice(0, a.summary.search(/\. [^.;]{2,200}?: /)).replace(/ \(ad: .*$/, "") : a.summary}</p><time className="text-[13px] text-[#777]">{new Date(a.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })}</time></li>)}</ol> : <p className="mt-2 text-[#666]">Nothing yet.</p>}

    <div className="mt-4 border-t border-[#EEE] pt-4">{sure ? <div className="rounded-2xl bg-[#FDECEA] p-4"><p className="font-medium text-[#8A1C1C]">Delete {name} and everything above? It cannot be brought back.</p><div className="mt-3 flex gap-2"><Btn busy={busy} onClick={async () => { setBusy("Deleting"); try { await api(`/api/contacts/${id}`, undefined, "DELETE"); onGone(); } catch (e) { setBad(e instanceof Error ? e.message : "Not deleted."); setBusy(""); setSure(false); reload(); } }} className="!border-[#8A1C1C] !text-[#8A1C1C]">Yes, delete</Btn><Btn skin="black" onClick={() => setSure(false)}>Keep them</Btn></div></div> : <button type="button" onClick={() => setSure(true)} className="h-9 text-[14px] text-[#8A1C1C] underline underline-offset-4">Delete this contact</button>}</div>
  </div>;
}
const Agree = ({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) => <label className="flex min-h-[40px] cursor-pointer items-center gap-3"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" /><span aria-hidden className={`flex h-[22px] w-[38px] shrink-0 rounded-full p-[3px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-black peer-focus-visible:ring-offset-2 ${on ? "bg-[#0E0E0E]" : "bg-[#CFCFCF]"}`}><span className={`h-4 w-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} /></span>{children}</label>;
