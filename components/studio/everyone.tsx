"use client";

import { addMonths, lagosToday, monthName, planWeeks } from "@/lib/studio/types";
import { Btn, Face, Icon, Switcher, useFast, usePictures, warm } from "./kit";

/** Content studio's front page: every client's month on one screen, and the one thing each needs next. */

type Row = { id: string; username: string; name: string | null; label: string; brain: { known: number; of: number; set: boolean }; next7: number; openings: number; usual: number; pick: boolean;
  plan: { id: string; name: string; total: number; written: number; shared: boolean; status: "approved" | "changes" | null; notes: number; drafted: boolean; prepared: boolean; days: { d: string; s: string }[] } | null };
type All = { month: string; today: string; aiReady: boolean; clients: Row[] };

const DOT: Record<string, string> = { live: "bg-[#1F7A3A] text-white", ready: "bg-[#0E0E0E] text-white", media: "bg-[#FFE45C] text-[#0E0E0E]", written: "bg-white text-[#0E0E0E] ring-1 ring-inset ring-[#0E0E0E]", idea: "bg-white text-[#777] ring-1 ring-inset ring-[#C9C9C9]" };
export const DOT_NAME: [string, string][] = [["written", "Written"], ["media", "Needs its media"], ["ready", "Ready to go out"], ["live", "Live"]];

/** What this client needs, in the order a good account manager would notice it. Lower is sooner. */
export function needs(c: Row): { rank: number; say: string; go: string; tab?: string } {
  const p = c.plan;
  if (!c.brain.set) return { rank: 2, say: "We do not know this brand yet", go: "Get to know them", tab: "brand" };
  if (p?.status === "changes") return { rank: 0, say: p.notes ? `Client wants ${p.notes} ${p.notes === 1 ? "change" : "changes"}` : "Client wants changes", go: "See what they said" };
  if (!p) return { rank: 1, say: c.pick ? "A campaign is ready for them" : "Nothing planned", go: c.pick ? "See the campaign" : "Plan the month" };
  if (p.written < p.total) return { rank: 3, say: `${p.total - p.written} ${p.total - p.written === 1 ? "post" : "posts"} still to write`, go: "Finish writing" };
  if (p.drafted) { const m = p.days.filter((d) => d.s === "media").length; return m ? { rank: 4, say: `${m} ${m === 1 ? "post needs" : "posts need"} media`, go: "See what to make" } : { rank: 7, say: "All set", go: "Open" }; }
  if (p.status === "approved") return { rank: 1, say: "Client said yes", go: "Put it in Schedule" };
  if (p.shared) return { rank: 6, say: "Waiting for the client", go: "Open" };
  return { rank: 5, say: p.prepared ? "Draft ready for you to read" : "Written, not sent yet", go: "Read and send" };
}

export function Everyone({ month, onMonth, onOpen }: { month: string; onMonth: (m: string) => void; onOpen: (id: string, tab?: string) => void }) {
  const { data, error, reload } = useFast<All>(`/api/studio?month=${month}`), pictures = usePictures();
  const here = lagosToday().slice(0, 7), months = [0, 1, 2].map((n) => addMonths(here, n));
  const list = (data?.clients ?? []).map((c) => ({ c, n: needs(c) })).sort((a, b) => a.n.rank - b.n.rank || a.c.label.localeCompare(b.c.label));
  const planned = list.filter((x) => x.c.plan).length, total = list.reduce((t, x) => t + (x.c.plan?.total ?? 0), 0), yes = list.filter((x) => x.c.plan?.status === "approved" || x.c.plan?.drafted).length;
  const first = new Date(`${month}-01T00:00:00Z`), count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();

  return <div className="grid gap-5">
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="mr-auto min-w-0"><h1 className="text-[26px] font-semibold leading-tight tracking-[-.02em] sm:text-[30px]">{monthName(month)} for everyone</h1>
        <p className="mt-1 text-[14.5px] text-[#555]">{!data ? "Getting every client's month" : planned ? `${planned} of ${list.length} clients planned, ${total} posts, ${yes} ${yes === 1 ? "month" : "months"} agreed` : `${list.length} clients, nothing planned yet`}</p></div>
      <Switcher label="Month" items={months.map((m) => [m, monthName(m)] as const)} value={month} onChange={onMonth} />
    </div>
    {error && !data && <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-5 text-[14.5px]">{error}<Btn onClick={reload}>Try again</Btn></div>}
    {!data && !error && <div className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex h-[92px] items-center gap-4 border-b border-[#EEE] px-5 last:border-0"><span className="h-11 w-11 animate-pulse rounded-full bg-[#EDEDED]" /><span className="h-4 w-40 animate-pulse rounded bg-[#EDEDED]" /><span className="ml-auto h-6 w-1/2 animate-pulse rounded bg-[#F2F2F2]" /></div>)}</div>}
    {data && <>
      <ul className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{list.map(({ c, n }) => {
        const by = new Map((c.plan?.days ?? []).map((d) => [d.d, d.s])), go = () => onOpen(c.id, n.tab), wk = planWeeks((c.plan?.days ?? []).map((d) => ({ date: d.d }))).length;
        return <li key={c.id} className="border-b border-[#EEE] last:border-0"><button type="button" onClick={go} onPointerEnter={() => warm(`/api/studio?client=${c.id}&month=${month}`)} onFocus={() => warm(`/api/studio?client=${c.id}&month=${month}`)} className="group grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2.5 px-4 py-4 text-left hover:bg-[#FAFAFA] sm:px-5 lg:grid-cols-[minmax(190px,250px)_1fr_minmax(196px,auto)]">
          <span className="flex min-w-0 items-center gap-3.5"><Face src={pictures[c.id]} name={c.username} size={44} /><span className="min-w-0"><b className="block truncate text-[15.5px] font-semibold">{c.label}</b><span className="block truncate text-[13px] text-[#666] max-sm:hidden">{c.plan?.name || `@${c.username}`}</span><span className={`block truncate text-[13.5px] sm:hidden ${n.rank === 0 ? "font-medium text-[#B3261E]" : n.rank >= 6 ? "text-[#1F7A3A]" : "text-[#555]"}`}>{n.say}</span></span></span>
          {/* Every day of the month, so a gap can be seen without reading. */}
          <span className="order-3 col-span-2 flex min-w-0 items-center gap-[3px] lg:order-none lg:col-span-1" role="img" aria-label={c.plan ? `${c.plan.total} posts over ${wk} weeks` : "No posts planned"}>{Array.from({ length: count }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, "0")}`, s = by.get(d), now = d === data.today; return <span key={d} title={`${i + 1}${s ? `, ${DOT_NAME.find(([k]) => k === s)?.[1] ?? "Idea"}` : ""}`} className={`flex h-[26px] min-w-0 flex-1 items-center justify-center rounded-[6px] text-[11px] font-medium tabular-nums max-lg:max-w-none lg:max-w-[28px] ${s ? DOT[s] : now ? "bg-[#DCDCDC]" : d < data.today ? "bg-[#F7F7F7]" : "bg-[#F0F0F0]"}`}>{s ? <span className="max-sm:hidden">{i + 1}</span> : null}</span>; })}</span>
          <span className="flex items-center justify-end gap-3"><span className="text-right max-sm:hidden"><span className={`block text-[13.5px] font-medium ${n.rank === 0 ? "text-[#B3261E]" : n.rank >= 6 ? "text-[#1F7A3A]" : ""}`}>{n.say}</span><span className="hidden text-[13px] text-[#666] underline-offset-4 group-hover:text-[#0E0E0E] group-hover:underline sm:block">{n.go}</span></span><span className="text-[#999] group-hover:text-[#0E0E0E]"><Icon n="next" size={17} /></span></span>
        </button></li>; })}</ul>
      <p className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-[13px] text-[#555]">{DOT_NAME.map(([k, l]) => <span key={k} className="inline-flex items-center gap-2"><i className={`h-3.5 w-3.5 rounded-[4px] ${DOT[k]}`} />{l}</span>)}</p>
    </>}
  </div>;
}
