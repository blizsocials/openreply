"use client";

import { useState } from "react";
import type { StudioPost } from "@/lib/studio/types";
import { Btn, copyText, day, Icon } from "./kit";

/** Shoot list: everything to film, photograph or design this month, so it can be done in one go and ticked off. */

const isReel = (p: StudioPost) => /reel|video/i.test(p.format ?? "");
export function Shoot({ posts, label, month, onTick, onOpen }: { posts: StudioPost[]; label: string; month: string; onTick: (i: number, v: boolean) => void; onOpen: (i: number) => void }) {
  const [copied, setCopied] = useState(false);
  const all = posts.map((p, i) => ({ p, i })).filter((x) => x.p.written !== false).sort((a, b) => `${a.p.date}${a.p.time}`.localeCompare(`${b.p.date}${b.p.time}`));
  const groups = [["To film", all.filter((x) => isReel(x.p))], ["To photograph", all.filter((x) => /photo/i.test(x.p.format ?? ""))], ["To design", all.filter((x) => /carousel|story/i.test(x.p.format ?? ""))]] as const;
  const done = all.filter((x) => x.p.filmed).length;
  const asText = () => [`${label}, ${month}: what to make`, ...groups.filter(([, l]) => l.length).map(([t, l]) => `\n*${t}*\n${l.map(({ p }) => `${p.filmed ? "✅" : "▫️"} ${day(p.date)}: ${p.hook}\n${p.visual ?? ""}`).join("\n\n")}`)].join("\n");
  if (!all.length) return <p className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-12 text-center text-[15px] text-[#555]">The list fills itself as the posts are written.</p>;
  return <div className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7 print:border-0 print:p-0">
    <div className="flex flex-wrap items-center gap-3"><div className="mr-auto"><h2 className="text-[20px] font-semibold">What to make in {month}</h2><p className="mt-0.5 text-[14px] text-[#555]">{done} of {all.length} done. Film everything in one visit if you can.</p></div><div className="flex gap-2 print:hidden"><Btn size="sm" onClick={() => void copyText(asText()).then((ok) => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); } })}>{copied ? "Copied" : "Copy for WhatsApp"}</Btn><Btn size="sm" className="max-sm:hidden" onClick={() => window.print()}>Print</Btn></div></div>
    {groups.filter(([, l]) => l.length).map(([title, l]) => <section key={title} className="mt-6"><h3 className="text-[15px] font-semibold">{title}, {l.length}</h3><ul className="mt-2 divide-y divide-[#EEE] border-y border-[#EEE]">{l.map(({ p, i }) => <li key={i} className="grid grid-cols-[44px_1fr] gap-2 py-4 sm:grid-cols-[44px_92px_1fr]">
      <button type="button" role="checkbox" aria-checked={!!p.filmed} aria-label={`Done: ${p.hook}`} onClick={() => onTick(i, !p.filmed)} className="-ml-2 -mt-2 flex h-11 w-11 items-center justify-center"><span className={`flex h-6 w-6 items-center justify-center rounded-md border ${p.filmed ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#B5B5B5]"}`}>{p.filmed && <Icon n="check" size={15} w={2.6} />}</span></button>
      <span className="text-[13.5px] text-[#666] max-sm:hidden">{day(p.date)}</span>
      <div className={p.filmed ? "opacity-45" : ""}><button type="button" onClick={() => onOpen(i)} className="text-left text-[15.5px] font-semibold leading-snug hover:underline hover:underline-offset-4">{p.hook}</button><p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-[#333]">{p.script ? p.script.beats.map((b) => `${b.time}: ${b.visual}`).join("\n") : p.visual}</p></div></li>)}</ul></section>)}
  </div>;
}
