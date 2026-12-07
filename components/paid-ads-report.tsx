"use client";

import { useEffect, useState } from "react";
import type { AdAccount, AdsMetrics, AdsReport } from "@/lib/meta/ads";

const KEY = "bliz.adAccount";

function readSaved(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

const num = (v: number | null | undefined, d = 0) =>
  v == null ? "n/a" : v.toLocaleString("en-NG", { maximumFractionDigits: d, minimumFractionDigits: d });

function Delta({ now, before, lowerIsBetter }: { now: number | null; before: number | null; lowerIsBetter?: boolean }) {
  if (now == null || before == null || before === 0) return <span className="text-[11px] text-muted">no earlier figure</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const good = lowerIsBetter ? pct <= 0 : pct >= 0;
  return (
    <span className="text-[11px] font-semibold" style={{ color: good ? "#15803D" : "#B91C1C" }}>
      {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}% vs before
    </span>
  );
}

/** The result that matters most for this account: messages, leads or purchases. */
function mainResult(m: AdsMetrics): { label: string; value: number } {
  const opts = [
    { label: "Purchases", value: m.purchases },
    { label: "Leads", value: m.leads },
    { label: "Conversations started", value: m.messages },
  ];
  return opts.sort((a, b) => b.value - a.value)[0];
}

const STATUS: Record<string, [string, string]> = {
  ACTIVE: ["Active", "#16A34A"],
  PAUSED: ["Paused", "#A1A1AA"],
  CAMPAIGN_PAUSED: ["Paused", "#A1A1AA"],
  ARCHIVED: ["Archived", "#A1A1AA"],
  DELETED: ["Deleted", "#A1A1AA"],
  WITH_ISSUES: ["Has issues", "#DC2626"],
  IN_PROCESS: ["Processing", "#CA8A04"],
};

export function PaidAdsReport({ from, to, prevFrom, prevTo, rangeLabel, accountId }: { from: string; to: string; prevFrom: string; prevTo: string; rangeLabel: string; accountId?: string }) {
  const [accounts, setAccounts] = useState<AdAccount[] | null>(null);
  const [picked, setAccount] = useState("");
  const account = accountId || picked;
  const [needsConnect, setNeedsConnect] = useState<string | null>(null);
  const [report, setReport] = useState<AdsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/ads/accounts")
      .then((r) => r.json())
      .then((p) => {
        if (!live) return;
        if (!p.success) {
          if (p.notConnected) setNeedsConnect(p.error);
          else setError(p.error);
          setAccounts([]);
          return;
        }
        const list = p.data as AdAccount[];
        setAccounts(list);
        const saved = readSaved();
        setAccount(list.some((a) => a.id === saved) ? saved : list[0]?.id ?? "");
      })
      .catch(() => live && setError("Could not reach Meta"));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!account) return;
    let live = true;
    void Promise.resolve().then(() => {
      setLoading(true);
      setError(null);
    });
    const q = new URLSearchParams({ adAccountId: account, since: from, until: to, prevSince: prevFrom, prevUntil: prevTo });
    fetch(`/api/ads/report?${q}`)
      .then((r) => r.json())
      .then((p) => {
        if (!live) return;
        if (!p.success) throw new Error(p.error || "Could not load ads");
        setReport(p.data);
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not load ads"))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [account, from, to, prevFrom, prevTo]);

  if (needsConnect) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6 text-sm">
        <p className="font-semibold">Paid ads is ready, it just needs your permission to read ad accounts.</p>
        <p className="mt-1 text-muted">Press the button, sign in with the Facebook profile that manages your clients&apos; ad accounts, and tick every ad account on the permission screen. Organic reports stay exactly as they are.</p>
        <a href="/api/facebook/connect" className="mt-3 inline-flex h-9 items-center rounded-lg px-4 text-sm font-bold" style={{ background: "#FFD701", color: "#0E0E0E" }}>
          Reconnect Facebook for ads
        </a>
      </div>
    );
  }
  if (accounts == null) return <p className="p-6 text-sm text-muted">Finding your ad accounts…</p>;
  if (!accounts.length) {
    return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted">{error ?? "No ad accounts are shared with this Facebook profile yet. Ask each client to add Blizsocials as a partner in their Business Manager, then reconnect Facebook."}</p>;
  }

  const acct = accounts.find((a) => a.id === account);
  const money = (v: number | null | undefined) =>
    v == null ? "n/a" : new Intl.NumberFormat("en-NG", { style: "currency", currency: acct?.currency || "NGN", maximumFractionDigits: v < 100 ? 2 : 0 }).format(v);
  const t = report?.totals;
  const b = report?.previous;
  const res = t ? mainResult(t) : null;
  const resKey = res?.label === "Purchases" ? "purchases" : res?.label === "Leads" ? "leads" : "messages";
  const costPer = (m?: AdsMetrics) => (m && m[resKey] ? m.spend / m[resKey] : null);
  const maxSpend = Math.max(1, ...(report?.daily ?? []).map((d) => d.spend));

  const cards: Array<[string, string, number | null, number | null, boolean?]> = t && b ? [
    ["Amount spent", money(t.spend), t.spend, b.spend],
    [res?.label ?? "Results", num(res?.value), res?.value ?? null, b[resKey]],
    [`Cost per ${res?.label === "Purchases" ? "purchase" : res?.label === "Leads" ? "lead" : "conversation"}`, money(costPer(t)), costPer(t), costPer(b), true],
    ["ROAS", t.roas == null ? "n/a" : `${t.roas.toFixed(2)}x`, t.roas, b.roas],
    ["Paid reach", num(t.reach), t.reach, b.reach],
    ["Link clicks", num(t.linkClicks), t.linkClicks, b.linkClicks],
    ["CTR (link)", t.ctr == null ? "n/a" : `${t.ctr.toFixed(2)}%`, t.ctr, b.ctr],
    ["CPM", money(t.cpm), t.cpm, b.cpm, true],
  ] : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden" hidden={!!accountId}>
        <select
          value={account}
          onChange={(e) => {
            setAccount(e.target.value);
            try {
              window.localStorage.setItem(KEY, e.target.value);
            } catch {}
          }}
          className="h-9 rounded-lg border border-border bg-white px-3 text-sm font-semibold"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}{a.business ? ` · ${a.business}` : ""}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted">Paid results only. Organic numbers are never added in.</span>
      </div>

      {report?.rejectedAds && report.rejectedAds.count > 0 && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
          <b>{report.rejectedAds.count} rejected ad{report.rejectedAds.count === 1 ? "" : "s"} in this account.</b> Too many rejections can get an ad account restricted, so fix or appeal them soon.
          {report.rejectedAds.names.length > 0 && <span className="text-red-700"> ({report.rejectedAds.names.join(", ")})</span>}
        </div>
      )}

      {error ? (
        <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>
      ) : loading || !report || !t ? (
        <p className="p-6 text-sm text-muted">Loading ads for {rangeLabel}…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map(([label, shown, now, before, lower], i) => (
              <div key={label} className="rounded-xl border border-border p-4" style={i === 0 ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : undefined}>
                <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: i === 0 ? "#FFD701" : undefined }}>{label}</p>
                <p className="mt-1 text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>{shown}</p>
                <Delta now={now} before={before} lowerIsBetter={lower} />
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border p-4">
            <p className="text-sm font-semibold">Spend by day</p>
            {report.daily.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No spend in this period.</p>
            ) : (
              <div className="mt-3 flex h-40 items-end gap-[3px]">
                {report.daily.map((d) => (
                  <div key={d.date} className="group relative flex-1" title={`${d.date}: ${money(d.spend)}`}>
                    <div className="w-full rounded-t" style={{ height: `${Math.max(2, (d.spend / maxSpend) * 150)}px`, background: "#FFD701" }} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white">
                <tr>
                  <th className="px-3 py-2">Campaign</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Spent</th>
                  <th className="px-3 py-2 text-right">{res?.label ?? "Results"}</th>
                  <th className="px-3 py-2 text-right">Cost each</th>
                  <th className="px-3 py-2 text-right">CTR</th>
                  <th className="px-3 py-2 text-right">ROAS</th>
                </tr>
              </thead>
              <tbody>
                {report.campaigns.map((c) => {
                  const [st, col] = STATUS[c.status] ?? [c.status.toLowerCase().replace(/_/g, " "), "#A1A1AA"];
                  const r = c[resKey];
                  return (
                    <tr key={c.id} className="border-t border-border">
                      <td className="max-w-[280px] truncate px-3 py-2 font-medium" title={c.name}>{c.name}</td>
                      <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5 text-xs"><span className="h-2 w-2 rounded-full" style={{ background: col }} />{st}</span></td>
                      <td className="px-3 py-2 text-right">{money(c.spend)}</td>
                      <td className="px-3 py-2 text-right">{num(r)}</td>
                      <td className="px-3 py-2 text-right">{r ? money(c.spend / r) : "n/a"}</td>
                      <td className="px-3 py-2 text-right">{c.ctr == null ? "n/a" : `${c.ctr.toFixed(2)}%`}</td>
                      <td className="px-3 py-2 text-right">{c.roas == null ? "n/a" : `${c.roas.toFixed(2)}x`}</td>
                    </tr>
                  );
                })}
                {report.campaigns.length === 0 && (
                  <tr><td colSpan={7} className="px-3 py-6 text-center text-muted">No campaign spent money in this period.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">ROAS uses the sales Meta reports from the pixel. It shows n/a when no sales were tracked, rather than a guess.</p>
        </>
      )}
    </div>
  );
}
