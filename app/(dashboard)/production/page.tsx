"use client";

/** Content studio, Hooks and scripts: the hook bank for each client, and scripts built on it. */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { send, Switcher, useFast } from "@/components/studio/kit";
import { Scripts } from "@/components/studio/scripts";
import { HookBank } from "@/components/studio/hook-bank";
import type { Bank } from "@/components/studio/openings";
import type { MonthData } from "@/components/studio/month";
import { Who, useWho } from "@/components/studio/who";
import { Writer } from "@/components/studio/writer";
import type { Opening } from "@/lib/studio/openings";
import { lagosToday } from "@/lib/studio/types";

type Tab = "bank" | "write" | "saved";
export default function Page() {
  const who = useWho(), { me } = who, router = useRouter(), month = lagosToday().slice(0, 7), cid = me?.id ?? "";
  const [tab, setTab] = useState<Tab>("bank");
  const [from, setFrom] = useState<Opening | null>(null);
  const { data: bank, reload } = useFast<Bank>(me ? `/api/studio?client=${me.id}&view=openings` : null);
  const [now] = useState(() => Date.now());
  async function plan(o: Opening) {
    const r = await fetch(`/api/studio?client=${cid}&month=${month}`).then((x) => x.json()), d = r.data as MonthData | undefined;
    // No plan for the month yet: it still goes to Schedule, as a draft ready for its picture.
    if (!d?.plan) {
      const { id } = await send<{ id: string }>("/api/production", { client: cid, action: "save", topic: o.line, platform: "Instagram Reel", hook: { spoken: o.line, onScreen: o.line.split(" ").slice(0, 10).join(" "), visual: o.show, type: o.type, why: o.why } });
      if (o.id.startsWith("r:")) void send("/api/studio", { client: cid, action: "star", list: "used", id: o.id }).catch(() => null);
      return router.push(`/schedule?client=${cid}&draft=${id}`);
    }
    const used = new Set(d.plan.posts.map((p) => p.date)), start = Date.parse(`${lagosToday()}T00:00:00Z`) + 2 * 86_400_000;
    const date = Array.from({ length: 28 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10)).find((x) => x.startsWith(month) && !used.has(x)) ?? new Date(start).toISOString().slice(0, 10);
    const made = await send<{ index: number }>("/api/studio", { client: cid, action: "add", planId: d.plan.id, date, hook: o.line, idea: `Open with exactly this line: "${o.line}". First shot: ${o.show}`, stage: o.stage, opening: o.id });
    router.push(`/growth-studio?client=${cid}&month=${month}&post=${made.index}`);
  }
  return <div className="grid gap-5">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3"><h1 className="mr-auto text-[26px] font-semibold leading-tight tracking-[-.02em]">{tab === "bank" ? "Hook bank" : tab === "write" ? "Write a script" : "Scripts"}</h1><Who {...who} /><Switcher label="Hooks and scripts" items={[["bank", "Hook bank"], ["write", "Write a script"], ["saved", "Scripts"]] as const} value={tab} onChange={(t) => { setTab(t); if (t !== "write") setFrom(null); }} /></div>
    {me && tab === "bank" && <HookBank key={me.id} id={me.id} label={me.label} onPlan={plan} onScript={(o) => { setFrom(o); setTab("write"); document.querySelector("main")?.scrollTo(0, 0); }} />}
    {me && tab === "write" && <Writer key={me.id + (from?.id ?? "")} id={me.id} start={from ? { line: from.line, show: from.show, type: from.type, idea: "" } : undefined} onSaved={reload} />}
    {me && tab === "saved" && <Scripts key={me.id} id={me.id} username={me.username} label={me.label} drafts={bank?.drafts ?? null} now={now} onWrite={() => setTab("write")} />}
  </div>;
}
