"use client";

import { useRef, useState } from "react";
import { EMAIL_TEMPLATES } from "@/lib/growth/email-templates";
import type { Block } from "@/lib/growth/email-render";
import { api } from "@/components/growth/ui";
import { Btn, Icon, Say, Window } from "@/components/studio/kit";
import { Frame } from "./shared";

type Design = { id: string; name: string; kind: string; subject: string; preheader: string };
const DESIGNS: Design[] = [
  { id: "lookbook", name: "Lookbook", kind: "Lifestyle", subject: "The [season] edit is here, {{first_name}}", preheader: "New pieces made for slow mornings." },
  { id: "ritual", name: "Beauty ritual", kind: "Lifestyle", subject: "Your evening ritual, {{first_name}}", preheader: "Three slow steps and a little gift inside." },
  { id: "table", name: "Restaurant table", kind: "Lifestyle", subject: "Pull up a chair this weekend", preheader: "What's on the table from Friday to Sunday." },
  { id: "bento", name: "Magazine bento", kind: "Newsletter", subject: "[Brand] issue [12]: [three big ideas]", preheader: "The stories, numbers and tips that matter this month." },
  { id: "letter", name: "Founder's letter", kind: "Newsletter", subject: "A note from [Name]", preheader: "Something I learned this month." },
  { id: "digest", name: "The weekly digest", kind: "Newsletter", subject: "The Weekly: four things worth knowing", preheader: "Five minutes, four things worth knowing." },
  { id: "newsletter", name: "Editorial newsletter", kind: "Newsletter", subject: "The [month] letter from [Brand]", preheader: "What we learned, what we launched, one thing to use." },
  { id: "sale", name: "Bold sale", kind: "Promotion", subject: "{{first_name}}, [20% off] ends [Sunday]", preheader: "Your code is inside." },
  { id: "invitation", name: "Gala invitation", kind: "Event", subject: "You are invited: [Event name]", preheader: "Reserve your seat. Spaces are limited." },
  { id: "launch", name: "Product launch", kind: "Promotion", subject: "Meet [Product name]", preheader: "[One line on what it does for them]." },
  { id: "welcome", name: "Warm welcome", kind: "Welcome", subject: "Welcome in, {{first_name}}", preheader: "Here is what to expect, and the first step." },
  { id: "greetings", name: "Season's greetings", kind: "Seasonal", subject: "[Season's greetings] from [Brand]", preheader: "A little gift to say thank you." },
];
const KINDS = ["Everything", ...new Set(DESIGNS.map((d) => d.kind)), "Words only"];

/** Where every email starts. Nothing is saved until something is chosen. */
export function Designs({ client, onOpen }: { client: string; onOpen: (id: string) => void }) {
  const [kind, setKind] = useState(KINDS[0]), [see, setSee] = useState<Design | null>(null), [busy, setBusy] = useState(""), [bad, setBad] = useState(""), file = useRef<HTMLInputElement>(null);
  async function start(id: string, e: { name: string; subject: string; preheader: string }, blocks: () => Promise<Block[] | undefined>) {
    setBusy(id); setBad("");
    try { onOpen((await api<{ id: string }>("/api/email/campaigns", { ...e, instagramAccountId: client, blocks: await blocks() })).id); }
    catch (x) { setBad(x instanceof Error ? x.message : "That did not open. Try again."); setBusy(""); }
  }
  const open = (d: Design) => void start(d.id, d, async () => [{ type: "html", html: await fetch(`/email-designs/${d.id}.html`).then((r) => { if (!r.ok) throw new Error("That design did not load. Try again."); return r.text(); }), text: "" }]);
  const own = (f: File) => { if (!/\.html?$/i.test(f.name) || f.size > 250_000) return setBad("Choose an .html file under 250 KB."); void start("own", { name: f.name.replace(/\.html?$/i, ""), subject: "", preheader: "" }, async () => [{ type: "html", html: await f.text(), text: "" }]); };
  const words = kind === "Words only", list = DESIGNS.filter((d) => kind === KINDS[0] || d.kind === kind);
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    {bad && <Say say={{ bad: true, text: bad }} onClose={() => setBad("")} />}
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">{KINDS.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`h-10 shrink-0 rounded-xl border px-4 text-[14px] font-medium ${kind === k ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#D6D6D6] bg-white hover:border-[#0E0E0E]"}`}>{k}</button>)}</div>
    {!words && <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4 min-[1700px]:grid-cols-5">
      {kind === KINDS[0] && <li className="flex flex-col overflow-hidden rounded-[18px] border border-[#E6E6E6] bg-white"><button type="button" disabled={!!busy} onClick={() => void start("blank", { name: "New email", subject: "", preheader: "" }, async () => [{ type: "heading", text: "" }, { type: "text", text: "" }])} className="flex flex-1 flex-col items-start justify-end gap-1 p-4 text-left hover:bg-[#FAFAFA] sm:p-5"><Icon n="plus" size={26} /><b className="mt-2 text-[17px] font-semibold">Blank page</b><span className="text-[13.5px] leading-snug text-[#666]">{busy === "blank" ? "Opening" : "Write it yourself"}</span></button><button type="button" disabled={!!busy} onClick={() => file.current?.click()} className="border-t border-[#EEE] p-4 text-left hover:bg-[#FAFAFA] sm:px-5"><b className="text-[14.5px] font-semibold">{busy === "own" ? "Opening" : "Your own HTML"}</b><span className="block text-[13px] leading-snug text-[#666]">Upload a design file</span></button><input ref={file} type="file" accept=".html,.htm,text/html" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) own(f); }} /></li>}
      {list.map((d) => <li key={d.id}><button type="button" disabled={!!busy} onClick={() => setSee(d)} className="group block w-full overflow-hidden rounded-[18px] border border-[#E6E6E6] bg-white text-left hover:border-[#0E0E0E]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="block aspect-[4/5] overflow-hidden bg-[#F1F1F1]"><img src={`/email-designs/${d.id}.jpg`} alt="" loading="lazy" className="h-full w-full object-cover object-top transition-[object-position] duration-[1600ms] ease-in-out group-hover:object-bottom motion-reduce:transition-none" /></span><span className="block px-4 py-3"><b className="block truncate text-[15px] font-semibold">{d.name}</b><span className="text-[13.5px] text-[#666]">{d.kind}</span></span></button></li>)}</ul>}
    {(kind === KINDS[0] || words) && <section><h2 className="mb-2.5 text-[17px] font-semibold">Already written, simple layout</h2><ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{EMAIL_TEMPLATES.map((t) => <li key={t.id}><button type="button" disabled={!!busy} onClick={() => void start(t.id, t, async () => t.blocks.map((b) => ({ ...b })))} className="h-full w-full rounded-[18px] border border-[#E6E6E6] bg-white p-5 text-left hover:border-[#0E0E0E]"><b className="block text-[15.5px] font-semibold">{busy === t.id ? "Opening" : t.name}</b><span className="mt-1 block text-[14px] leading-snug text-[#555]">{t.use}</span></button></li>)}</ul></section>}
    {see && <Window wide title={see.name} sub={see.kind} onClose={() => setSee(null)} foot={<><Btn onClick={() => setSee(null)}>Back to designs</Btn><Btn skin="yellow" busy={busy === see.id && "Opening"} onClick={() => open(see)}>Use this one</Btn></>}><div className="overflow-hidden rounded-xl border border-[#E6E6E6]"><Frame title={`${see.name} design`} src={`/email-designs/${see.id}.html`} design height="62dvh" /></div></Window>}
  </div>;
}
