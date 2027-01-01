"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Back, Comment, Logo, NAMES, Phone, type Line } from "@/components/flows/ui";
import { fill } from "@/lib/flows/decide";
import { playable, PUBLIC_ONLY, run, sampleSays } from "@/lib/flows/preview";
import { GROUPS, STARTERS, type Starter } from "@/lib/flows/starters";

function preview(s: Starter): { lines: Line[]; says: string; reply: string } {
  if (s.ig) return { says: `${s.ig.keywords[0]} please`, reply: fill(s.ig.publicReply, "Amaka"), lines: [{ from: "us", out: { text: fill(s.ig.message, "Amaka"), ...(s.ig.linkLabel ? { link: { url: "#", label: s.ig.linkLabel } } : {}) } }] };
  const p = s.platform as Exclude<Starter["platform"], "instagram">, c = playable(s.config!), says = sampleSays(c);
  const at = c.trigger.when === "after_hours" ? new Date(Date.UTC(2027, 0, 4, 20)) : new Date(Date.UTC(2027, 0, 4, 9));
  const r = run(p, c, { text: says, name: "Amaka", at });
  const lines: Line[] = c.trigger.kind === "comment" ? [] : [{ from: "them", text: says }];
  if (r.decision.type === "act") {
    lines.push(...r.decision.messages.map((out): Line => ({ from: "us", out })));
    const b = c.message.buttons[0];
    if (b) { lines.push({ from: "them", text: b.label }); const two = run(p, c, { kind: "message", text: b.label, buttonId: b.id, name: "Amaka", at }, r.session); if (two.decision.type === "act") lines.push(...two.decision.messages.map((out): Line => ({ from: "us", out }))); }
  }
  return { lines, says, reply: fill(c.publicReplies[0] ?? "", "Amaka") };
}

export default function Starters() {
  const router = useRouter();
  const [group, setGroup] = useState(GROUPS[0]);
  const list = STARTERS.filter((s) => s.group === group);
  const [id, setId] = useState("");
  const on = list.find((s) => s.id === id) ?? list[0];
  const v = preview(on);
  const use = (s: Starter) => router.push(s.ig ? `/campaigns/new?starter=${s.id}` : `/campaigns/flow?starter=${s.id}`);
  const desk = on.platform === "linkedin";
  return (
    <div className="fx pb-10">
      <div className="fx-row mb-2"><Back onClick={() => router.push("/campaigns")} /><h1>Start from one that is ready</h1></div>
      <p className="fx-g mb-6">Pick the business, pick the moment, change the words.</p>
      <div className="grid gap-7 lg:grid-cols-[180px_minmax(0,1fr)] xl:grid-cols-[180px_minmax(0,1fr)_264px]">
        <div className="flex gap-1.5 overflow-x-auto pb-1 lg:grid lg:content-start" role="group" aria-label="Kind of business">{GROUPS.map((g) => <button key={g} type="button" aria-pressed={g === group} onClick={() => { setGroup(g); setId(""); }} className="shrink-0 rounded-xl px-4 py-3 text-left font-semibold" style={{ background: g === group ? "#FFD700" : undefined }}>{g}</button>)}</div>
        <div className="grid content-start gap-3">{list.map((s) => { const sel = s.id === on.id; return (
          <div key={s.id} className="flex flex-wrap items-center gap-4 rounded-[calc(18px*var(--k))] p-4 sm:px-5" style={{ background: sel ? "#000" : "#fff", color: sel ? "#fff" : "#000" }}>
            <button type="button" aria-pressed={sel} className="flex min-w-[calc(220px*var(--k))] flex-1 items-center gap-4 text-left" onClick={() => setId(s.id)}><span className="rounded-xl bg-white p-2"><Logo id={s.platform} size={24} /></span><span><span className="fx-b block">{s.name}</span><span className="fx-s block" style={{ color: sel ? "#CFCFCF" : "#5E5E5E" }}>{s.about}</span></span></button>
            {sel && <button type="button" className="fx-btn sm" onClick={() => use(s)}>Use this</button>}
          </div>); })}</div>
        <div className="hidden justify-items-center gap-4 xl:grid xl:content-start">
          {desk ? <div className="fx-card w-full p-6"><Comment who="Ngozi Eze">Is this area good for a first investment?</Comment><div className="fx-in my-4">A reply is written here and waits for a person to press Send.</div></div>
            : PUBLIC_ONLY.includes(on.platform as never) ? <div className="fx-card grid w-full gap-4 p-6"><Comment who="Amaka">{v.says}</Comment><div className="pl-9"><Comment who="Your client">{v.reply}</Comment></div></div>
            : <>{v.reply && <div className="fx-card grid w-full gap-3 p-5"><Comment who="Amaka">{v.says}</Comment><div className="pl-9"><Comment who="Your client">{v.reply}</Comment></div></div>}<Phone net={on.platform} name="Your client" lines={v.lines} /></>}
          <p className="fx-s fx-g text-center">{NAMES[on.platform]}. Words in [brackets] are for you to fill in.</p>
        </div>
      </div>
    </div>
  );
}
