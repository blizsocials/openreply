"use client";

import { useState } from "react";
import { BRAIN_PARTS, brainGaps, MAKES, type Brain } from "@/lib/studio/types";
import { Btn, field, Icon, Say, send, Spin } from "./kit";

/** What we know about a client. Everything the studio writes comes from here, so gaps are shown with what filling them gains. */

const LISTS: { id: keyof Brain; label: string; hint: string }[] = [
  { id: "offers", label: "What they sell", hint: "One on each line, with the price if it is public" },
  { id: "problems", label: "What their customers struggle with", hint: "In the customer's own words" },
  { id: "objections", label: "Why people hesitate", hint: "What they say before they pay" },
  { id: "proof", label: "Real proof", hint: "Only true things: numbers, years, awards, named customers who agreed" },
  { id: "pillars", label: "What they talk about", hint: "Three to five subjects" },
  { id: "phrases", label: "Words they really use", hint: "" },
  { id: "dos", label: "Always", hint: "" },
  { id: "donts", label: "Never", hint: "" },
];
const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

export function Brand({ id, label, brain, at, onSaved }: { id: string; label: string; brain: Brain | null; at: string | null; onSaved: () => void }) {
  const [b, setB] = useState<Brain>(brain ?? {});
  const [raw, setRaw] = useState<Record<string, string>>(Object.fromEntries([...LISTS.map((l) => l.id), "tone"].map((k) => [k, ((brain?.[k as keyof Brain] as string[] | undefined) ?? []).join("\n")])));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const now: Brain = { ...b, ...Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, lines(v)])) }, gaps = brainGaps(now), dirty = Object.entries(now).some(([k, v]) => JSON.stringify(v ?? "") !== JSON.stringify(brain?.[k as keyof Brain] ?? (Array.isArray(v) ? [] : "")));
  async function go(action: string, body: object, done: string) { setBusy(action); setSay(null); try { await send("/api/studio", { client: id, action, ...body }); setSay({ text: done }); onSaved(); } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(""); } }
  const area = (k: keyof Brain, l: string, hint: string, rows = 3) => <label key={k} className="block text-[14.5px] font-semibold">{l}{hint && <span className="mt-0.5 block text-[13px] font-normal text-[#666]">{hint}</span>}<textarea rows={rows} value={k in raw ? raw[k] : ((b[k] as string | undefined) ?? "")} onChange={(e) => (k in raw ? setRaw({ ...raw, [k]: e.target.value }) : setB({ ...b, [k]: e.target.value }))} className={`${field} mt-2 font-normal`} /></label>;

  return <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
    <div className="grid gap-5">
      <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7"><h2 className="text-[20px] font-semibold">{brain ? `Teach us more about ${label}` : `Tell us about ${label}`}</h2><p className="mt-1 max-w-[64ch] text-[14.5px] leading-relaxed text-[#555]">Write it the way you would say it in a voice note. We read it with their captions and comments, then fill in the page below for you to correct.</p>
        <textarea rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="About the business" placeholder="What they sell and for how much, who buys, what customers complain about, what they are proud of" className={`${field} mt-4`} />
        <div className="mt-3"><Btn skin={brain ? "black" : "yellow"} busy={busy === "learn" && "Reading everything"} disabled={!!busy} onClick={() => void go("learn", { notes }, "Done. Read it through and correct anything that is not true.")}>{brain ? "Read everything again" : "Get to know them"}</Btn></div>
        {busy === "learn" && <p role="status" className="mt-3 flex items-center gap-2.5 text-[14px] text-[#555]"><Spin />Reading their captions and what people write to them. About half a minute.</p>}
        {say && <div className="mt-4"><Say say={say} onClose={() => setSay(null)} /></div>}</section>
      {brain && <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7"><div className="grid gap-x-6 gap-y-6 md:grid-cols-2">{area("summary", "Who they are", "", 4)}{area("audience", "Who buys from them", "One real person, and what is going on in their life", 3)}{LISTS.map((l) => area(l.id, l.label, l.hint, 4))}{area("tone", "How they sound", "A word on each line", 4)}{area("sampleCaption", "A caption exactly in their voice", "", 4)}</div>
        <fieldset className="mt-6"><legend className="text-[14.5px] font-semibold">What we can film</legend><div className="mt-2.5 flex flex-wrap gap-2">{MAKES.map((m) => { const on = (b.makes ?? []).includes(m.id); return <button key={m.id} type="button" aria-pressed={on} onClick={() => setB({ ...b, makes: on ? (b.makes ?? []).filter((x) => x !== m.id) : [...(b.makes ?? []), m.id] })} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-[14px] font-medium ${on ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#D6D6D6] hover:border-[#0E0E0E]"}`}>{on && <Icon n="check" size={15} w={2.4} />}{m.name}</button>; })}</div></fieldset>
        <div className={`-mx-5 -mb-5 mt-6 flex items-center gap-4 rounded-b-[20px] border-t border-[#EEE] bg-white px-5 py-4 sm:-mx-7 sm:-mb-7 sm:px-7 ${dirty ? "sticky bottom-0 max-lg:bottom-[76px]" : ""}`}><Btn skin="yellow" busy={busy === "saveBrain" && "Saving"} disabled={!!busy || !dirty} onClick={() => void go("saveBrain", { brain: now }, "Saved. Everything written from now on uses it.")}>Save</Btn><span className="text-[13.5px] text-[#666]">{dirty ? "Not saved yet" : at ? `Saved ${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : ""}</span></div></section>}
    </div>
    <aside className="rounded-[20px] border border-[#E6E6E6] bg-white p-6 xl:sticky xl:top-0"><p className="text-[40px] font-semibold leading-none tracking-[-.03em] tabular-nums">{gaps.known}<span className="text-[#999]"> of {gaps.of}</span></p><p className="mt-2 text-[14.5px] leading-relaxed text-[#555]">{gaps.missing.length ? "Each gap is something the writing has to guess or leave out." : "We know enough to write as them."}</p>
      <ul className="mt-4 grid gap-3">{BRAIN_PARTS.map((p) => { const has = !gaps.missing.includes(p); return <li key={p.id} className="flex gap-3 text-[14px] leading-snug"><span className={`mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${has ? "bg-[#0E0E0E] text-white" : "border border-[#BBB]"}`}>{has && <Icon n="check" size={12} w={3} />}</span><span><b className="font-medium">{p.label}</b>{!has && <span className="block text-[13.5px] text-[#666]">{p.gain}</span>}</span></li>; })}</ul></aside>
  </div>;
}
