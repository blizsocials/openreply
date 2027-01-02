"use client";

import { useState } from "react";
import { api } from "@/components/growth/ui";
import { Btn, field, Switcher, Window } from "@/components/studio/kit";
import { Pick, type Client } from "./shared";

type Way = "one" | "file" | "pull";
/** The three ways somebody gets in here: typed, from a spreadsheet, or brought in from Instagram and lead forms. */
export function AddPeople({ clients, client, onClose, onDone }: { clients: Client[]; client: string; onClose: () => void; onDone: (text: string) => void }) {
  const [way, setWay] = useState<Way>("one"), [who, setWho] = useState(client), [busy, setBusy] = useState(""), [bad, setBad] = useState("");
  const [f, setF] = useState({ name: "", phone: "", email: "", instagramUsername: "", tags: "" }), [wa, setWa] = useState(false), [mail, setMail] = useState(false), [where, setWhere] = useState(""), [file, setFile] = useState<File | null>(null);
  const run = async (say: string, go: () => Promise<string>) => { setBusy(say); setBad(""); try { onDone(await go()); } catch (e) { setBad(e instanceof Error ? e.message : "That did not work. Try again."); setBusy(""); } };
  const tags = f.tags.split(",").map((t) => t.trim()).filter(Boolean);
  const saveOne = () => run("Saving", async () => { await api("/api/contacts", { ...f, tags, instagramAccountId: who, emailConsent: mail, whatsappOptIn: wa }); return `${f.name.trim() || f.phone || f.email} is saved.`; });
  const saveFile = () => run("Bringing them in", async () => { const r = await api<{ imported: number }>("/api/contacts/import", { csv: await file!.text(), instagramAccountId: who, tags, emailConsent: mail, consentSource: where, whatsappOptIn: wa }); return `${r.imported.toLocaleString("en-NG")} ${r.imported === 1 ? "person is" : "people are"} in.`; });
  const own = <label className="grid gap-1.5 text-[14px] font-medium">Whose customer?<Pick label="Client" value={who} onChange={setWho}><option value="">No client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.label ?? c.username}</option>)}</Pick></label>;
  const agreed = (they: string) => <fieldset className="grid gap-2"><legend className="mb-1 text-[14px] font-medium">{they} agreed to</legend>{([["WhatsApp messages", wa, setWa], ["Emails", mail, setMail]] as const).map(([l, v, set]) => <label key={l} className="flex min-h-[36px] cursor-pointer items-center gap-3 text-[14.5px]"><input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} className="h-5 w-5 accent-black" />{l}</label>)}<p className="text-[13px] leading-snug text-[#666]">Only when they truly said yes. The law asks for it, and it keeps emails out of spam.</p></fieldset>;
  return <Window title="Add people" onClose={onClose} foot={way === "one" ? <><Btn onClick={onClose}>Cancel</Btn><Btn skin="yellow" busy={busy} disabled={!f.name.trim() && !f.phone.trim() && !f.email.trim()} onClick={() => void saveOne()}>Save</Btn></> : way === "file" ? <><Btn onClick={onClose}>Cancel</Btn><Btn skin="yellow" busy={busy} disabled={!file || (mail && where.trim().length < 4)} onClick={() => void saveFile()}>Bring them in</Btn></> : undefined}>
    <Switcher wide label="How to add" value={way} onChange={(w) => { setWay(w); setBad(""); }} items={[["one", "One person"], ["file", "Spreadsheet"], ["pull", "Bring in"]] as const} />
    {bad && <p role="alert" className="mt-4 rounded-xl bg-[#FDECEA] px-4 py-3 text-[14px] font-medium text-[#8A1C1C]">{bad}</p>}
    {way === "one" && <div className="mt-5 grid gap-3">
      <input aria-label="Name" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} />
      <input aria-label="Phone or WhatsApp" inputMode="tel" placeholder="Phone or WhatsApp" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={field} />
      <div className="grid gap-3 sm:grid-cols-2"><input aria-label="Email" type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={field} /><input aria-label="Instagram username" autoCapitalize="none" placeholder="Instagram username" value={f.instagramUsername} onChange={(e) => setF({ ...f, instagramUsername: e.target.value.replace(/^@/, "") })} className={field} /></div>
      <input aria-label="Tags" placeholder="Tags, with commas between" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} className={field} />
      {own}{agreed("They")}</div>}
    {way === "file" && <div className="mt-5 grid gap-4">
      <label className="flex min-h-[112px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#CFCFCF] px-4 text-center hover:border-[#0E0E0E] focus-within:border-[#0E0E0E]"><b className="break-all text-[15.5px] font-semibold">{file ? file.name : "Choose a CSV file"}</b><span className="mt-1 text-[13.5px] leading-snug text-[#666]">{file ? "Tap to choose another" : "From Excel or Google Sheets, save as CSV"}</span><input type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="sr-only" /></label>
      <p className="text-[14px] leading-relaxed text-[#555]">First row: name, phone, email, instagram, tags. Leave out what you do not have. Somebody already here is updated, never doubled.</p>
      {own}<input aria-label="Tags for everyone in this file" placeholder="Tags for everyone in this file" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} className={field} />
      {agreed("Everybody in it")}{mail && <input aria-label="Where did they agree to emails?" placeholder="Where did they agree? Website form, event register" value={where} onChange={(e) => setWhere(e.target.value)} className={field} />}</div>}
    {way === "pull" && <ul className="mt-5 grid gap-3">{([
      ["Instagram automations", "Everybody your comment replies have messaged.", "Looking", async () => { const r = await api<{ added: number }>("/api/contacts/sync", {}); return r.added ? `${r.added} conversations brought in.` : "Everybody from your automations is already here."; }],
      ["Facebook and Instagram lead forms", "Everybody who filled a form on any Page. New ones also arrive by themselves.", "Checking the forms", async () => { const r = await api<{ pages: number; forms: number; added: number }>("/api/leads", {}); return r.added ? `${r.added} new ${r.added === 1 ? "lead" : "leads"} from ${r.forms} forms on ${r.pages} Pages.` : `Nothing new. ${r.forms} forms on ${r.pages} Pages checked.`; }],
    ] as const).map(([t, about, say, go]) => <li key={t} className="rounded-2xl border border-[#E3E3E3] p-5"><b className="text-[16px] font-semibold">{t}</b><p className="mt-1 text-[14px] leading-relaxed text-[#555]">{about}</p><Btn skin="black" className="mt-3" busy={busy === say ? say : false} disabled={!!busy} onClick={() => void run(say, go)}>Bring them in</Btn></li>)}</ul>}
  </Window>;
}
