"use client";

/**
 * Content studio, Campaigns: one free campaign a month per client. Strategist
 * picks first, then ideas built from the tools we already run. Choosing one
 * turns it into that month's plan.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Btn, clock, copyText, day, field, formatIcon, Icon, Say, send, Spin, Switcher, useFast } from "@/components/studio/kit";
import { Who, useWho } from "@/components/studio/who";
import { addMonths, lagosToday, monthName } from "@/lib/studio/types";

type Post = { date?: string; time?: string; pillar?: string; format?: string; hook?: string; caption?: string; visual?: string; hashtags?: string[]; cta?: string; goal?: string };
type Campaign = {
  source: "strategist" | "ai"; name: string; bigIdea: string; whyNow: string; audience: string; freeForClient: string;
  mechanics: string[]; tools: { tool: string; setup: string }[]; kpis: { metric: string; target: string }[];
  weeks: { focus: string; posts: Post[] }[]; pitch: string; watchOut: string[];
  rewards?: { type: string; title: string; copy: string; days: number; question?: string; options?: string[] }; rewardsCampaignId?: string;
};
type Item = { key?: string; id: string | null; campaign: Campaign; status: string; plan_id: string | null };
type Data = { month: string; label: string; picks: Item[]; ideas: Item[]; aiReady: boolean };
const STATUS: Record<string, string> = { suggested: "Idea", chosen: "In the plan", running: "Running", done: "Finished", dropped: "Dropped" };
const idOf = (i: Item) => i.key ?? i.id ?? i.campaign.name;

export default function Page() {
  const who = useWho(), { me } = who, router = useRouter(), today = lagosToday(), here = today.slice(0, 7);
  const [month, setMonth] = useState(Number(today.slice(8)) >= 20 ? addMonths(here, 1) : here);
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, reload } = useFast<Data>(me ? `/api/campaign-ideas?client=${me.id}&month=${month}` : null);
  const items = [...(data?.picks ?? []), ...(data?.ideas ?? [])].sort((a, b) => Number(a.status === "dropped") - Number(b.status === "dropped")), shown = items.find((i) => idOf(i) === open) ?? items[0];

  async function act(action: string, body: Record<string, unknown>, tag: string) {
    if (!me) return;
    setBusy(tag); setSay(null);
    try {
      const r = await send<{ posts?: number; added?: number }>("/api/campaign-ideas", { client: me.id, month, action, ...body });
      if (action === "plan") { router.push(`/growth-studio?client=${me.id}&month=${month}`); return; }
      if (action === "suggest") setSay({ text: `${r.added} new campaigns for ${me.label}.` });
      if (action === "rewards") setSay({ text: "The Rewards page is ready as a draft. Check its design in Rewards, then publish it and copy its link." });
      reload();
    } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(""); }
  }
  const ref = (i: Item) => (i.key ? { key: i.key } : { id: i.id });

  return <div className="grid gap-5">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3"><h1 className="mr-auto text-[26px] font-semibold leading-tight tracking-[-.02em]">{monthName(month)} campaigns</h1><Who {...who} /><Switcher label="Month" items={[0, 1, 2].map((n) => { const m = addMonths(here, n); return [m, monthName(m)] as const; })} value={month} onChange={(m) => { setMonth(m); setOpen(null); setSay(null); }} /></div>
    <form className="flex gap-2 max-sm:flex-col" onSubmit={(e) => { e.preventDefault(); void act("suggest", { brief }, "suggest"); }}><input value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={1000} aria-label="What to know about this month" placeholder="Anything happening this month? A new product on the 15th, the owner is away" className={`${field} h-11 shrink-0 !py-0 sm:flex-1 sm:shrink`} /><Btn type="submit" skin={items.length ? "black" : "yellow"} busy={busy === "suggest" && "Thinking"} disabled={!!busy || !data?.aiReady}>Give me 3 campaigns</Btn></form>
    {busy === "suggest" && <p role="status" className="flex items-center gap-2.5 rounded-xl bg-[#FFF6C4] px-4 py-3 text-[14px] font-medium"><Spin />Three full campaigns with twelve posts each. This takes about a minute.</p>}
    {say && <Say say={say} onClose={() => setSay(null)} />}
    {error && !data && <Say say={{ bad: true, text: error }} />}
    {!data && !error && <span className="h-[360px] animate-pulse rounded-[20px] bg-[#EDEDED]" />}
    {data && !items.length && busy !== "suggest" && <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><p className="text-[18px] font-semibold">No campaigns for {monthName(month)} yet</p><p className="mx-auto mt-1.5 max-w-[50ch] text-[14.5px] leading-relaxed text-[#555]">Each one costs the client nothing. It runs on what we already have: comment keywords with Mercy, Rewards pages, collabs and trial reels. From the 20th, next month&apos;s are written by themselves.</p></div>}
    {shown && <div className={`grid items-start gap-5 ${items.length > 1 ? "lg:grid-cols-[280px_minmax(0,1fr)]" : ""}`}>
      {items.length > 1 && <ul className="no-bar flex gap-2 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 lg:sticky lg:top-0 lg:grid">{items.map((i) => { const on = idOf(i) === idOf(shown); return <li key={idOf(i)} className="max-lg:w-[230px] max-lg:shrink-0"><button type="button" aria-current={on || undefined} onClick={() => setOpen(idOf(i))} className={`w-full rounded-2xl border p-4 text-left ${on ? "border-[#0E0E0E] bg-white shadow-[inset_0_0_0_1px_#0E0E0E]" : "border-[#E6E6E6] bg-white hover:border-[#0E0E0E]"} ${i.status === "dropped" ? "opacity-50" : ""}`}><span className="block text-[13px] text-[#666]">{i.campaign.source === "strategist" ? "Written by hand" : "Idea"}{i.status !== "suggested" ? `, ${STATUS[i.status]?.toLowerCase()}` : ""}</span><b className="mt-0.5 block text-[15.5px] font-semibold leading-snug">{i.campaign.name}</b></button></li>; })}</ul>}
      <Full key={idOf(shown)} it={shown} month={monthName(month)} client={me?.id ?? ""} monthKey={month} busy={busy} onPlan={() => void act("plan", ref(shown), "plan")} onStatus={(s) => void act("status", { ...ref(shown), status: s }, "status")} onRewards={() => void act("rewards", ref(shown), "rewards")} />
    </div>}
  </div>;
}

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2.5 text-[16px] font-semibold">{children}</h3>;
function Full({ it, month, monthKey, client, busy, onPlan, onStatus, onRewards }: { it: Item; month: string; monthKey: string; client: string; busy: string; onPlan: () => void; onStatus: (s: string) => void; onRewards: () => void }) {
  const c = it.campaign, [post, setPost] = useState<string | null>(null), [copied, setCopied] = useState("");
  const count = c.weeks.reduce((n, w) => n + w.posts.length, 0);
  const copy = async (k: string, t: string) => { if (await copyText(t)) { setCopied(k); setTimeout(() => setCopied(""), 1500); } };
  return <article className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">
    <header className="bg-[#0E0E0E] p-6 text-white sm:p-8"><h2 className="max-w-[20ch] text-[30px] font-semibold leading-[1.06] tracking-[-.03em] sm:text-[38px]">{c.name}</h2><p className="mt-3 max-w-[66ch] text-[15.5px] leading-relaxed text-white/85">{c.bigIdea}</p>
      <div className="mt-6 flex flex-wrap items-center gap-2.5">{it.plan_id ? <Link href={`/growth-studio?client=${client}&month=${monthKey}`} className="inline-flex h-11 items-center rounded-xl bg-[#FFD701] px-5 text-[14.5px] font-semibold text-[#0E0E0E]">Open the plan</Link> : <Btn skin="yellow" className="px-5" busy={busy === "plan" && "Making the plan"} disabled={!!busy} onClick={onPlan}>Make it {month}&apos;s plan</Btn>}<select aria-label="Where it is" value={it.status} disabled={!!busy} onChange={(e) => onStatus(e.target.value)} className="h-11 rounded-xl border border-white/30 bg-[#0E0E0E] px-3 text-[14px] font-medium text-white">{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><span className="text-[14px] text-white/70">{count} posts over {c.weeks.length} weeks</span></div></header>
    <div className="grid gap-8 p-5 sm:p-8">
      <div className="grid gap-x-8 gap-y-5 text-[14.5px] leading-relaxed md:grid-cols-3">{([["Why now", c.whyNow], ["Who it is for", c.audience], ["What it costs them", c.freeForClient]] as const).map(([t, v]) => v && <div key={t}><p className="font-semibold">{t}</p><p className="mt-1 text-[#444]">{v}</p></div>)}</div>
      <section><H>How it runs</H><ol className="grid gap-3">{c.mechanics.map((m, i) => <li key={m} className="grid grid-cols-[30px_1fr] text-[14.5px] leading-relaxed"><b className="font-semibold tabular-nums">{i + 1}</b><span>{m}</span></li>)}</ol></section>
      {c.rewards && <section className="rounded-2xl bg-[#F6F6F6] p-5"><H>Its Rewards page</H><p className="text-[15px] font-medium">{c.rewards.title}</p><p className="mt-1 text-[14px] leading-relaxed text-[#444]">{c.rewards.copy}</p>{c.rewards.question && <p className="mt-2 text-[14px]">{c.rewards.question} <span className="text-[#555]">{c.rewards.options?.join(", ")}</span></p>}<p className="mt-2 text-[13.5px] text-[#666]">{c.rewards.type}, open for {c.rewards.days} days. Nothing goes public until you publish it there.</p><div className="mt-4">{c.rewardsCampaignId ? <Link href="/rewards" className="inline-flex h-10 items-center rounded-xl border border-[#D6D6D6] bg-white px-3.5 text-[13.5px] font-medium hover:border-[#0E0E0E]">Open it in Rewards</Link> : <Btn size="sm" busy={busy === "rewards" && "Setting it up"} disabled={!!busy} onClick={onRewards}>Set it up in Rewards</Btn>}</div></section>}
      {c.tools.length > 0 && <section><H>Set up in the tool</H><ul className="divide-y divide-[#EEE] border-y border-[#EEE]">{c.tools.map((t, i) => <li key={t.tool + i} className="flex items-start gap-4 py-3.5"><div className="min-w-0 flex-1 text-[14.5px] leading-relaxed"><b className="font-semibold">{t.tool}</b><p className="text-[#444]">{t.setup}</p></div><button type="button" aria-label={`Copy ${t.tool}`} onClick={() => void copy(`t${i}`, t.setup)} className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[#F1F1F1]"><Icon n={copied === `t${i}` ? "check" : "copy"} size={16} /></button></li>)}</ul></section>}
      <section><H>The {c.weeks.length} weeks</H><div className="grid gap-6">{c.weeks.map((w, wi) => <div key={w.focus + wi}><p className="text-[14.5px] font-medium">{w.focus}</p><ul className="mt-2 divide-y divide-[#EEE] overflow-hidden rounded-2xl border border-[#E6E6E6]">{w.posts.map((p, pi) => { const k = `${wi}-${pi}`, on = post === k; return <li key={k}><button type="button" onClick={() => setPost(on ? null : k)} aria-expanded={on} className="grid w-full grid-cols-[22px_1fr_18px] items-start gap-3 px-4 py-3.5 text-left hover:bg-[#FAFAFA] sm:grid-cols-[22px_110px_1fr_18px]"><span className="pt-px text-[#555]"><Icon n={formatIcon(p.format)} /></span><span className="text-[13.5px] leading-snug text-[#666] max-sm:col-start-2">{day(p.date)}<span className="block">{clock(p.time)}</span></span><span className="text-[15px] font-medium leading-snug max-sm:col-start-2">{p.hook}</span><span className={`text-[#777] transition-transform max-sm:col-start-3 max-sm:row-start-1 ${on ? "rotate-180" : ""}`}><Icon n="down" /></span></button>{on && <div className="grid gap-3 px-4 pb-5 pl-[50px] text-[14px] leading-relaxed sm:pl-[172px]">{p.caption && <p className="whitespace-pre-wrap">{p.caption}</p>}{p.visual && <p><b className="font-medium">To make:</b> {p.visual}</p>}{p.goal && <p><b className="font-medium">Meant to move:</b> {p.goal}</p>}</div>}</li>; })}</ul></div>)}</div></section>
      <div className="grid gap-8 md:grid-cols-2"><section><H>How we will know it worked</H><dl className="grid gap-2 text-[14.5px]">{c.kpis.map((k) => <div key={k.metric} className="flex items-baseline justify-between gap-4 border-b border-[#EEE] pb-2"><dt className="text-[#444]">{k.metric}</dt><dd className="text-right font-semibold">{k.target}</dd></div>)}</dl></section>
        {c.watchOut.length > 0 && <section><H>Be careful with</H><ul className="grid gap-2 text-[14.5px] leading-relaxed text-[#444]">{c.watchOut.map((w) => <li key={w}>{w}</li>)}</ul></section>}</div>
      {c.pitch && <section className="rounded-2xl bg-[#FFF8D6] p-5"><div className="flex items-start gap-4"><div className="min-w-0 flex-1"><H>{c.source === "strategist" ? "Brief for the team" : "What to tell the client"}</H><p className="whitespace-pre-wrap text-[14.5px] leading-relaxed">{c.pitch}</p></div><Btn size="sm" onClick={() => void copy("pitch", c.pitch)}>{copied === "pitch" ? "Copied" : "Copy"}</Btn></div></section>}
    </div>
  </article>;
}
