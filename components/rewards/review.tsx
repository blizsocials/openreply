"use client";

/** What the client sees before they say yes: the real page, working, and the facts they are agreeing to. */

import { useState } from "react";
import { RewardsStage, type StagePage } from "@/components/rewards-stage";
import { Btn, field, Window } from "@/components/studio/kit";
import { dayOf } from "./share";

type Full = StagePage["customer_page"] & { weights?: number[]; stock?: (number | null)[]; endsOn?: string; days?: number; collect?: string[]; fields?: string[]; perPerson?: number; redeemNote?: string; stamps?: number };
const ASK: Record<string, string> = { name: "name", phone: "WhatsApp number", company: "business name" };
const join = (l: string[]) => (l.length < 2 ? l[0] ?? "" : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

export function ClientReview({ page, send }: { page: StagePage; send: (body: Record<string, unknown>) => Promise<unknown> }) {
  const d = page.customer_page as Full, [busy, setBusy] = useState(""), [note, setNote] = useState(""), [asking, setAsking] = useState(false), [bad, setBad] = useState(""), [done, setDone] = useState<"" | "yes" | "change">("");
  const options = d.options ?? [], all = (d.weights ?? []).reduce((a, b) => a + b, 0), luck = ["Spin wheel", "Mystery box"].includes(d.type);
  const pretend = async (b: Record<string, unknown>) => { await new Promise((r) => setTimeout(r, 300)); return options.length || d.type === "Offer" ? { code: "TRYIT-ONLY2", reward: options.length ? options[typeof b.choice === "number" ? b.choice : 0] : String(d.reward || "A gift") } : { state: d.type === "Event" ? "registered" : "joined" }; };
  const decide = async (yes: boolean) => { setBusy(yes ? "yes" : "change"); setBad(""); try { await send({ decision: yes ? "approve" : "changes", note: note.trim() }); setAsking(false); setDone(yes ? "yes" : "change"); window.scrollTo({ top: 0 }); } catch { setBad("That did not go through. The link may have run out. Ask us for a new one."); } finally { setBusy(""); } };
  if (done) return <main className="grid min-h-[100dvh] place-items-center bg-[#0E0E0E] p-6 text-center text-white"><div><p className="text-[15px] text-white/70">{page.name}</p><h1 className="mt-3 text-balance text-[34px] font-semibold leading-tight tracking-[-.03em]">{done === "yes" ? "Thank you. We will put it out." : "Thank you. We are on it."}</h1><p className="mx-auto mt-3 max-w-[36ch] text-[16.5px] leading-relaxed text-white/80">{done === "yes" ? "We will send you the link as soon as it is live." : "We will make the change and send you a new link to check."}</p></div></main>;
  const facts: [string, React.ReactNode][] = [];
  if (options.length) facts.push([luck ? "What people can win" : "What people can choose", <ul key="o" className="grid gap-1.5">{options.map((o, i) => <li key={o} className="flex justify-between gap-4"><span className="min-w-0">{o}</span><span className="shrink-0 text-right text-[#666]">{[luck && all ? `about ${Math.max(1, Math.round(((d.weights?.[i] ?? 0) / all) * 100))} in 100` : "", d.stock?.[i] != null ? `${d.stock[i]!.toLocaleString("en-NG")} only` : ""].filter(Boolean).join(", ")}</span></li>)}</ul>]);
  else if (d.reward) facts.push(["What they get", String(d.reward)]);
  const asks = [...(d.collect ?? []).map((k) => ASK[k] ?? k), ...(d.fields ?? []).map((f) => f.replace(/\s*\(optional\)\s*$/i, "").replace(/\?$/, "").toLowerCase())];
  if (asks.length) facts.push(["What they leave with you", `Their ${join(asks)}.`]);
  if (!["Waitlist", "Event"].includes(d.type) && d.days) facts.push(["How long a gift lasts", `${d.days} days from when they win it.`]);
  if (d.redeemNote) facts.push(["How they collect it", d.redeemNote]);
  facts.push(["Last day", d.endsOn ? dayOf(d.endsOn) : "No last day yet. We can end it any time."]);
  return <main className="min-h-[100dvh] bg-[#F5F5F5] pb-28 text-[#0E0E0E]"><div className="mx-auto grid w-full max-w-[1080px] items-start gap-x-12 gap-y-6 px-4 py-6 sm:px-8 sm:py-10 lg:grid-cols-[430px_minmax(0,1fr)]">
    <header className="lg:col-start-2 lg:row-start-1"><p className="text-[15px] text-[#555]">{page.name}</p><h1 className="mt-1 text-balance text-[30px] font-semibold leading-[1.1] tracking-[-.03em] sm:text-[40px]">This is what your customers will see</h1><p className="mt-3 max-w-[46ch] text-[16px] leading-relaxed text-[#444]">Try it the way they would. Nothing you type here is saved.</p></header>
    <div className="overflow-hidden rounded-[26px] border border-[#DDD] bg-[#0c0b10] lg:col-start-1 lg:row-span-2 lg:row-start-1"><RewardsStage page={page} submit={pretend} demo compact /></div>
    <dl className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white lg:col-start-2">{facts.map(([k, v]) => <div key={k} className="border-b border-[#EEE] px-5 py-4 last:border-0"><dt className="text-[14px] text-[#666]">{k}</dt><dd className="mt-1 text-[15.5px] font-medium leading-relaxed">{v}</dd></div>)}</dl></div>
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E3E3E3] bg-white px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">{bad && <p role="alert" className="mx-auto mb-2 max-w-[1016px] text-[14px] font-medium text-[#8A1C1C]">{bad}</p>}<div className="mx-auto flex max-w-[1016px] gap-2 sm:justify-end"><Btn className="max-sm:flex-1" disabled={!!busy} onClick={() => setAsking(true)}>Ask for a change</Btn><Btn skin="yellow" className="max-sm:flex-1" busy={busy === "yes" && "Saving"} disabled={!!busy} onClick={() => void decide(true)}>Yes, put it out</Btn></div></div>
    {asking && <Window title="What should we change?" onClose={() => setAsking(false)} foot={<><Btn onClick={() => setAsking(false)}>Cancel</Btn><Btn skin="yellow" busy={busy === "change" && "Sending"} disabled={!note.trim()} onClick={() => void decide(false)}>Send it</Btn></>}><textarea autoFocus aria-label="What should we change?" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Make the first gift free delivery in Lagos only" className={`${field} min-h-[130px]`} /></Window>}
  </main>;
}
