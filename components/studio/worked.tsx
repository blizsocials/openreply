"use client";

import { useState } from "react";
import type { ResultsSummary } from "@/lib/growth/results";
import type { UsedHook } from "@/lib/studio/used";
import { ago, Btn, Say, send, short, Spin, useFast } from "./kit";

/** What really worked on a client's page, and what their people are saying. */

type Digest = { mood: string; questions: string[]; complaints: string[]; buyingSignals: string[]; contentIdeas: string[] };
export function Worked({ id, label, onMake }: { id: string; label: string; onMake?: (hook: string) => void }) {
  const { data, error, reload } = useFast<ResultsSummary & { used?: UsedHook[] }>(`/api/studio?client=${id}&view=results`);
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const [heard, setHeard] = useState<{ digest: Digest | null; count: number } | null>(null);
  const [now] = useState(() => Date.now());
  async function run(action: string) { setBusy(action); setSay(null); try { const r = await send<never>("/api/studio", { client: id, action }); if (action === "listen") setHeard(r); else { reload(); setSay({ text: "Measured. These are today's numbers." }); } } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(""); } }
  if (error && !data) return <Say say={{ bad: true, text: error }} />;
  if (!data) return <div className="grid gap-4"><span className="h-[130px] animate-pulse rounded-[20px] bg-[#EDEDED]" /><span className="h-[280px] animate-pulse rounded-[20px] bg-[#EDEDED]" /></div>;
  const top = Math.max(1.2, ...data.byType.map((t) => t.reachVsUsual)), win = data.byType.find((t) => t.verdict === "winning"), few = data.byType.every((t) => t.posts < 4);
  return <div className="grid gap-5">
    {say && <Say say={say} onClose={() => setSay(null)} />}
    <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7"><div className="flex flex-wrap items-start gap-4"><div className="mr-auto max-w-[60ch]"><h2 className="text-[24px] font-semibold leading-tight tracking-[-.02em]">{!data.posts ? "Nothing measured yet" : win ? `${win.name} openings reach ${win.reachVsUsual}x their usual` : "No kind of opening stands out yet"}</h2><p className="mt-1.5 text-[14.5px] leading-relaxed text-[#555]">{data.posts ? `${data.posts} posts in the last 60 days. A usual post reaches ${short(data.usual.reach)} accounts${data.usual.watchSeconds ? ` and a Reel is watched for ${data.usual.watchSeconds} seconds` : ""}.${few ? " These are small numbers, so treat them as a lead, not a rule." : ""}` : `${label} has no posts with results in the last 60 days.`}</p></div><div className="text-right"><Btn size="sm" busy={busy === "measure" && "Measuring"} disabled={!!busy} onClick={() => void run("measure")}>Measure now</Btn><p className="mt-1.5 text-[13px] text-[#666]">Measured {ago(data.updatedAt, now)}</p></div></div>
      {data.byType.length > 0 && <ul className="mt-6 grid gap-3.5">{data.byType.map((t) => <li key={t.type} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 text-[14px] sm:grid-cols-[170px_1fr_150px]"><span className="font-medium">{t.name}</span><span className="order-3 col-span-2 h-3 overflow-hidden rounded-full bg-[#F0F0F0] sm:order-none sm:col-span-1"><span className={`block h-full rounded-full ${t.verdict === "winning" ? "bg-[#FFD701]" : t.verdict === "too few" ? "bg-[#CFCFCF]" : "bg-[#0E0E0E]"}`} style={{ width: `${Math.max(3, (t.reachVsUsual / top) * 100)}%` }} /></span><span className="text-right tabular-nums"><b className="font-semibold">{t.reachVsUsual}x</b> <span className="text-[#666]">{t.posts} {t.posts === 1 ? "post" : "posts"}</span></span></li>)}</ul>}</section>
    <Used list={data.used ?? []} usual={data.usual.reach} onMake={onMake} />
    {data.top.length > 0 && <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7"><h2 className="text-[17px] font-semibold">Their best posts</h2><ul className="mt-2 divide-y divide-[#EEE]">{data.top.map((p) => <li key={p.permalink} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3.5"><b className="w-14 text-[17px] font-semibold tabular-nums">{p.multiple}x</b><a href={p.permalink} target="_blank" rel="noopener noreferrer" className="min-w-[200px] flex-1 text-[14.5px] font-medium leading-snug hover:underline hover:underline-offset-4">{p.opening || "No caption"}</a><span className="text-[13.5px] text-[#666]">{short(p.reach)} reached{p.shares ? `, sent ${p.shares} times` : ""}</span>{onMake && p.opening && <Btn size="sm" onClick={() => onMake(p.opening)}>Make another like it</Btn>}</li>)}</ul></section>}
    <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7"><div className="flex flex-wrap items-center gap-4"><div className="mr-auto"><h2 className="text-[17px] font-semibold">What their people are saying</h2><p className="mt-0.5 text-[14px] text-[#555]">From the last 30 days of comments their automations caught.</p></div><Btn size="sm" busy={busy === "listen" && "Reading"} disabled={!!busy} onClick={() => void run("listen")}>{heard ? "Read again" : "Read the comments"}</Btn></div>
      {busy === "listen" && !heard && <p className="mt-4 flex items-center gap-2 text-[14px]"><Spin />Reading</p>}
      {heard && !heard.digest && <p className="mt-4 text-[14.5px]">No comments were caught in the last 30 days. Put a comment automation on their next post and this starts to fill.</p>}
      {heard?.digest && <div className="mt-5 grid gap-6 md:grid-cols-2">{([["Ready to buy, answer these first", heard.digest.buyingSignals], ["What they keep asking", heard.digest.questions], ["What they are unhappy about", heard.digest.complaints], ["Posts to make from this", heard.digest.contentIdeas]] as const).map(([t, l]) => l?.length ? <div key={t}><h3 className="text-[14.5px] font-semibold">{t}</h3><ul className="mt-1.5 grid gap-1.5 text-[14px] leading-relaxed text-[#333]">{l.map((x) => <li key={x}>{x}</li>)}</ul></div> : null)}</div>}</section>
  </div>;
}

/** The hooks we chose, and what each one brought. */
function Used({ list, usual, onMake }: { list: UsedHook[]; usual: number; onMake?: (hook: string) => void }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const done = list.filter((u) => u.state === "done"), good = done.filter((u) => (u.times ?? 0) >= 1.2).length, shown = all ? list : list.slice(0, 6);
  const day = (d: string | null) => (d ? new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }) : "");
  return <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7"><h2 className="text-[17px] font-semibold">Hooks we chose, and what they brought</h2>
    <p className="mt-0.5 text-[14px] text-[#555]">{done.length ? `${good} of ${done.length} went further than a usual post${usual ? `, which reaches ${short(usual)}` : ""}.` : "None has been out for two days yet. Each one gets its score here by itself."}</p>
    <ul className="mt-2 divide-y divide-[#EEE]">{shown.map((u) => <li key={u.line} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3.5">
      <span className="w-[76px] shrink-0">{u.state === "done" ? <b className={`text-[17px] font-semibold tabular-nums ${(u.times ?? 0) >= 1.2 ? "rounded-lg bg-[#FFD701] px-2 py-1" : ""}`}>{u.times ? `${u.times}x` : short(u.reach ?? 0)}</b> : <span className="text-[13.5px] text-[#666]">{u.state === "counting" ? "Counting" : day(u.on) || "Planned"}</span>}</span>
      <span className="min-w-[200px] flex-1 text-[14.5px] font-medium leading-snug">{u.url ? <a href={u.url} target="_blank" rel="noopener noreferrer" className="hover:underline hover:underline-offset-4">{u.line}</a> : u.line}</span>
      <span className="text-[13.5px] text-[#666]">{u.state === "done" ? `${short(u.reach ?? 0)} reached${u.watch ? `, watched ${u.watch}s` : ""}` : u.state === "scheduled" ? "In Schedule" : u.state === "planned" ? "Not in Schedule yet" : "Out less than two days"}</span>
      {u.state === "done" && (u.times ?? 0) >= 1.2 && onMake && <Btn size="sm" onClick={() => onMake(u.line)}>Make another like it</Btn>}</li>)}</ul>
    {list.length > 6 && <button type="button" onClick={() => setAll(!all)} className="mt-2 h-10 text-[14px] font-medium underline underline-offset-4">{all ? "Show fewer" : `Show all ${list.length}`}</button>}</section>;
}
