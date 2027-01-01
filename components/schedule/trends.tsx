"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { shortNumber } from "@/components/schedule/calendar";
import type { Post } from "@/components/schedule/types";
import type { ClientGroup } from "@/lib/schedule/client-groups";
import type { Moment } from "@/lib/growth/moments";
import type { Search } from "@/lib/growth/searches";

/**
 * Schedule: reasons to post now. Days everybody knows are coming, fast-rising
 * trends that fit a client's brand, and what Nigeria is searching for today.
 * Anything here can go to the client to approve in their portal, or straight
 * onto the calendar as a draft.
 */

type Pitch = { id: string; instagram_account_id: string; source_id: string; title: string; url: string; channel: string; views: number | null; per_hour: number | null; fit: number; why: string; idea: string; caption: string; added_by: "scan" | "team"; status: string; client_note: string | null; created_at: string; post_id: string | null };
type Now = { moments: Moment[]; searches: Search[]; voices: string[] };
type Asking = { title: string; sub: string; go: (client: string) => void };

const STATUS: Record<string, string> = { sent: "Waiting for the client", accepted: "The client said yes", declined: "The client passed", drafted: "Draft made" };
const DAY = 86_400_000;
const asDay = (iso: string) => new Date(`${iso}T12:00:00`);
const until = (iso: string, now: number) => { const n = Math.round((asDay(iso).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY); return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`; };
const btn = "h-11 rounded-xl px-4 text-[14px] font-medium disabled:opacity-50";

/** Did trend posts do better than this client's other posts? Said only when there is enough to go on. */
export function trendPay(posts: Post[]): { times: number; n: number } | null {
  const reach = (p: Post) => p.results?.reach ?? p.results?.views ?? null;
  const out = posts.filter((p) => p.status === "PUBLISHED" && reach(p) != null), mean = (l: Post[]) => l.reduce((t, p) => t + reach(p)!, 0) / l.length;
  const trend = out.filter((p) => p.tags?.includes("Trend")), other = out.filter((p) => !p.tags?.includes("Trend"));
  if (trend.length < 3 || other.length < 5 || !mean(other)) return null;
  return { times: Math.round((mean(trend) / mean(other)) * 10) / 10, n: trend.length };
}

export default function Trends({ clients, only, posts, onCount, onDrafted }: { /** Clients with Instagram. */ clients: ClientGroup[]; /** Set while one client is open. */ only: ClientGroup | null; posts: Post[]; onCount?: (n: number) => void; onDrafted: () => void }) {
  const key = only?.account?.id ?? "";
  const [allDays, setAllDays] = useState(false);
  const [pitches, setPitches] = useState<Pitch[] | null>(null);
  const [now, setNow] = useState<Now | null>(null);
  const [clock] = useState(() => Date.now());
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", url: "", note: "" });
  const nameOf = useCallback((id: string) => clients.find((c) => c.account?.id === id)?.label ?? "Client", [clients]);

  const load = useCallback(() => fetch(`/api/trends${only?.account ? `?client=${only.account.id}` : ""}`).then((r) => r.json()).then((p) => { const l = (p.success ? p.data : []) as Pitch[]; setPitches(l); onCount?.(l.filter((x) => x.status === "new").length); }).catch(() => setPitches([])), [only, onCount]);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);
  useEffect(() => { fetch("/api/trends?view=now").then((r) => r.json()).then((p) => setNow(p.success ? p.data : { moments: [], searches: [], voices: [] })).catch(() => setNow({ moments: [], searches: [], voices: [] })); }, []);

  const shown = [...(pitches ?? [])].sort((a, b) => Number(b.status === "new") - Number(a.status === "new") || b.created_at.localeCompare(a.created_at)), pay = useMemo(() => trendPay(posts.filter((p) => !key || p.instagramAccountId === key)), [posts, key]);

  async function act(action: string, body: Record<string, unknown>, done: string | ((d: { found?: number }) => string), tag = action) {
    setBusy(tag); setSay(null); setAsking(null);
    const r = await fetch("/api/trends", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...body }) }).catch(() => null);
    const p = await r?.json().catch(() => null);
    setBusy("");
    if (!r?.ok || !p?.success) { setSay({ bad: true, text: p?.error ?? "No answer. Check the internet and try again." }); return false; }
    setSay({ text: typeof done === "string" ? done : done(p.data) });
    if (action === "draft") onDrafted();
    void load();
    return true;
  }
  /** Runs for the client in view, or asks which one first. */
  const forClient = (title: string, sub: string, go: (client: string) => void) => (key ? go(key) : setAsking({ title, sub, go }));
  const ideas = (m: Moment) => forClient(m.name, "Whose ideas do you want?", (c) => { void act("moment", { client: c, moment: m.id }, `Three ideas for ${m.name}, for ${nameOf(c)}.`, `moment:${m.id}`); });
  const check = (s: Search) => forClient(s.term, "Check it against whose brand?", (c) => { void act("add", { client: c, title: s.term, url: s.url, note: s.headline }, `It fits ${nameOf(c)}. Added to their ideas.`, `search:${s.id}`); });
  const scan = () => forClient("Find trends now", "For which client?", (c) => { void act("scan", { client: c }, (d) => (d.found ? `${d.found} new for ${nameOf(c)}.` : `Nothing new fits ${nameOf(c)} right now.`)); });
  const field = "h-11 w-full rounded-xl border border-[#DADADA] px-3 text-[14px] outline-none focus:border-[#0E0E0E]";

  return <div className="flex flex-col gap-6">
    <div className="flex items-center gap-3">
      <h2 className="text-[18px] font-semibold max-lg:sr-only">Reasons to post</h2>
      <div className="flex gap-2 max-lg:w-full lg:ml-auto"><button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding} className={`${btn} border border-[#DADADA] bg-white hover:border-[#0E0E0E] max-lg:flex-1`}>Add one I saw</button><button type="button" disabled={!!busy} onClick={scan} className={`${btn} bg-[#0E0E0E] text-white max-lg:flex-1`}>{busy === "scan" ? "Looking" : "Find trends now"}</button></div>
    </div>

    {adding && <form className="grid gap-2.5 rounded-2xl border border-border bg-white p-4 lg:grid-cols-[1.4fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); const f = form; forClient("Add this trend", "Check it against whose brand?", (c) => { void act("add", { client: c, ...f }, `It fits ${nameOf(c)}. Added.`).then((ok) => { if (ok) { setAdding(false); setForm({ title: "", url: "", note: "" }); } }); }); }}>
      <input className={field} required minLength={4} maxLength={300} aria-label="The trend" placeholder="The trend, in a few words" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <input className={field} inputMode="url" aria-label="Link to an example" placeholder="Link, if you have one" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
      <input className={field} maxLength={300} aria-label="How people are using it" placeholder="How people are using it" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      <button type="submit" disabled={!!busy} className={`${btn} bg-[#FFD701] font-semibold`}>{busy === "add" ? "Checking" : "Check the fit"}</button></form>}
    {say && <p role={say.bad ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-[14px] font-medium ${say.bad ? "bg-[#FDECEA] text-[#8A1C1C]" : "bg-[#E7F5EA] text-[#1F5A2E]"}`}>{say.text}</p>}

    <section aria-label="Coming up"><div className="mb-2.5 flex items-center justify-between"><h2 className="text-[16px] font-semibold">Coming up</h2>{(now?.moments.length ?? 0) > 4 && <button type="button" aria-expanded={allDays} onClick={() => setAllDays(!allDays)} className="text-[14px] font-medium underline underline-offset-4 max-lg:hidden">{allDays ? "Show fewer" : "See all"}</button>}</div>
      {!now ? <div className="h-[104px] animate-pulse rounded-2xl bg-[#EDEDED]" /> : <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1.5 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">{now.moments.map((m, i) => { const d = asDay(m.date), on = busy === `moment:${m.id}`; return <button key={m.id} type="button" disabled={!!busy} onClick={() => ideas(m)} className={`group flex w-[216px] shrink-0 items-center gap-3 rounded-2xl border border-border bg-white p-3 text-left hover:border-[#0E0E0E] disabled:opacity-60 lg:w-auto ${i >= 4 && !allDays ? "lg:hidden" : ""}`}>
        <span className="flex h-[58px] w-[50px] shrink-0 flex-col items-center justify-center rounded-xl bg-[#F4F4F4] group-hover:bg-[#FFF0A3]"><b className="text-[20px] font-semibold leading-none">{d.getDate()}</b><span className="mt-1 text-[12px] text-[#666]">{d.toLocaleDateString("en-NG", { month: "short" })}</span></span>
        <span className="min-w-0"><span className="line-clamp-3 text-[14px] font-medium leading-snug">{m.name}</span><span className="block text-[12.5px] text-[#666]">{on ? "Writing ideas" : `${until(m.date, clock)}${m.expected ? ", expected" : ""}`}</span></span></button>; })}</div>}
    </section>

    <section aria-label="Ideas"><div className="mb-2.5 flex items-baseline gap-3"><h2 className="text-[16px] font-semibold">{key ? `Ideas for ${nameOf(key)}` : "Ideas ready to use"}</h2>{pay && <span className="text-[13.5px] text-[#555]">Trend posts reached {pay.times}x the usual, over {pay.n} posts</span>}</div>
      {busy.startsWith("moment:") && <p role="status" className="mb-3 rounded-xl bg-[#FFF9DB] px-4 py-3 text-[14px]">Writing three ideas. This can take half a minute.</p>}
      {pitches === null ? <div className="h-36 animate-pulse rounded-2xl bg-[#EDEDED]" /> : !shown.length ? <p className="rounded-2xl border border-border bg-white px-5 py-7 text-center text-[14px] text-[#555]">{key && now && !now.voices.includes(key) ? <>{nameOf(key)} has no brand voice yet, so trends cannot be judged for them. <a href="/growth-studio" className="font-medium text-[#0E0E0E] underline underline-offset-4">Set it up</a></> : "Nothing waiting. Tap a day above for three ideas, or find trends now."}</p>
        : <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{shown.map((p) => { const day = p.source_id.match(/^date:(\d{4}-\d{2}-\d{2}):/)?.[1], left = Math.max(0, Date.parse(p.created_at) + 3 * DAY - clock);
          const urgent = !day && p.status === "new" && left < DAY;
          return <article key={p.id} className="flex flex-col rounded-2xl border border-border bg-white p-4">
            <p className="flex flex-wrap items-center gap-x-2.5 text-[13px] text-[#666]">{!key && <span className="font-medium text-[#0E0E0E]">{nameOf(p.instagram_account_id)}</span>}{STATUS[p.status] ? <span className={`font-medium ${p.status === "accepted" ? "text-[#1F7A3A]" : ""}`}>{STATUS[p.status]}</span> : <span className={urgent ? "font-medium text-[#B23A0A]" : ""}>{day ? until(day, clock) : left < DAY ? "Fades today" : `Good for ${Math.ceil(left / DAY)} days`}</span>}{!day && p.fit > 0 && <span>{p.fit}% fit</span>}</p>
            <h3 className="mt-1 text-[15.5px] font-semibold leading-snug">{p.title}</h3>
            <p className="mt-1.5 text-[14px] leading-relaxed">{p.idea}</p>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#666]">{p.why}{p.url && <> <a href={p.url} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-medium text-[#0E0E0E] underline underline-offset-4">See it</a></>}{p.per_hour ? `, ${shortNumber(p.per_hour)} views an hour` : ""}</p>
            {p.caption && <details className="mt-2 text-[14px]"><summary className="cursor-pointer font-medium">Caption</summary><p className="mt-1.5 whitespace-pre-line leading-relaxed text-[#3E3E3E]">{p.caption}</p></details>}
            {p.client_note && <p className="mt-2 rounded-xl bg-[#F5F5F5] px-3 py-2 text-[13.5px]">They said: {p.client_note}</p>}
            <div className="mt-auto flex items-center gap-2 pt-3.5">{p.post_id ? <span className="text-[14px] font-medium text-[#1F7A3A]">On the calendar as a draft</span> : <>
              {p.status !== "declined" && <button type="button" disabled={!!busy} onClick={() => void act("draft", { id: p.id }, day ? `Draft made for ${asDay(day).toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" })}.` : "Draft made for tomorrow at 10 am.", p.id)} className={`${btn} bg-[#FFD701] font-semibold`}>{busy === p.id ? "Making it" : "Make a draft"}</button>}
              {p.status === "new" && <button type="button" disabled={!!busy} onClick={() => void act("send", { id: p.id }, "Sent. It is in their portal now, and you get an email when they answer.")} className={`${btn} border border-[#DADADA] hover:border-[#0E0E0E]`}>Ask the client</button>}
              <button type="button" disabled={!!busy} aria-label={`Remove ${p.title}`} title="Remove" onClick={() => void act("dismiss", { id: p.id }, "Removed.")} className="ml-auto flex h-11 w-11 items-center justify-center rounded-xl text-[#777] hover:bg-[#F2F2F2]"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button></>}</div>
          </article>; })}</div>}
    </section>

    {/* On a match day almost everything is football; two leftovers are not worth a section. */}
    {(now?.searches.length ?? 0) >= 3 && now && <section aria-label="Searches"><h2 className="mb-2.5 text-[16px] font-semibold">What Nigeria is searching for today</h2>
      <ul className="overflow-hidden rounded-2xl border border-border bg-white lg:grid lg:grid-cols-2">{now.searches.slice(0, 10).map((s) => <li key={s.id} className="flex min-h-[60px] items-center gap-3 border-b border-[#EEE] px-4 py-2.5 last:border-0 lg:odd:border-r"><a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{s.term}</span>{s.headline && <span className="block truncate text-[13px] text-[#666]">{s.headline}</span>}</a>{s.traffic > 0 && <span className="shrink-0 text-[13px] text-[#666]">{shortNumber(s.traffic)}+</span>}<button type="button" disabled={!!busy} onClick={() => check(s)} className="h-10 shrink-0 rounded-lg border border-[#DADADA] px-3 text-[13px] font-medium hover:border-[#0E0E0E] disabled:opacity-50">{busy === `search:${s.id}` ? "Checking" : "Does it fit?"}</button></li>)}</ul>
      <p className="mt-2 text-[13px] text-[#666]">From Google. Read the story before you use it.</p></section>}

    {asking && <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onClick={() => setAsking(null)} onKeyDown={(e) => e.key === "Escape" && setAsking(null)}><div role="dialog" aria-modal="true" aria-label={asking.title} onClick={(e) => e.stopPropagation()} className="w-full rounded-t-[22px] bg-white p-5 pb-[calc(20px+env(safe-area-inset-bottom))] sm:max-w-[440px] sm:rounded-[20px]"><h2 className="text-[18px] font-semibold">{asking.title}</h2><p className="text-[13.5px] text-[#555]">{asking.sub}</p>
      <div className="mt-3 grid max-h-[52dvh] gap-1 overflow-y-auto">{clients.map((c, i) => { const voice = now?.voices.includes(c.account!.id); return <button key={c.key} type="button" autoFocus={i === 0} onClick={() => asking.go(c.account!.id)} className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 text-left text-[14.5px] font-medium hover:bg-[#FFF6C9] focus-visible:bg-[#FFF6C9] focus-visible:outline-none">{c.label}{!voice && <span className="text-[12.5px] font-normal text-[#8A5A00]">No brand voice yet</span>}</button>; })}</div></div></div>}
  </div>;
}
