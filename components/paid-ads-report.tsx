"use client";

import { useEffect, useMemo, useState } from "react";
import type { AdAccount } from "@/lib/meta/ads";
import type { Metrics, Performance, Row } from "@/lib/meta/ads-insights";

const KEY = "bliz.adAccount";

/** What each number means, in plain words, shown on hover and in the glossary. */
export const GLOSSARY: Record<string, string> = {
  "Amount spent": "Money Meta charged for ads in this period.",
  Results: "What the ad sets were set to get (their optimisation goal), counted the way Ads Manager counts them.",
  "Cost per result": "Amount spent divided by results. Lower is better.",
  ROAS: "Return on ad spend: sales value tracked by the pixel divided by spend. 3x means ₦3 back for every ₦1.",
  Reach: "Different people who saw the ads at least once.",
  Impressions: "Total times the ads were shown, including repeat views.",
  Frequency: "Average times each person saw the ads. Above 3 in a week often means people are getting tired of the creative.",
  "CTR (link)": "Link click-through rate: link clicks divided by impressions. Shows how well the creative and offer pull people in.",
  CPC: "Cost per link click.",
  CPM: "Cost per 1,000 impressions. Shows how expensive the audience is to reach. Rises in festive seasons.",
  "Hook rate": "Video only: share of impressions that watched at least 3 seconds. Measures the first 3 seconds. 25% or more is strong.",
  "Hold rate": "Video only: share of 3-second viewers who watched to ThruPlay (15 seconds or the end). Measures the story. 10% or more is good.",
  "Landing page views": "People who clicked and waited for the website to load. Far more honest than link clicks.",
  AOV: "Average order value: purchase value divided by purchases.",
};

const num = (v: number | null | undefined, d = 0) => (v == null ? "n/a" : v.toLocaleString("en-NG", { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (v: number | null | undefined) => (v == null ? "n/a" : `${v.toFixed(2)}%`);

function Delta({ now, before, lowerIsBetter }: { now: number | null; before: number | null; lowerIsBetter?: boolean }) {
  if (now == null || before == null || before === 0) return <span className="text-[11px] text-muted">no earlier figure</span>;
  const p = Math.round(((now - before) / before) * 100);
  const good = lowerIsBetter ? p <= 0 : p >= 0;
  return <span className="text-[11px] font-semibold" style={{ color: good ? "#15803D" : "#B91C1C" }}>{p >= 0 ? "▲" : "▼"} {Math.abs(p)}% vs before</span>;
}

const STATUS: Record<string, [string, string]> = {
  ACTIVE: ["Active", "#16A34A"], PAUSED: ["Paused", "#A1A1AA"], CAMPAIGN_PAUSED: ["Campaign off", "#A1A1AA"], ADSET_PAUSED: ["Ad set off", "#A1A1AA"],
  ARCHIVED: ["Archived", "#A1A1AA"], DELETED: ["Deleted", "#A1A1AA"], DISAPPROVED: ["Rejected", "#DC2626"], WITH_ISSUES: ["Has issues", "#DC2626"],
  IN_PROCESS: ["Processing", "#CA8A04"], PENDING_REVIEW: ["In review", "#CA8A04"],
};
export function Status({ s }: { s: string }) {
  const [label, col] = STATUS[s] ?? [s.toLowerCase().replace(/_/g, " "), "#A1A1AA"];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"><span className="h-2 w-2 rounded-full" style={{ background: col }} />{label}</span>;
}

/** Daily spend bars with the cost-per-result line on top. */
function SpendChart({ daily, money, label, marks }: { daily: Performance["daily"]; money: (v: number | null) => string; label: string; marks?: Set<string> }) {
  if (!daily.length) return <p className="mt-2 text-sm text-muted">No spend in this period.</p>;
  const W = 720, H = 190, P = 28;
  const maxS = Math.max(1, ...daily.map((d) => d.spend));
  const maxC = Math.max(1, ...daily.map((d) => d.costPerResult ?? 0));
  const bw = (W - P * 2) / daily.length;
  const line = daily.map((d, i) => (d.costPerResult == null ? null : `${P + i * bw + bw / 2},${H - P - (d.costPerResult / maxC) * (H - P * 2)}`)).filter(Boolean).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full">
      {daily.map((d, i) => {
        const h = (d.spend / maxS) * (H - P * 2);
        return (
          <g key={d.date}>
            <rect x={P + i * bw + 1} y={H - P - h} width={Math.max(1, bw - 2)} height={h} rx={2} fill="#FFD701">
              <title>{`${d.date}: ${money(d.spend)} spent, ${d.results} ${label.toLowerCase()}, ${money(d.costPerResult)} each`}</title>
            </rect>
            {marks?.has(d.date) && <circle cx={P + i * bw + bw / 2} cy={P - 10} r={4} fill="#2B4C9B"><title>Changes were made on this day</title></circle>}
          </g>
        );
      })}
      <polyline points={line} fill="none" stroke="#0E0E0E" strokeWidth={2} />
      <text x={P} y={H - 8} fontSize={10} fill="#71717A">{daily[0].date}</text>
      <text x={W - P} y={H - 8} fontSize={10} fill="#71717A" textAnchor="end">{daily[daily.length - 1].date}</text>
      <text x={W - P} y={12} fontSize={10} fill="#71717A" textAnchor="end">Bars: spend · Line: cost per result{marks?.size ? " · Blue dots: changes made" : ""}</text>
    </svg>
  );
}

function Funnel({ t, money }: { t: Metrics; money: (v: number | null) => string }) {
  const steps: Array<[string, number]> = [
    ["Impressions", t.impressions], ["Reach", t.reach], ["Link clicks", t.linkClicks], ["Landing page views", t.landingPageViews],
    ["Conversations started", t.messages], ["Leads", t.leads], ["Added to cart", t.addToCart], ["Checkouts", t.checkouts], ["Purchases", t.purchases],
  ];
  const shown = steps.filter(([, v], i) => i < 3 || v > 0);
  const max = Math.max(1, shown[0][1]);
  return (
    <div className="space-y-1.5">
      {shown.map(([l, v], i) => {
        const prev = i > 0 ? shown[i - 1][1] : null;
        return (
          <div key={l} className="flex items-center gap-2 text-xs">
            <span className="w-28 shrink-0 sm:w-36">{l}</span>
            <div className="h-5 flex-1 rounded bg-[#F4F2EC]"><div className="h-5 rounded" style={{ width: `${Math.max(1, Math.sqrt(v / max) * 100)}%`, background: i < 2 ? "#0E0E0E" : "#FFD701" }} /></div>
            <span className="w-16 text-right font-semibold sm:w-20">{num(v)}</span>
            <span className="hidden w-24 text-right text-muted sm:inline">{prev && i > 1 ? `${((v / prev) * 100).toFixed(1)}% of above` : ""}</span>
            <span className="hidden w-24 text-right text-muted md:inline">{v && i > 1 ? `${money(t.spend / v)} each` : ""}</span>
          </div>
        );
      })}
      <p className="pt-1 text-[11px] text-muted">Bars are scaled so small steps stay visible. The biggest drop between two steps is where to fix things first.</p>
    </div>
  );
}

type SortKey = "spend" | "results" | "costPerResult" | "ctr" | "cpm" | "frequency" | "hookRate" | "roas";

function DrillTable({ p, money }: { p: Performance; money: (v: number | null) => string }) {
  const [level, setLevel] = useState<"campaigns" | "adsets" | "ads">("campaigns");
  const [sort, setSort] = useState<SortKey>("spend");
  const [filter, setFilter] = useState<{ id: string; name: string } | null>(null);
  const rows: Row[] = useMemo(() => {
    let r = p[level];
    if (filter && level !== "campaigns") r = r.filter((x) => x.parentId === filter.id);
    const asc = sort === "costPerResult" || sort === "cpm" || sort === "frequency";
    const v = (x: Row) => x[sort] ?? (asc ? Infinity : -Infinity);
    return [...r].sort((a, b) => (asc ? v(a) - v(b) : v(b) - v(a)));
  }, [p, level, sort, filter]);
  const head = (k: SortKey | null, l: string) => (
    <th key={l} className="px-2 py-2 text-right">{k ? <button type="button" onClick={() => setSort(k)} className={sort === k ? "underline" : ""}>{l}</button> : l}</th>
  );
  return (
    <div className="rounded-2xl border border-border bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        {(["campaigns", "adsets", "ads"] as const).map((l) => (
          <button key={l} type="button" onClick={() => { setLevel(l); if (l === "campaigns") setFilter(null); }} className="h-8 rounded-lg px-3 text-xs font-semibold" style={level === l ? { background: "#0E0E0E", color: "#fff" } : { background: "#F4F2EC" }}>
            {l === "campaigns" ? "Campaigns" : l === "adsets" ? "Ad sets" : "Ads"}
          </button>
        ))}
        {filter && <span className="text-xs">Inside <b>{filter.name}</b> <button type="button" className="ml-1 text-muted underline" onClick={() => setFilter(null)}>show all</button></span>}
        <span className="ml-auto text-[11px] text-muted">Click a name to open what is inside it. Click a column to sort.</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1080px] text-sm">
          <thead className="bg-[#0E0E0E] text-[11px] uppercase tracking-wide text-white">
            <tr>
              <th className="px-2 py-2 text-left">Name</th><th className="px-2 py-2 text-left">Status</th>
              {head("spend", "Spent")}{head("results", "Results")}{head("costPerResult", "Cost each")}{head("ctr", "CTR")}{head(null, "CPC")}{head("cpm", "CPM")}{head("frequency", "Freq.")}{head("hookRate", "Hook")}{head(null, "Hold")}{head("roas", "ROAS")}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="max-w-[300px] px-2 py-2">
                  <div className="flex items-center gap-2">
                    {level === "ads" && (r.thumb ? <img src={r.thumb} alt="" className="h-10 w-10 shrink-0 rounded object-cover" /> : <span className="h-10 w-10 shrink-0 rounded bg-[#F4F2EC]" />)}
                    {level === "ads" ? (
                      <span className="truncate" title={r.name}>{r.name}<span className="block text-[11px] text-muted">{r.format}</span></span>
                    ) : (
                      <button type="button" className="truncate text-left font-medium hover:underline" title={r.name} onClick={() => { setFilter({ id: r.id, name: r.name }); setLevel(level === "campaigns" ? "adsets" : "ads"); }}>{r.name}</button>
                    )}
                  </div>
                </td>
                <td className="px-2 py-2"><Status s={r.status} /></td>
                <td className="px-2 py-2 text-right">{money(r.spend)}</td>
                <td className="px-2 py-2 text-right">{num(r.results)}<span className="block text-[10px] text-muted">{r.resultLabel}</span></td>
                <td className="px-2 py-2 text-right font-semibold">{money(r.costPerResult)}</td>
                <td className="px-2 py-2 text-right">{pct(r.ctr)}</td>
                <td className="px-2 py-2 text-right">{money(r.cpc)}</td>
                <td className="px-2 py-2 text-right">{money(r.cpm)}</td>
                <td className="px-2 py-2 text-right" style={{ color: (r.frequency ?? 0) >= 3 ? "#B91C1C" : undefined }}>{num(r.frequency, 2)}</td>
                <td className="px-2 py-2 text-right">{pct(r.hookRate)}</td>
                <td className="px-2 py-2 text-right">{pct(r.holdRate)}</td>
                <td className="px-2 py-2 text-right">{r.roas == null ? "n/a" : `${r.roas.toFixed(2)}x`}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={12} className="px-3 py-6 text-center text-muted">Nothing spent money in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Breakdowns({ p, money }: { p: Performance; money: (v: number | null) => string }) {
  const [k, setK] = useState<keyof Performance["breakdowns"]>("ageGender");
  const rows = p.breakdowns[k];
  const best = rows.filter((r) => r.costPerResult != null && r.spend >= p.totals.spend * 0.03).sort((a, b) => (a.costPerResult ?? 0) - (b.costPerResult ?? 0))[0];
  const max = Math.max(1, ...rows.map((r) => r.spend));
  return (
    <div className="rounded-2xl border border-border bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">Who and where</p>
        {([["ageGender", "Age and gender"], ["placement", "Placement"], ["region", "State / region"], ["device", "Device"]] as const).map(([id, l]) => (
          <button key={id} type="button" onClick={() => setK(id)} className="h-7 rounded-lg px-2.5 text-xs font-semibold" style={k === id ? { background: "#0E0E0E", color: "#fff" } : { background: "#F4F2EC" }}>{l}</button>
        ))}
      </div>
      {best && <p className="mt-2 rounded-lg bg-[#FFFBE3] p-2 text-xs"><b>Cheapest results:</b> {best.key} at {money(best.costPerResult)} each.</p>}
      <div className="overflow-x-auto">
        <table className="mt-2 w-full min-w-[520px] text-sm">
          <thead className="text-left text-[11px] uppercase text-muted"><tr><th className="py-1">Segment</th><th className="w-1/4" /><th className="text-right">Spent</th><th className="text-right">{p.mainLabel}</th><th className="text-right">Cost each</th><th className="text-right">CTR</th><th className="text-right">CPM</th></tr></thead>
          <tbody>
            {rows.slice(0, 20).map((r) => (
              <tr key={r.key} className="border-t border-border">
                <td className="py-1.5 pr-2">{r.key}</td>
                <td><div className="h-2 rounded-full bg-[#F4F2EC]"><div className="h-2 rounded-full" style={{ width: `${(r.spend / max) * 100}%`, background: r === best ? "#16A34A" : "#FFD701" }} /></div></td>
                <td className="text-right">{money(r.spend)}</td><td className="text-right">{num(r.results)}</td><td className="text-right font-semibold">{money(r.costPerResult)}</td><td className="text-right">{pct(r.ctr)}</td><td className="text-right">{money(r.cpm)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="py-4 text-center text-muted">No data for this view.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PaidAdsReport({ from, to, prevFrom, prevTo, rangeLabel, accountId, full, marks }: { from: string; to: string; prevFrom: string; prevTo: string; rangeLabel: string; accountId?: string; full?: boolean; marks?: Set<string> }) {
  const [accounts, setAccounts] = useState<AdAccount[] | null>(accountId ? [] : null);
  const [picked, setPicked] = useState("");
  const account = accountId || picked;
  const [needsConnect, setNeedsConnect] = useState<string | null>(null);
  const [p, setP] = useState<Performance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGlossary, setShowGlossary] = useState(false);

  useEffect(() => {
    if (accountId) return;
    let live = true;
    fetch("/api/ads/accounts").then((r) => r.json()).then((d) => {
      if (!live) return;
      if (!d.success) { if (d.notConnected) setNeedsConnect(d.error); else setError(d.error); setAccounts([]); return; }
      setAccounts(d.data);
      let saved = "";
      try { saved = window.localStorage.getItem(KEY) ?? ""; } catch {}
      setPicked(d.data.some((a: AdAccount) => a.id === saved) ? saved : d.data[0]?.id ?? "");
    }).catch(() => live && setError("Could not reach Meta"));
    return () => { live = false; };
  }, [accountId]);

  useEffect(() => {
    if (!account) return;
    let live = true;
    void Promise.resolve().then(() => { setP(null); setError(null); });
    const q = new URLSearchParams({ adAccountId: account, since: from, until: to, prevSince: prevFrom, prevUntil: prevTo });
    fetch(`/api/ads/performance?${q}`).then((r) => r.json()).then((d) => {
      if (!live) return;
      if (!d.success) throw new Error(d.error || "Could not load ads");
      setP(d.data);
    }).catch((e) => live && setError(e instanceof Error ? e.message : "Could not load ads"));
    return () => { live = false; };
  }, [account, from, to, prevFrom, prevTo]);

  if (needsConnect) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6 text-sm">
        <p className="font-semibold">Paid ads needs your permission to read ad accounts.</p>
        <a href="/api/facebook/connect" className="mt-3 inline-flex h-9 items-center rounded-lg px-4 text-sm font-bold" style={{ background: "#FFD701", color: "#0E0E0E" }}>Connect Facebook for ads</a>
      </div>
    );
  }
  if (accounts == null) return <p className="p-6 text-sm text-muted">Finding your ad accounts…</p>;
  if (!account) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted">{error ?? "No ad accounts are shared with this Facebook profile yet."}</p>;

  const cur = p?.account.currency || "NGN";
  const money = (v: number | null | undefined) => (v == null ? "n/a" : new Intl.NumberFormat("en-NG", { style: "currency", currency: cur, maximumFractionDigits: v < 100 ? 2 : 0 }).format(v));
  const t = p?.totals, b = p?.previous;
  const label = p?.mainLabel ?? "Results";
  const cards: Array<[string, string, number | null, number | null, boolean, string]> = t && b ? [
    ["Amount spent", money(t.spend), t.spend, b.spend, false, "Amount spent"],
    [label, num(t.results), t.results, b.results, false, "Results"],
    ["Cost per result", money(t.costPerResult), t.costPerResult, b.costPerResult, true, "Cost per result"],
    ["ROAS", t.roas == null ? "n/a" : `${t.roas.toFixed(2)}x`, t.roas, b.roas, false, "ROAS"],
    ["Reach", num(t.reach), t.reach, b.reach, false, "Reach"],
    ["Impressions", num(t.impressions), t.impressions, b.impressions, false, "Impressions"],
    ["Frequency", num(t.frequency, 2), t.frequency, b.frequency, true, "Frequency"],
    ["CTR (link)", pct(t.ctr), t.ctr, b.ctr, false, "CTR (link)"],
    ["CPC", money(t.cpc), t.cpc, b.cpc, true, "CPC"],
    ["CPM", money(t.cpm), t.cpm, b.cpm, true, "CPM"],
    ["Hook rate", pct(t.hookRate), t.hookRate, b.hookRate, false, "Hook rate"],
    ["Hold rate", pct(t.holdRate), t.holdRate, b.holdRate, false, "Hold rate"],
  ] : [];
  const shownCards = full ? cards : cards.slice(0, 8);

  return (
    <div className="space-y-4">
      {!accountId && accounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <select value={account} onChange={(e) => { setPicked(e.target.value); try { window.localStorage.setItem(KEY, e.target.value); } catch {} }} className="h-9 rounded-lg border border-border bg-white px-3 text-sm font-semibold">
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.business ? ` · ${a.business}` : ""}</option>)}
          </select>
          <span className="text-xs text-muted">Paid results only. Organic numbers are never added in.</span>
        </div>
      )}

      {error ? <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : !p || !t ? <p className="p-6 text-sm text-muted">Loading ads for {rangeLabel}…</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {shownCards.map(([l, shown, now, before, lower, gl], i) => (
              <div key={gl} title={GLOSSARY[gl]} className="rounded-xl border border-border p-4" style={i === 0 ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : undefined}>
                <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: i === 0 ? "#FFD701" : undefined }}>{l}</p>
                <p className="mt-1 text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>{shown}</p>
                <Delta now={now} before={before} lowerIsBetter={lower} />
              </div>
            ))}
          </div>
          {p.otherResults.length > 0 && (
            <p className="text-xs text-muted">Also got: {p.otherResults.map((o) => `${num(o.results)} ${o.label.toLowerCase()} (${money(o.spend)} spent, ${money(o.results ? o.spend / o.results : null)} each)`).join(" · ")}. Results are only added up when the goal is the same.</p>
          )}

          <div className="rounded-2xl border border-border bg-white p-4">
            <p className="text-sm font-semibold">Spend and cost per result, day by day</p>
            <SpendChart daily={p.daily} money={money} label={label} marks={marks} />
          </div>

          {full && (
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-4"><p className="mb-3 text-sm font-semibold">Funnel: where people drop off</p><Funnel t={t} money={money} /></div>
              <Breakdowns p={p} money={money} />
            </div>
          )}

          {full ? <DrillTable p={p} money={money} /> : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white"><tr><th className="px-3 py-2">Campaign</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Spent</th><th className="px-3 py-2 text-right">Results</th><th className="px-3 py-2 text-right">Cost each</th><th className="px-3 py-2 text-right">CTR</th></tr></thead>
                <tbody>{p.campaigns.map((c) => <tr key={c.id} className="border-t border-border"><td className="max-w-[280px] truncate px-3 py-2 font-medium">{c.name}</td><td className="px-3 py-2"><Status s={c.status} /></td><td className="px-3 py-2 text-right">{money(c.spend)}</td><td className="px-3 py-2 text-right">{num(c.results)} <span className="text-[10px] text-muted">{c.resultLabel}</span></td><td className="px-3 py-2 text-right">{money(c.costPerResult)}</td><td className="px-3 py-2 text-right">{pct(c.ctr)}</td></tr>)}</tbody>
              </table>
            </div>
          )}

          <div className="print:hidden">
            <button type="button" onClick={() => setShowGlossary((s) => !s)} className="text-xs font-semibold underline">{showGlossary ? "Hide" : "What do these numbers mean?"}</button>
            {showGlossary && <dl className="mt-2 grid gap-2 rounded-xl bg-[#F4F2EC] p-3 text-xs sm:grid-cols-2">{Object.entries(GLOSSARY).map(([k, v]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-muted">{v}</dd></div>)}</dl>}
          </div>
        </>
      )}
    </div>
  );
}
