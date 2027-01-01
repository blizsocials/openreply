"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdRules from "@/components/ads/ad-rules";
import PinterestAds from "@/components/ads/pinterest-ads";
import { ACCOUNT_KEY, cash, ICON } from "@/components/ads/ad-builder";
import { Audiences, Clients, Numbers, Plans, Rivals, Tracking } from "@/components/ads/studio-tools";
import { AcademyWorkflows, Alerts, Changes, Hygiene, Launch, Manage, Overview, Promote, Scores } from "@/components/ads/tools";
import { api, Logo, Switch, useLoad } from "@/components/flows/ui";
import { NETWORK_NAMES, NETWORKS } from "@/lib/ads/plan";
import type { AdAccount } from "@/lib/meta/ads";
import type { ManagedCampaign, ScoredCreative } from "@/lib/meta/ads-tools";
import type { Recommendation } from "@/lib/meta/ads-insights";

const MENU = [
  ["Look", [["today", "Today"], ["clients", "All clients"], ["overview", "Results"], ["scores", "Best ads"]]],
  ["Learn", [["rivals", "Competitor ads"], ["numbers", "What we can pay"]]],
  ["Make", [["plans", "Your ads"], ["promote", "Promote a post"], ["launch", "Many at once"], ["audiences", "Audiences"]]],
  ["Run", [["manage", "Campaigns"], ["rules", "Money rules"], ["pinterest", "Pinterest ads"], ["workflows", "Follow up"]]],
  ["Protect", [["alerts", "Alerts"], ["hygiene", "Rejected ads"], ["tracking", "Website tracking"], ["changes", "Who changed what"]]],
] as const;
type Tab = (typeof MENU)[number][1][number][0];
const ALL = MENU.flatMap(([, list]) => list.map(([id, label]) => ({ id: id as Tab, label: label as string })));
/** These work without a Facebook ad account. */
const FREE: Tab[] = ["plans", "numbers", "pinterest", "workflows", "rivals"];
const OLD: Tab[] = ["overview", "manage", "promote", "launch", "scores", "rules", "alerts", "hygiene", "changes", "pinterest", "workflows"];

export default function AdsHome() {
  const [tab, setTab] = useState<Tab>("today");
  const accounts = useLoad<AdAccount[]>("/api/ads/accounts");
  const [picked, setPicked] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), t = q.get("tab") ?? (q.get("platform") === "pinterest" ? "pinterest" : "");
    if (ALL.some((x) => x.id === t)) queueMicrotask(() => setTab(t as Tab));
    try { const k = window.localStorage.getItem(ACCOUNT_KEY); if (k) queueMicrotask(() => setPicked(k)); } catch { /* first account */ }
  }, []);
  const go = (t: Tab) => { setTab(t); window.history.replaceState(null, "", `/ads?tab=${t}`); document.querySelector("main")?.scrollTo({ top: 0 }); };
  useEffect(() => { document.querySelector(".fx-menu [aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [tab]);
  const acct = accounts.data?.find((a) => a.id === picked) ?? accounts.data?.[0];
  const choose = (id: string) => { setPicked(id); try { window.localStorage.setItem(ACCOUNT_KEY, id); } catch { /* not remembered */ } };
  const cur = acct?.currency;
  const blocked = !acct && !FREE.includes(tab);

  return (
    <div className="fx pb-10">
      <div className="fx-row fx-wrap mb-6"><h1>{tab === "today" ? "Ads" : ALL.find((x) => x.id === tab)?.label}</h1><span className="fx-sp" />
        {accounts.data && accounts.data.length > 0 && tab !== "clients" && tab !== "pinterest" && <span className="fx-pick" style={{ padding: "9px 15px", fontWeight: 500, maxWidth: 290 }}><span>{acct?.name}</span><select value={acct?.id} aria-label="Ad account" onChange={(e) => choose(e.target.value)}>{accounts.data.map((a) => <option key={a.id} value={a.id}>{a.name}{a.business ? `, ${a.business}` : ""}</option>)}</select></span>}
        <Link href="/reports" className="fx-btn w sm">Client reports</Link><Link href="/ads/new" className="fx-btn">Create an ad</Link></div>
      <div className="fx-ads">
        <nav className="fx-menu mb-5" aria-label="Ads pages">{MENU.map(([title, list]) => <div key={title} className="contents"><p>{title}</p>{list.map(([id, label]) => <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => go(id as Tab)}>{label}</button>)}</div>)}</nav>
        <div className={`min-w-0${OLD.includes(tab) ? " fx-old" : ""}`}>
          {blocked ? (accounts.loading ? <div className="fx-dark h-[300px] animate-pulse" aria-label="Loading" /> : accounts.error ? <div className="fx-dark p-8 sm:p-10"><h2>Ads need permission to see your ad accounts</h2><p className="mt-3 max-w-xl" style={{ color: "#D0D0D0" }}>Sign in with the Facebook profile that manages your clients’ ad accounts, and tick every ad account and Page on the permission screen.</p><p className="fx-s mt-3" style={{ color: "#D0D0D0" }}>{accounts.error}</p><a className="fx-btn mt-6" href="/api/facebook/connect">Connect Facebook for ads</a></div> : <div className="fx-card p-8"><h2>No ad account is shared with this Facebook profile yet</h2><p className="fx-g mt-2 max-w-xl">Ask each client to add Blizsocials as a partner on their ad account in Business Manager, then connect Facebook again.</p></div>)
            : tab === "today" ? <Today key={acct!.id} account={acct!.id} go={go} />
            : tab === "clients" ? <Clients open={(id, t) => { choose(id); go(t as Tab); }} />
            : tab === "overview" ? <Overview account={acct!.id} />
            : tab === "scores" ? <><Winners key={acct!.id} account={acct!.id} currency={cur} /><Scores account={acct!.id} currency={cur} /></>
            : tab === "rivals" ? <Rivals account={acct?.id ?? ""} client={acct?.name ?? "this client"} />
            : tab === "numbers" ? <Numbers account={acct?.id ?? ""} currency={cur ?? "NGN"} />
            : tab === "plans" ? <Plans />
            : tab === "promote" ? <Promote account={acct!.id} currency={cur} />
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
        {t.loading || s.loading ? <div className="h-[150px]"><p>Checking every campaign and ad from the last 7 days…</p></div>
          : t.error ? <><h2>Meta did not answer</h2><p className="mt-2" style={{ color: "#D0D0D0" }}>{t.error}</p><button type="button" className="fx-btn mt-5" onClick={t.reload}>Try again</button></>
          : swap ? <div className="grid items-center gap-8 lg:grid-cols-2"><div><h1>Your cheaper campaign is switched off</h1><p className="mt-3 max-w-lg" style={{ color: "#D0D0D0" }}>It brought results at {m(each(swap.better))} each. The one still running pays {m(each(swap.live))}. Compare the quality of the people first, then decide.</p><div className="fx-row fx-wrap mt-6"><button type="button" className="fx-btn" onClick={() => go("manage")}>Open both</button><button type="button" className="fx-btn ghost" onClick={() => go("overview")}>Compare the results</button></div></div>
            <div className="grid gap-5">{([[swap.live, "running", "#fff", 100], [swap.better, "paused", "#FFD700", Math.max(18, (each(swap.better) / each(swap.live)) * 100)]] as const).map(([c, st, bg, w]) => <div key={c.id}><div className="fx-row mb-2"><span className="fx-b fx-sp truncate">{c.name}, {st}</span><span className="fx-s" style={{ color: "#D0D0D0" }}>{c.results} results</span></div><div className="flex items-center gap-3"><span className="flex h-12 items-center rounded-xl px-4 text-black" style={{ width: `${w}%`, background: bg }}><b className="fx-m whitespace-nowrap text-[19px]">{m(each(c))}</b></span></div></div>)}</div></div>
          : lead ? <div className="max-w-3xl"><h1>{lead.title}</h1><p className="mt-3" style={{ color: "#D0D0D0" }}>{lead.why}</p><div className="fx-row fx-wrap mt-6">{lead.action ? <button type="button" className="fx-btn" disabled={!!busy} onClick={() => act(lead)}>{busy === lead.action.id ? "Doing it…" : lead.action.label}</button> : <Link className="fx-btn" href="/ads/new">Make a fresh ad</Link>}<button type="button" className="fx-btn ghost" onClick={() => go("overview")}>See the numbers</button></div></div>
          : <div className="max-w-3xl"><h1>Nothing needs you right now</h1><p className="mt-3" style={{ color: "#D0D0D0" }}>No ad is losing money, no limit is close, and nobody is tired of an ad. A good time to test something new.</p><div className="fx-row fx-wrap mt-6"><Link className="fx-btn" href="/ads/new">Create an ad</Link><button type="button" className="fx-btn ghost" onClick={() => go("rivals")}>See what competitors run</button></div></div>}
      </section>

      {d && <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Spending">{([["Spent today", d.pacing.today], ["Yesterday", d.pacing.yesterday], ["A day, on average this week", d.pacing.weekAvg], ["A month at this pace", d.pacing.projectedMonth]] as const).map(([l, x]) => <div key={l} className="fx-card p-5"><p className="fx-s fx-g">{l}</p><p className="fx-m mt-1 text-[clamp(20px,1.7vw,28px)]">{m(x)}</p></div>)}</section>}

      <div className="grid items-start gap-7 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="fx-card p-6 sm:p-7"><h2 className="mb-4">{spent > 0 ? `Where ${m(spent)} went in the last 7 days` : "Your campaigns"}</h2>
          {s.error && <p className="fx-note bad">{s.error}</p>}{s.loading && <p className="fx-g">Loading campaigns…</p>}{s.data && !camps.length && <p className="fx-g">Nothing has run in the last 7 days.</p>}
          {camps.map((c) => <div key={c.id} className="grid grid-cols-[50px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t border-[#E3E3E3] py-3.5 lg:grid-cols-[50px_minmax(0,1.1fr)_minmax(0,1.3fr)_90px_118px]"><Switch on={c.status === "ACTIVE"} disabled={busy === c.id} label={c.name} onChange={() => void flip(c)} /><div className="min-w-0"><p className="fx-b truncate" title={c.name}>{c.name}</p><p className="fx-s fx-g">{c.dailyBudget ? `${m(c.dailyBudget)} a day, ` : ""}{c.status === "ACTIVE" ? "running" : "paused"}</p></div>
            <div className="order-last col-span-3 flex items-center gap-3 lg:order-none lg:col-span-1"><span className="h-[20px] rounded-md" style={{ width: `${Math.max(1, (c.spend / most) * 68)}%`, background: swap?.better.id === c.id ? "#FFD700" : "#000" }} /><span className="fx-b whitespace-nowrap">{m(c.spend)}</span></div>
            <span className="hidden text-right lg:block">{c.results ? `${c.results.toLocaleString()} results` : ""}</span><span className="fx-m text-right text-[17px]">{c.results ? `${m(each(c))} each` : <span className="fx-s fx-g" style={{ fontFamily: "var(--font-poppins)", fontWeight: 400 }}>No messages, leads or sales</span>}</span></div>)}
          <div className="fx-row fx-wrap mt-4 border-t border-[#E3E3E3] pt-4"><button type="button" className="fx-link" onClick={() => go("manage")}>Budgets and ad sets</button><span className="fx-sp" /><button type="button" className="fx-link" onClick={() => go("rules")}>Rules that protect the money</button></div></section>
        <aside className="fx-card p-6"><h2 className="mb-2">Ad networks</h2>{NETWORKS.map((n) => <div key={n} className="fx-st"><Logo id={ICON[n]} size={25} /><div className="fx-sp"><span className="fx-b">{NETWORK_NAMES[n]}</span><div className="fx-s fx-g">{{ meta: "Working", google: "Search, Maps and YouTube. Plan now", tiktok: "Plan now, launch when connected", snapchat: "Plan now, launch when connected", pinterest: "Drafts only for now" }[n]}</div></div><Link className="fx-link fx-s" aria-label={`Create an ad on ${NETWORK_NAMES[n]}`} href={`/ads/new?network=${n}`}>Create</Link></div>)}</aside>
      </div>

      {recs.length > (lead && !swap ? 1 : 0) && <section><h2 className="mb-3">Also worth your time</h2><div className="grid gap-2.5">{recs.filter((r) => swap || r !== lead).map((r) => <article key={r.title} className="fx-card flex flex-wrap items-center gap-4 p-5"><span className="h-3 w-3 shrink-0 rounded-full" style={{ background: { urgent: "#B3261E", act: "#D96B00", opportunity: "#0B7A3B", info: "#9A9A9A" }[r.severity] }} /><div className="min-w-[220px] flex-1"><p className="fx-b">{r.title}</p><p className="fx-s fx-g">{r.why}</p></div>{r.action ? <button type="button" className="fx-btn k sm" disabled={busy === r.action.id} onClick={() => act(r)}>{r.action.label}</button> : r.title.startsWith("Creative fatigue") ? <Link className="fx-btn w sm" href="/ads/new">Make a fresh one</Link> : null}</article>)}</div></section>}
    </div>
  );
}

/** The ads that bring the cheapest results, and what to make next. */
function Winners({ account, currency }: { account: string; currency?: string }) {
  const { data, loading } = useLoad<ScoredCreative[]>(`/api/ads/scores?adAccountId=${account}`);
  if (loading) return <div className="fx-dark mb-6 h-[300px] animate-pulse" />;
  const best = [...(data ?? [])].filter((x) => x.costPerResult != null && x.results >= 3).sort((a, b) => a.costPerResult! - b.costPerResult!).slice(0, 3);
  if (!best.length) return <p className="fx-note mb-6">No ad on this account has brought 3 or more results in the last 90 days, so there is no winner to show yet.</p>;
  const worst = [...data!].filter((x) => x.costPerResult != null && x.results >= 3).sort((a, b) => b.costPerResult! - a.costPerResult!)[0];
  return (
    <section className="mb-8" aria-label="Best converting ads"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {best.map((x, i) => <article key={x.id} className="overflow-hidden rounded-[20px]" style={i === 0 ? { background: "#000", color: "#fff" } : { background: "#fff" }}><div className="relative h-[230px] bg-[#DDD]">{x.thumb && <img src={x.thumb} alt="" className="h-full w-full object-cover" />}{i === 0 && <span className="absolute left-3 top-3 rounded-lg bg-[#FFD700] px-3 py-1.5 font-semibold text-black">Your best ad</span>}</div><div className="p-5"><p className="fx-b truncate" title={x.name}>{x.name}</p><p className="mt-1"><span className="fx-m text-[27px]" style={i === 0 ? { color: "#FFD700" } : undefined}>{cash(x.costPerResult!, currency)}</span> a result</p><p className="fx-s mt-1 opacity-80">{x.results} results from {cash(x.spend, currency)}</p></div></article>)}
      <article className="fx-card flex flex-col p-6"><h2>Your next ad, from what worked</h2><p className="fx-g mt-2">{worst && worst.id !== best[0].id ? `“${best[0].name}” costs ${Math.round((1 - best[0].costPerResult! / worst.costPerResult!) * 100)}% less than your most expensive ad. Keep what it says, change the picture or the first line.` : "Keep what it says, change the picture or the first line."}</p><span className="fx-sp" /><Link className="fx-btn mt-5" href={`/ads/new?like=${encodeURIComponent(best[0].name.slice(0, 150))}`}>Make one like it</Link></article>
    </div></section>
  );
}
