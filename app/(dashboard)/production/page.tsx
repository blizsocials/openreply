"use client";

/** Content studio, Hooks and scripts: openings written for each client, and scripts built on them. */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ago, Btn, send, Switcher, useFast } from "@/components/studio/kit";
import { Openings, type Bank } from "@/components/studio/openings";
import type { MonthData } from "@/components/studio/month";
import { Who, useWho } from "@/components/studio/who";
import { Writer } from "@/components/studio/writer";
import type { Opening } from "@/lib/studio/openings";
import { lagosToday, monthName } from "@/lib/studio/types";

type Tab = "openings" | "write" | "saved";
export default function Page() {
  const who = useWho(), { me } = who, router = useRouter(), month = lagosToday().slice(0, 7), cid = me?.id ?? "", name = me?.label ?? "";
  const [tab, setTab] = useState<Tab>("openings");
  const [from, setFrom] = useState<Opening | null>(null);
  const { data: bank, reload } = useFast<Bank>(me ? `/api/studio?client=${me.id}&view=openings` : null);
  const [now] = useState(() => Date.now());
  async function plan(o: Opening) {
    const r = await fetch(`/api/studio?client=${cid}&month=${month}`).then((x) => x.json()), d = r.data as MonthData | undefined;
    if (!d?.plan) throw new Error(`${name} has no ${monthName(month)} plan yet. Plan the month first, and this opening will be used in it.`);
    const used = new Set(d.plan.posts.map((p) => p.date)), start = Date.parse(`${lagosToday()}T00:00:00Z`) + 2 * 86_400_000;
    const date = Array.from({ length: 28 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10)).find((x) => x.startsWith(month) && !used.has(x)) ?? new Date(start).toISOString().slice(0, 10);
    const made = await send<{ index: number }>("/api/studio", { client: cid, action: "add", planId: d.plan.id, date, hook: o.line, idea: `Open with exactly this line: "${o.line}". First shot: ${o.show}`, stage: o.stage, opening: o.id });
    router.push(`/growth-studio?client=${cid}&month=${month}&post=${made.index}`);
  }
  return <div className="grid gap-5">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3"><h1 className="mr-auto text-[26px] font-semibold leading-tight tracking-[-.02em]">{tab === "openings" ? "Openings that stop people" : tab === "write" ? "Write a script" : "Saved scripts"}</h1><Who {...who} /><Switcher label="Hooks and scripts" items={[["openings", "Openings"], ["write", "Write"], ["saved", `Saved${bank?.drafts.length ? ` ${bank.drafts.length}` : ""}`]] as const} value={tab} onChange={(t) => { setTab(t); if (t !== "write") setFrom(null); }} /></div>
    {me && tab === "openings" && <Openings key={me.id} id={me.id} label={me.label} onPlan={plan} onScript={(o) => { setFrom(o); setTab("write"); document.querySelector("main")?.scrollTo(0, 0); }} />}
    {me && tab === "write" && <Writer key={me.id + (from?.id ?? "")} id={me.id} start={from ? { line: from.line, show: from.show, type: from.type, idea: "" } : undefined} onSaved={reload} />}
    {me && tab === "saved" && (!bank ? <span className="h-40 animate-pulse rounded-[20px] bg-[#EDEDED]" /> : !bank.drafts.length ? <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><p className="text-[18px] font-semibold">No scripts for {me.label} yet</p><Btn className="mt-4" onClick={() => setTab("write")}>Write one</Btn></div>
      : <ul className="divide-y divide-[#EEE] overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{bank.drafts.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4"><div className="min-w-[220px] flex-1"><p className="text-[15.5px] font-semibold leading-snug">{d.said}</p><p className="mt-1 text-[13.5px] text-[#666]">{d.beats ? `${d.beats} shots` : "Opening only"}, {ago(d.created_at, now)}{d.score ? `, ${d.score} out of 100` : ""}{d.used ? ", in Schedule" : ""}</p></div>{!d.used && <a href={`/schedule?client=${me.id}&draft=${d.id}`} className="inline-flex h-10 items-center rounded-xl border border-[#D6D6D6] px-3.5 text-[13.5px] font-medium hover:border-[#0E0E0E]">Use in Schedule</a>}</li>)}</ul>)}
  </div>;
}
