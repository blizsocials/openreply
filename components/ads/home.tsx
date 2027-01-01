"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdRules from "@/components/ads/ad-rules";
import PinterestAds from "@/components/ads/pinterest-ads";
import { ACCOUNT_KEY, cash, ICON } from "@/components/ads/ad-builder";
import { Promote } from "@/components/ads/promote";
import { Audiences, Clients, Numbers, Plans, Rivals, Tracking } from "@/components/ads/studio-tools";
import { AcademyWorkflows, Alerts, Changes, Hygiene, Launch, Manage, Overview, Scores } from "@/components/ads/tools";
import { api, Logo, Switch, useLoad } from "@/components/flows/ui";
import { NETWORK_NAMES, NETWORKS } from "@/lib/ads/plan";
import type { AdAccount } from "@/lib/meta/ads";
import type { ManagedCampaign, ScoredCreative } from "@/lib/meta/ads-tools";
import type { Recommendation } from "@/lib/meta/ads-insights";

type Tab = "today" | "clients" | "overview" | "scores" | "rivals" | "numbers" | "plans" | "promote" | "launch" | "audiences" | "pinterest" | "manage" | "rules" | "hygiene" | "tracking" | "alerts" | "changes" | "workflows";
const ICONS: Record<string, string> = {"overview": "M4 20V10M10 20V4M16 20v-7M21 20H3", "scores": "M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8", "rivals": "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", "numbers": "M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01", "reports": "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6", "new": "M12 5v14M5 12h14", "promote": "M4 10v4h3l8 5V5l-8 5zM19 9a4 4 0 0 1 0 6", "launch": "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4", "plans": "M6 4h12v16l-6-4-6 4z", "audiences": "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-3.500 2.700-6 6-6s6 2.500 6 6M16 4.500a3.500 3.500 0 0 1 0 6M18 14.500c2 .8 3 2.800 3 5.500", "pinterest": "M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z", "manage": "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4", "rules": "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4", "hygiene": "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM6.500 6.500l11 11", "tracking": "M4 5h16v11H4zM9 20h6M12 16v4M8 10l2.500 2.500L16 8", "alerts": "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4", "workflows": "M5 4h14v11H9l-4 4z", "changes": "M12 7v5l3 2M4 12a8 8 0 1 0 3-6.200M4 4v4h4"};
const Ic = ({ n }: { n: string }) => <span className="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICONS[n]} /></svg></span>;
type Entry = { id?: Tab; href?: string; label: string; about: string };
/** Two plain pages and three short menus. Everything else lives one tap away. */
const MENU: { title: string; list: Entry[] }[] = [
  { title: "Results", list: [
    { id: "overview", label: "Numbers", about: "Every campaign, for any dates" }, { id: "scores", label: "Best ads", about: "What converts best" },
    { id: "rivals", label: "Competitor ads", about: "What others are running now" }, { id: "numbers", label: "Profit calculator", about: "What a customer is worth" }, { href: "/reports", label: "Client reports", about: "Ready to send" }] },
  { title: "Create", list: [
    { href: "/ads/new", label: "New ad", about: "Easy or Detailed, five networks" }, { id: "promote", label: "Promote a post", about: "Boost an Instagram post" }, { id: "launch", label: "Many at once", about: "Upload a batch of ads" },
    { id: "plans", label: "Saved ads", about: "Drafts and ads you built here" }, { id: "audiences", label: "Audiences", about: "People who know the client" }, { id: "pinterest", label: "Pinterest ads", about: "Drafts on Pinterest" }] },
  { title: "Manage", list: [
    { id: "manage", label: "Campaigns", about: "Budgets, on and off" }, { id: "rules", label: "Money rules", about: "Limits that protect the budget" }, { id: "hygiene", label: "Rejected ads", about: "What Meta refused, and why" },
    { id: "tracking", label: "Website tracking", about: "Can Meta see the sales?" }, { id: "alerts", label: "Alerts", about: "Who gets told, and when" }, { id: "workflows", label: "Follow up", about: "What happens after a lead comes in" }, { id: "changes", label: "Who changed what", about: "History of this account" }] },
];
const ALL: Entry[] = [{ id: "today", label: "Ads", about: "" }, { id: "clients", label: "All clients", about: "This month, against what each client agreed to spend" }, ...MENU.flatMap((m) => m.list)];
/** These work without a Facebook ad account. */
const FREE: Tab[] = ["plans", "numbers", "pinterest", "workflows", "rivals"];
const OLD: Tab[] = ["overview", "manage", "launch", "scores", "rules", "alerts", "hygiene", "changes", "pinterest", "workflows"];

export default function AdsHome() {
  const [tab, setTab] = useState<Tab>("today");
  const [menu, setMenu] = useState("");
  const accounts = useLoad<AdAccount[]>("/api/ads/accounts");
  const [picked, setPicked] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), t = q.get("tab") ?? (q.get("platform") === "pinterest" ? "pinterest" : "");
    if (ALL.some((x) => x.id === t)) queueMicrotask(() => setTab(t as Tab));
    try { const k = window.localStorage.getItem(ACCOUNT_KEY); if (k) queueMicrotask(() => setPicked(k)); } catch { /* first account */ }
  }, []);
  const go = (t: Tab) => { setTab(t); setMenu(""); window.history.replaceState(null, "", `/ads?tab=${t}`); document.querySelector("main")?.scrollTo({ top: 0 }); };
  const acct = accounts.data?.find((a) => a.id === picked) ?? accounts.data?.[0];
  const choose = (id: string) => { setPicked(id); try { window.localStorage.setItem(ACCOUNT_KEY, id); } catch { /* not remembered */ } };
  const cur = acct?.currency;
  const here = ALL.find((x) => x.id === tab);
  const blocked = !acct && !FREE.includes(tab);

  return (
    <div className="fx pb-10">
      <div className="fx-row fx-wrap relative mb-5">
        <nav className="fx-nav" aria-label="Ads pages" onKeyDown={(e) => { if (e.key === "Escape") setMenu(""); }}>
          <button type="button" aria-current={tab === "today" ? "page" : undefined} onClick={() => go("today")}>Today</button><button type="button" aria-current={tab === "clients" ? "page" : undefined} onClick={() => go("clients")}>Clients</button>
          {MENU.map((g) => { const on = g.list.some((x) => x.id === tab); return <div key={g.title} className="relative"><button type="button" aria-haspopup="true" aria-expanded={menu === g.title} aria-current={on} onClick={() => setMenu(menu === g.title ? "" : g.title)}>{g.title}<span className="car" /></button>
            {menu === g.title && <div className="fx-drop"><p>{g.title}</p>{g.list.map((x) => { const inner = <><Ic n={x.id ?? (x.href === "/reports" ? "reports" : "new")} /><span className="min-w-0"><b>{x.label}</b><span className="fx-s fx-g">{x.about}</span></span></>; return x.href ? <Link key={x.label} href={x.href}>{inner}</Link> : <button key={x.label} type="button" aria-current={tab === x.id ? "page" : undefined} onClick={() => go(x.id!)}>{inner}</button>; })}</div>}</div>; })}
          {menu && <div className="fx-veil2 fixed inset-0 z-30" onClick={() => setMenu("")} />}
        </nav><span className="fx-sp fx-desk" />
        {accounts.data && accounts.data.length > 0 && tab !== "clients" && tab !== "pinterest" && <span className="fx-pick" style={{ padding: "7px 13px", fontWeight: 500 }}><span className="max-w-[170px]">{acct?.name}</span><select value={acct?.id} aria-label="Ad account" onChange={(e) => choose(e.target.value)}>{accounts.data.map((a) => <option key={a.id} value={a.id}>{a.name}{a.business ? `, ${a.business}` : ""}</option>)}</select></span>}
        <Link href="/ads/new" className="fx-btn fx-desk">Create an ad</Link>{["today", "clients", "scores", "plans", "overview"].includes(tab) && <Link href="/ads/new" className="fx-btn fx-fab">Create an ad</Link>}</div>
      {tab !== "today" && <div className="mb-5"><h1>{here?.label}</h1><p className="fx-g mt-1">{here?.about}</p></div>}
      <div>
        <div className={`min-w-0${OLD.includes(tab) ? " fx-old" : ""}`}>
          {blocked ? (accounts.loading ? <div className="fx-dark h-[calc(300px*var(--k))] animate-pulse" aria-label="Loading" /> : accounts.error ? <div className="fx-dark p-8 sm:p-10"><h2>Ads need permission to see your ad accounts</h2><p className="mt-3 max-w-xl" style={{ color: "#D0D0D0" }}>Sign in with the Facebook profile that manages your clients’ ad accounts, and tick every ad account and Page on the permission screen.</p><p className="fx-s mt-3" style={{ color: "#D0D0D0" }}>{accounts.error}</p><a className="fx-btn mt-6" href="/api/facebook/connect">Connect Facebook for ads</a></div> : <div className="fx-card p-8"><h2>No ad account is shared with this Facebook profile yet</h2><p className="fx-g mt-2 max-w-xl">Ask each client to add Blizsocials as a partner on their ad account in Business Manager, then connect Facebook again.</p></div>)
            : tab === "today" ? <Today key={acct!.id} account={acct!.id} go={go} />
            : tab === "clients" ? <Clients open={(id, t) => { choose(id); go(t as Tab); }} />
            : tab === "overview" ? <Overview account={acct!.id} />
            : tab === "scores" ? <><Winners key={acct!.id} account={acct!.id} currency={cur} /><Scores account={acct!.id} currency={cur} /></>
            : tab === "rivals" ? <Rivals account={acct?.id ?? ""} client={acct?.name ?? "this client"} />
            : tab === "numbers" ? <Numbers account={acct?.id ?? ""} currency={cur ?? "NGN"} />
            : tab === "plans" ? <Plans />
            : tab === "promote" ? <Promote key={acct!.id} account={acct!.id} accountName={acct!.name} currency={cur} manage={() => go("manage")} />
            : tab === "launch" ? <Launch account={acct!.id} />
            : tab === "audiences" ? <Audiences key={acct!.id} account={acct!.id} />
            : tab === "manage" ? <Manage account={acct!.id} currency={cur} />
            : tab === "rules" ? <AdRules account={acct!.id} currency={cur} />
            : tab === "pinterest" ? <PinterestAds />
            : tab === "workflows" ? <AcademyWorkflows />
            : tab === "alerts" ? <Alerts />
            : tab === "hygiene" ? <Hygiene account={acct!.id} currency={cur} />
            : tab === "tracking" ? <Tracking account={acct!.id} />
            : <Changes account={acct!.id} />}
        </div>
      </div>
    </div>
  );
}

type TodayData = { currency: string; mainLabel: string; recs: Recommendation[]; pacing: { today: number; yesterday: number; weekAvg: number; projectedMonth: number; activeBudgets: number } };
const RANK = { urgent: 0, act: 1, opportunity: 2, info: 3 } as const;

function Today({ account, go }: { account: string; go: (t: Tab) => void }) {
  const t = useLoad<TodayData>(`/api/ads/today?adAccountId=${account}`);
  const s = useLoad<ManagedCampaign[]>(`/api/ads/structure?adAccountId=${account}`);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const d = t.data, cur = d?.currency ?? "NGN", m = (v: number) => cash(v, cur);
  const camps = useMemo(() => (s.data ?? []).filter((c) => c.spend > 0 || c.status === "ACTIVE").slice(0, 12), [s.data]);
  const spent = camps.reduce((a, c) => a + c.spend, 0), most = Math.max(1, ...camps.map((c) => c.spend));
  // A paused campaign that brought the same thing for much less than the one still running.
  const swap = (() => {
    const ok = camps.filter((c) => c.results >= 5);
    for (const live of ok.filter((c) => c.status === "ACTIVE")) { const better = ok.find((c) => c.status !== "ACTIVE" && c.objective === live.objective && c.spend / c.results <= (live.spend / live.results) * 0.6); if (better) return { live, better }; }
    return null;
  })();
  const recs = (d?.recs ?? []).filter((r) => !gone.includes(r.title)).sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  const lead = recs.find((r) => r.severity !== "info");

  async function change(id: string, text: string, what: () => Promise<unknown>, done: string, title?: string) {
    if (!window.confirm(`${text}\n\nThis changes the live ad account.`)) return;
    setBusy(id); setMsg(null);
    try { await what(); setMsg({ ok: true, text: done }); if (title) setGone((g) => [...g, title]); s.reload(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(""); }
  }
  const act = (r: Recommendation) => { const a = r.action!; return change(a.id, `${a.label}?\n\n${r.why}`, () => (a.type === "pause" ? api("/api/ads/status", { body: { id: a.id, status: "PAUSED" } }) : api("/api/ads/budget", { body: { id: a.id, amount: a.value } })), a.type === "pause" ? "Paused." : "Budget raised.", r.title); };
  const flip = (c: ManagedCampaign) => { const on = c.status === "ACTIVE"; return change(c.id, `${on ? "Pause" : "Turn on"} “${c.name}”?${on ? "" : ` It can spend up to ${c.dailyBudget ? m(c.dailyBudget) : "its set budget"} a day.`}`, () => api("/api/ads/status", { body: { id: c.id, status: on ? "PAUSED" : "ACTIVE" } }), `“${c.name}” is now ${on ? "paused" : "on"}.`); };
  const each = (c: ManagedCampaign) => c.spend / c.results;

  return (
    <div className="grid gap-7">
      {msg && <p role="status" className={`fx-note ${msg.ok ? "ok" : "bad"}`}>{msg.text}</p>}
      <section className="fx-dark p-7 sm:p-10" aria-label="What to do first">
        {t.loading || s.loading ? <div className="h-[calc(150px*var(--k))]"><p>Checking every campaign and ad from the last 7 days…</p></div>
          : t.error ? <><h2>Meta did not answer</h2><p className="mt-2" style={{ color: "#D0D0D0" }}>{t.error}</p><button type="button" className="fx-btn mt-5" onClick={t.reload}>Try again</button></>
          : swap ? <div className="grid items-center gap-8 lg:grid-cols-2"><div><h1>Your cheaper campaign is switched off</h1><p className="mt-3 max-w-lg" style={{ color: "#D0D0D0" }}>It brought results at {m(each(swap.better))} each. The one still running pays {m(each(swap.live))}. Compare the quality of the people first, then decide.</p><div className="fx-row fx-wrap mt-6"><button type="button" className="fx-btn" onClick={() => go("manage")}>Open both</button><button type="button" className="fx-btn ghost" onClick={() => go("overview")}>Compare the results</button></div></div>
            <div className="grid gap-5">{([[swap.live, "running", "#fff", 100], [swap.better, "paused", "#FFD700", Math.max(18, (each(swap.better) / each(swap.live)) * 100)]] as const).map(([c, st, bg, w]) => <div key={c.id}><div className="fx-row mb-2"><span className="fx-b fx-sp truncate">{c.name}, {st}</span><span className="fx-s" style={{ color: "#D0D0D0" }}>{c.results} results</span></div><div className="flex items-center gap-3"><span className="flex h-12 items-center rounded-xl px-4 text-black" style={{ width: `${w}%`, background: bg }}><b className="fx-m whitespace-nowrap text-[calc(19px*var(--f))]">{m(each(c))}</b></span></div></div>)}</div></div>
          : lead ? <div className="max-w-3xl"><h1>{lead.title}</h1><p className="mt-3" style={{ color: "#D0D0D0" }}>{lead.why}</p><div className="fx-row fx-wrap mt-6">{lead.action ? <button type="button" className="fx-btn" disabled={!!busy} onClick={() => act(lead)}>{busy === lead.action.id ? "Doing it…" : lead.action.label}</button> : <Link className="fx-btn" href="/ads/new">Make a fresh ad</Link>}<button type="button" className="fx-btn ghost" onClick={() => go("overview")}>See the numbers</button></div></div>
          : <div className="max-w-3xl"><h1>Nothing needs you right now</h1><p className="mt-3" style={{ color: "#D0D0D0" }}>No ad is losing money, no limit is close, and nobody is tired of an ad. A good time to test something new.</p><div className="fx-row fx-wrap mt-6"><Link className="fx-btn" href="/ads/new">Create an ad</Link><button type="button" className="fx-btn ghost" onClick={() => go("rivals")}>See what competitors run</button></div></div>}
      </section>

      {d && <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Spending">{([["Spent today", d.pacing.today], ["Yesterday", d.pacing.yesterday], ["A day, on average this week", d.pacing.weekAvg], ["A month at this pace", d.pacing.projectedMonth]] as const).map(([l, x]) => <div key={l} className="fx-card p-5"><p className="fx-s fx-g">{l}</p><p className="fx-m mt-1 text-[calc(23px*var(--f))]">{m(x)}</p></div>)}</section>}

      <div className="grid items-start gap-7 2xl:grid-cols-[minmax(0,1fr)_260px]">
        <section className="fx-card p-6 sm:p-7"><h2 className="mb-4">{spent > 0 ? `Where ${m(spent)} went in the last 7 days` : "Your campaigns"}</h2>
          {s.error && <p className="fx-note bad">{s.error}</p>}{s.loading && <p className="fx-g">Loading campaigns…</p>}{s.data && !camps.length && <p className="fx-g">Nothing has run in the last 7 days.</p>}
          {camps.map((c) => <div key={c.id} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t border-[#E3E3E3] py-3.5 lg:grid-cols-[40px_minmax(0,1.1fr)_minmax(0,1.3fr)_76px_96px]"><Switch on={c.status === "ACTIVE"} disabled={busy === c.id} label={c.name} onChange={() => void flip(c)} /><div className="min-w-0"><p className="fx-b truncate" title={c.name}>{c.name}</p><p className="fx-s fx-g">{c.dailyBudget ? `${m(c.dailyBudget)} a day, ` : ""}{c.status === "ACTIVE" ? "running" : "paused"}</p></div>
            <div className="order-last col-span-3 flex items-center gap-3 lg:order-none lg:col-span-1"><span className="h-[calc(20px*var(--k))] rounded-md" style={{ width: `${Math.max(1, (c.spend / most) * 68)}%`, background: swap?.better.id === c.id ? "#FFD700" : "#000" }} /><span className="fx-b whitespace-nowrap">{m(c.spend)}</span></div>
            <span className="hidden text-right lg:block">{c.results ? `${c.results.toLocaleString()} results` : ""}</span><span className="fx-m text-right text-[calc(17px*var(--f))]">{c.results ? `${m(each(c))} each` : <span className="fx-s fx-g" style={{ fontFamily: "var(--font-poppins)", fontWeight: 400 }}>No messages, leads or sales</span>}</span></div>)}
          <div className="fx-row fx-wrap mt-4 border-t border-[#E3E3E3] pt-4"><button type="button" className="fx-link" onClick={() => go("manage")}>Budgets and ad sets</button><span className="fx-sp" /><button type="button" className="fx-link" onClick={() => go("rules")}>Rules that protect the money</button></div></section>
        <aside className="fx-card p-6"><h2 className="mb-2">Ad networks</h2>{NETWORKS.map((n) => <div key={n} className="fx-st"><Logo id={ICON[n]} size={25} /><div className="fx-sp"><span className="fx-b">{NETWORK_NAMES[n]}</span><div className="fx-s fx-g">{{ meta: "Working", google: "Search, Maps and YouTube. Plan now", tiktok: "Plan now, launch when connected", snapchat: "Plan now, launch when connected", pinterest: "Drafts only for now" }[n]}</div></div><Link className="fx-link fx-s" aria-label={`Create an ad on ${NETWORK_NAMES[n]}`} href={`/ads/new?network=${n}`}>Create</Link></div>)}</aside>
      </div>

      {recs.length > (lead && !swap ? 1 : 0) && <section><h2 className="mb-3">Also worth your time</h2><div className="grid gap-2.5">{recs.filter((r) => swap || r !== lead).map((r) => <article key={r.title} className="fx-card flex flex-wrap items-center gap-4 p-5"><span className="h-3 w-3 shrink-0 rounded-full" style={{ background: { urgent: "#B3261E", act: "#D96B00", opportunity: "#0B7A3B", info: "#9A9A9A" }[r.severity] }} /><div className="min-w-[calc(220px*var(--k))] flex-1"><p className="fx-b">{r.title}</p><p className="fx-s fx-g">{r.why}</p></div>{r.action ? <button type="button" className="fx-btn k sm" disabled={busy === r.action.id} onClick={() => act(r)}>{r.action.label}</button> : r.title.startsWith("Creative fatigue") ? <Link className="fx-btn w sm" href="/ads/new">Make a fresh one</Link> : null}</article>)}</div></section>}
    </div>
  );
}

/** The ads that bring the cheapest results, and what to make next. */
function Winners({ account, currency }: { account: string; currency?: string }) {
  const { data, loading } = useLoad<ScoredCreative[]>(`/api/ads/scores?adAccountId=${account}`);
  if (loading) return <div className="fx-dark mb-6 h-[calc(300px*var(--k))] animate-pulse" />;
  const best = [...(data ?? [])].filter((x) => x.costPerResult != null && x.results >= 3).sort((a, b) => a.costPerResult! - b.costPerResult!).slice(0, 3);
  if (!best.length) return <p className="fx-note mb-6">No ad on this account has brought 3 or more results in the last 90 days, so there is no winner to show yet.</p>;
  const worst = [...data!].filter((x) => x.costPerResult != null && x.results >= 3).sort((a, b) => b.costPerResult! - a.costPerResult!)[0];
  return (
    <section className="mb-8" aria-label="Best converting ads"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {best.map((x, i) => <article key={x.id} className="overflow-hidden rounded-[calc(20px*var(--k))]" style={i === 0 ? { background: "#000", color: "#fff" } : { background: "#fff" }}><div className="relative h-[calc(230px*var(--k))] bg-[#DDD]">{x.thumb && <img src={x.thumb} alt="" className="h-full w-full object-cover" />}{i === 0 && <span className="absolute left-3 top-3 rounded-lg bg-[#FFD700] px-3 py-1.5 font-semibold text-black">Your best ad</span>}</div><div className="p-5"><p className="fx-b truncate" title={x.name}>{x.name}</p><p className="mt-1"><span className="fx-m text-[calc(27px*var(--f))]" style={i === 0 ? { color: "#FFD700" } : undefined}>{cash(x.costPerResult!, currency)}</span> a result</p><p className="fx-s mt-1 opacity-80">{x.results} results from {cash(x.spend, currency)}</p></div></article>)}
      <article className="fx-card flex flex-col p-6"><h2>Your next ad, from what worked</h2><p className="fx-g mt-2">{worst && worst.id !== best[0].id ? `“${best[0].name}” costs ${Math.round((1 - best[0].costPerResult! / worst.costPerResult!) * 100)}% less than your most expensive ad. Keep what it says, change the picture or the first line.` : "Keep what it says, change the picture or the first line."}</p><span className="fx-sp" /><Link className="fx-btn mt-5" href={`/ads/new?like=${encodeURIComponent(best[0].name.slice(0, 150))}`}>Make one like it</Link></article>
    </div></section>
  );
}
