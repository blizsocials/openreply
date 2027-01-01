"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KINDS } from "@/lib/studio/ready-lines";
import { scriptsFor, type ReadyScript } from "@/lib/studio/ready-scripts";
import { Beats, scriptText } from "./beats";
import { ago, Btn, copyText, own, Say, send, Window } from "./kit";
import type { Bank } from "./openings";

/** Scripts ready to film for this brand, and the ones the team has written. */
export function Scripts({ id, username, label, drafts, now, onWrite }: { id: string; username: string; label: string; drafts: Bank["drafts"] | null; now: number; onWrite: () => void }) {
  const ready = scriptsFor(username), router = useRouter();
  const [open, setOpen] = useState<ReadyScript | null>(null), [busy, setBusy] = useState(false), [bad, setBad] = useState(""), [copied, setCopied] = useState(false);
  const schedule = async (r: ReadyScript) => {
    setBusy(true); setBad("");
    try {
      const b = r.script.beats[0], { id: draft } = await send<{ id: string }>("/api/production", { client: id, action: "save", topic: r.script.title, platform: "Instagram Reel", hook: { spoken: b.spoken, onScreen: b.onScreen, visual: b.visual, type: r.type, why: "" }, script: r.script });
      router.push(`/schedule?client=${id}&draft=${draft}`);
    } catch (e) { setBad(e instanceof Error ? e.message : "That did not work. Try again."); setBusy(false); }
  };
  return <div className="grid gap-7">
    {ready.length > 0 && <section><h2 className="text-[19px] font-semibold tracking-[-.01em]">Ready to film for {label}</h2><ul className="mt-3 grid gap-3 md:grid-cols-2">{ready.map((r) => <li key={r.id}><button type="button" onClick={() => { setBad(""); setCopied(false); setOpen(r); }} className="group flex h-full w-full flex-col rounded-[20px] bg-[#0E0E0E] p-5 text-left text-white sm:p-6"><span className="text-[13.5px] text-white/65">{KINDS.find((k) => k.id === r.type)?.plain}, {r.script.lengthSeconds} seconds, {r.script.beats.length} shots</span><span className="mt-2 text-balance text-[22px] font-semibold leading-[1.22] tracking-[-.02em]">{r.script.beats[0].spoken}</span><span className="mt-auto pt-5 text-[14px] text-white/75 group-hover:text-white">For {r.script.sendReason}</span></button></li>)}</ul></section>}
    <section><div className="flex items-center justify-between gap-3"><h2 className="text-[19px] font-semibold tracking-[-.01em]">Written by the team</h2><Btn size="sm" onClick={onWrite}>Write one</Btn></div>
      {!drafts ? <span className="mt-3 block h-40 animate-pulse rounded-[20px] bg-[#EDEDED]" /> : !drafts.length ? <p className="mt-3 rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-10 text-center text-[14.5px] text-[#555]">{own(label)} own scripts will be kept here.</p>
        : <ul className="mt-3 divide-y divide-[#EEE] overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{drafts.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4"><div className="min-w-[220px] flex-1"><p className="text-[15.5px] font-semibold leading-snug">{d.said}</p><p className="mt-1 text-[13.5px] text-[#666]">{d.beats ? `${d.beats} shots` : "Opening only"}, {ago(d.created_at, now)}{d.score ? `, ${d.score} out of 100` : ""}{d.used ? ", in Schedule" : ""}</p></div>{!d.used && <a href={`/schedule?client=${id}&draft=${d.id}`} className="inline-flex h-10 items-center rounded-xl border border-[#D6D6D6] px-3.5 text-[13.5px] font-medium hover:border-[#0E0E0E]">Use in Schedule</a>}</li>)}</ul>}</section>
    {open && <Window title={open.script.title} sub={`Made to be sent to ${open.script.sendReason}.`} onClose={() => setOpen(null)} foot={<><Btn onClick={() => void copyText(scriptText(open.script)).then(setCopied)}>{copied ? "Copied" : "Copy it all"}</Btn><Btn skin="yellow" busy={busy && "Adding"} disabled={busy} onClick={() => void schedule(open)}>Use in Schedule</Btn></>}>
      {bad && <Say say={{ bad: true, text: bad }} />}
      <Beats script={open.script} /><div className="border-t border-[#EEE] pt-4"><h3 className="text-[14px] font-semibold">Caption</h3><p className="mt-1 text-[15px] leading-relaxed">{open.script.caption}</p></div><p className="mt-4 text-[13px] text-[#666]">Use it only if it is true for {label}. Fill anything in [brackets] first.</p></Window>}
  </div>;
}
