"use client";

import { useState } from "react";
import type { Evidence } from "@/lib/studio/evidence";
import { GOALS, goalById, lagosToday, MAKES, monthName, monthSlots, type Brain } from "@/lib/studio/types";
import { Btn, clock, day, field, Icon, own, Spin, useFast } from "./kit";

/** An empty month: a few questions on the left, what we already know about them on the right. */

export type Ask = { goal: string; notes: string; perWeek: number; makes: string[] };
export type Campaign = { key?: string; id?: string; name: string; idea: string; pick: boolean };
const WEEKDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function Start({ client, label, month, brain, campaigns, busy, onPlan, onCampaign, onBrand }: { client: string; label: string; month: string; brain: Brain | null; campaigns: Campaign[]; busy: string; onPlan: (a: Ask) => void; onCampaign: (c: Campaign) => void; onBrand: () => void }) {
  const { data: e } = useFast<Evidence>(`/api/studio?client=${client}&month=${month}&view=evidence`);
  const [a, setA] = useState<Ask>({ goal: "enquiries", notes: "", perWeek: 3, makes: brain?.makes ?? [] });
  const count = monthSlots(month, a.perWeek, { times: e?.times, today: lagosToday() }).length, goal = goalById(a.goal);
  const pill = (on: boolean) => `min-h-11 rounded-xl border px-3.5 py-2 text-left text-[14px] font-medium transition-colors ${on ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#D6D6D6] bg-white hover:border-[#0E0E0E]"}`;
  const pick = campaigns.filter((c) => c.pick), others = campaigns.filter((c) => !c.pick);

  if (busy === "create") return <Thinking label={label} month={month} />;
  return <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
    <div className="grid gap-5">
      {pick.map((c) => <section key={c.key} className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-[20px] bg-[#0E0E0E] p-6 text-white"><div className="min-w-[240px] flex-1"><p className="text-[13.5px] text-white/70">Written by hand for {label} this {monthName(month)}</p><h2 className="mt-1 text-[22px] font-semibold leading-tight">{c.name}</h2><p className="mt-2 max-w-[64ch] text-[14.5px] leading-relaxed text-white/80">{c.idea}</p></div><Btn skin="yellow" busy={busy === `c:${c.key}` && "Opening it"} disabled={!!busy} onClick={() => onCampaign(c)}>Use this month</Btn></section>)}
      <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7">
        <h2 className="text-[20px] font-semibold">{pick.length ? "Or plan something else" : `What should ${monthName(month)} do for ${label}?`}</h2>
        <div role="radiogroup" aria-label="The goal" className="mt-4 grid gap-2 min-[480px]:grid-cols-2 md:grid-cols-3">{GOALS.map((g) => <button key={g.id} type="button" role="radio" aria-checked={a.goal === g.id} onClick={() => setA({ ...a, goal: g.id })} className={pill(a.goal === g.id)}>{g.name}</button>)}</div>
        <label className="mt-6 block text-[15px] font-semibold">{goal.ask}<textarea rows={3} maxLength={1900} value={a.notes} onChange={(x) => setA({ ...a, notes: x.target.value })} placeholder="Say it the way you would tell a colleague. Dates, prices, a customer's story, anything real." className={`${field} mt-2 font-normal`} /></label>
        <fieldset className="mt-6"><legend className="text-[15px] font-semibold">What can we really make?</legend><div className="mt-2.5 flex flex-wrap gap-2">{MAKES.map((m) => { const on = a.makes.includes(m.id); return <button key={m.id} type="button" aria-pressed={on} onClick={() => setA({ ...a, makes: on ? a.makes.filter((x) => x !== m.id) : [...a.makes, m.id] })} className={`${pill(on)} inline-flex items-center gap-2`}>{on && <Icon n="check" size={15} w={2.4} />}{m.name}</button>; })}</div></fieldset>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3"><span className="text-[15px] font-semibold">Posts a week</span><div className="inline-flex items-center rounded-xl border border-[#D6D6D6]"><button type="button" aria-label="Fewer" disabled={a.perWeek <= 1} onClick={() => setA({ ...a, perWeek: a.perWeek - 1 })} className="h-11 w-11 text-[20px] disabled:opacity-30">-</button><b className="w-7 text-center text-[16px] font-semibold tabular-nums" aria-live="polite">{a.perWeek}</b><button type="button" aria-label="More" disabled={a.perWeek >= 7} onClick={() => setA({ ...a, perWeek: a.perWeek + 1 })} className="h-11 w-11 text-[20px] disabled:opacity-30">+</button></div>
          <span className="text-[14px] text-[#555]">{count} {count === 1 ? "post" : "posts"} from {day(monthSlots(month, a.perWeek, { times: e?.times })[0]?.date, { day: "numeric", month: "long" })}</span></div>
        <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-[#EEE] pt-5">{brain ? <Btn skin="yellow" disabled={!!busy || !count} onClick={() => onPlan(a)} className="!h-12 px-6 !text-[15px]">Plan {monthName(month)}</Btn> : <><Btn skin="yellow" onClick={onBrand}>Get to know {label} first</Btn><span className="text-[14px] text-[#555]">So the month sounds like them and nobody else.</span></>}</div>
      </section>
      {others.length > 0 && <section><h2 className="text-[16px] font-semibold">Campaign ideas waiting</h2><div className="mt-3 grid gap-3 md:grid-cols-2">{others.map((c) => <article key={c.id} className="flex flex-col rounded-2xl border border-[#E6E6E6] bg-white p-5"><h3 className="text-[16px] font-semibold">{c.name}</h3><p className="mt-1.5 line-clamp-4 text-[14px] leading-relaxed text-[#444]">{c.idea}</p><div className="mt-auto pt-4"><Btn size="sm" busy={busy === `c:${c.id}` && "Opening it"} disabled={!!busy} onClick={() => onCampaign(c)}>Use this month</Btn></div></article>)}</div></section>}
    </div>

    <aside aria-label="What we know" className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6">
      <h2 className="text-[16px] font-semibold">What we already know</h2>
      {!e ? <div className="mt-4 grid gap-3">{[0, 1, 2, 3].map((i) => <span key={i} className="h-12 animate-pulse rounded-xl bg-[#F0F0F0]" />)}</div> : <dl className="mt-1 divide-y divide-[#EEE] text-[14px] leading-relaxed [&>div]:py-3.5 [&_dt]:text-[13px] [&_dt]:text-[#666]">
        <div><dt>Openings that win for them</dt><dd className="font-medium">{e.wins.length ? e.wins.map((w) => `${w.name}, ${w.times}x their usual reach`).join(". ") : e.posts ? "None stands out yet" : "No posts measured yet, so this month is the first test"}</dd></div>
        {e.best[0] && <div><dt>Their best line lately</dt><dd className="font-medium">{e.best[0].opening}</dd></div>}
        {(e.times.hours.length > 0 || e.times.days.length > 0) && <div><dt>When their people are there</dt><dd className="font-medium">{[e.times.days.slice(0, 2).map((d) => WEEKDAY[d]).join(" and "), e.times.hours.slice(0, 2).map((h) => clock(`${h}:00`)).join(" and ")].filter(Boolean).join(", around ")}</dd></div>}
        {e.questions.length > 0 && <div><dt>What people ask them</dt><dd className="font-medium">{e.questions.slice(0, 3).join(". ")}</dd></div>}
        {e.rivals.length > 0 && <div><dt>Working for a competitor</dt><dd className="line-clamp-3 font-medium">{e.rivals[0]}</dd></div>}
        {e.moments.length > 0 && <div><dt>Days coming up</dt><dd className="mt-1 grid gap-1 font-medium">{e.moments.slice(0, 5).map((m) => <span key={m.id} className="flex justify-between gap-3"><span>{m.name}</span><span className="shrink-0 font-normal text-[#666]">{day(m.date, { day: "numeric", month: "short" })}</span></span>)}</dd></div>}
      </dl>}
    </aside>
  </div>;
}

/** The wait, told honestly: what is being looked at, in order. */
function Thinking({ label, month }: { label: string; month: string }) {
  return <div role="status" className="grid min-h-[380px] place-items-center rounded-[20px] border border-[#E6E6E6] bg-white p-8 text-center"><div><span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3A6]"><Spin /></span><h2 className="mt-5 text-[22px] font-semibold">Deciding {own(label)} {monthName(month)}</h2><p className="mx-auto mt-2 max-w-[46ch] text-[15px] leading-relaxed text-[#555]">Reading what worked for them, what people ask and the days coming up, then choosing one idea for the month. This takes about a minute. The posts are written straight after.</p></div></div>;
}
