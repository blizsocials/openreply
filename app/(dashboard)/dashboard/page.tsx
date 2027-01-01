"use client";

/**
 * Dashboard
 *
 * Answers three questions in this order:
 *   1. Is anything broken? (needs attention)
 *   2. How are the automations doing? (results against the last period)
 *   3. Which client or automation is behind it? (breakdowns)
 *
 * Staff read it to run the day; the print and CSV buttons turn the same view
 * into something a client can be sent.
 */

import ResultsOverview from "@/components/results-overview";
import { useEffect, useState } from "react";
import AccountSelect from "@/components/account-select";
import ShareReport from "@/components/dashboard/share-report";
import GoalsPanel from "@/components/growth/goals-panel";
import {
  AttentionPanel,
  AutomationsTable,
  ClientsTable,
  Funnel,
  HoursChart,
  KeywordList,
  KpiRow,
  Panel,
  SetupChecklist,
  TrendChart,
} from "@/components/dashboard/panels";
import type { Insights } from "@/components/dashboard/types";
import { readClient, writeClient } from "@/lib/client-selection";

/** "3 Dec to 1 Jan 2027", in Lagos time. */
function dates(days: number, today: number) {
  const say = (t: number, year?: boolean) => new Date(t).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
  return `${say(today - (days - 1) * 86_400_000)} to ${say(today, true)}`;
}

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
] as const;

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  // Spreadsheets run text that starts with these as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function buildCsv(data: Insights): string {
  const rows: (string | number | null)[][] = [
    ["Blizsocials automation results"],
    ["Period start", data.from.slice(0, 10), "Period end", data.to.slice(0, 10)],
    [],
    ["Daily results"],
    ["Day", "DMs delivered", "Link clicks", "Failed", "Skipped"],
    ...data.daily.map((d) => [d.date, d.sent, d.clicks, d.failed, d.skipped]),
    [],
    ["Clients"],
    ["Client", "Automations on", "Automations total", "DMs delivered", "Failed", "Clicks", "Click rate %"],
    ...data.clients.map((c) => [`@${c.username}`, c.activeAutomations, c.totalAutomations, c.sent, c.failed, c.clicks, c.ctr]),
    [],
    ["Automations"],
    ["Automation", "Client", "DMs delivered", "Failed", "Clicks", "Click rate %"],
    ...data.automations.map((a) => [a.name, `@${a.client}`, a.sent, a.failed, a.clicks, a.ctr]),
  ];
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

function downloadCsv(data: Insights) {
  const blob = new Blob([`﻿${buildCsv(data)}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `blizsocials-results-${data.to.slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function Skeleton() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <span className="sr-only">Loading your results</span>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel h-36 animate-pulse p-5">
            <div className="h-4 w-24 rounded bg-surface-hover" />
            <div className="mt-3 h-8 w-20 rounded bg-surface-hover" />
            <div className="mt-4 h-4 w-32 rounded bg-surface-hover" />
          </div>
        ))}
      </div>
      <div className="panel h-80 animate-pulse" />
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [today] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setAccountId(readClient() ?? "all");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (accountId === null) return;
    let cancelled = false;
    const params = new URLSearchParams({ range: String(range) });
    if (accountId !== "all") params.set("instagramAccountId", accountId);
    fetch(`/api/dashboard/insights?${params}`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json.success) {
          setData(json.data as Insights);
          setError(false);
        } else {
          setError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, accountId, attempt]);

  function changeRange(next: 7 | 30 | 90) {
    setLoading(true);
    setRange(next);
  }

  function changeClient(id: string) {
    setLoading(true);
    setAccountId(id);
  }

  function retry() {
    setError(false);
    setLoading(true);
    setAttempt((n) => n + 1);
  }

  function pickClient(id: string) {
    writeClient(id);
    changeClient(id);
  }

  const single = accountId !== null && accountId !== "all";
  const periodLabel = RANGES.find((r) => r.days === range)?.label ?? "";
  const clientLabel = data && single
    ? `@${data.accounts.find((a) => a.id === accountId)?.username ?? ""}`
    : "All clients";

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Print-only heading, so a saved PDF says what it is. */}
      <div className="hidden print:block">
        <h1 className="text-2xl font-bold">Blizsocials automation results</h1>
        <p className="text-sm">
          {clientLabel} · last {periodLabel}
        </p>
      </div>

      {/* One slim toolbar, so the numbers are the first thing anyone sees. */}
      <section className="flex flex-wrap items-center gap-x-3 gap-y-3 print:hidden" aria-label="Results controls">
        <div className="mr-auto min-w-0">
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-foreground" style={{ fontFamily: "var(--font-display)" }}>{single ? clientLabel : "All clients"}</h1>
          <p className="mt-0.5 text-[13.5px] text-muted">{dates(range, today)}, compared with the {periodLabel} before</p>
        </div>
        {data && accountId !== null && data.accounts.length > 1 && (
          <div className="w-full sm:w-52 lg:hidden">
            <AccountSelect accounts={data.accounts.map((a) => ({ id: a.id, username: a.username, name: a.name, instagramId: "" }))} value={accountId} onChange={changeClient} label="" />
          </div>
        )}
        <div role="group" aria-label="Time period" className="inline-flex flex-1 rounded-xl bg-[#EBEBEB] p-[3px] sm:flex-none">
          {RANGES.map((r) => (
            <button key={r.days} type="button" aria-pressed={r.days === range} onClick={() => changeRange(r.days)} className={`h-10 flex-1 whitespace-nowrap rounded-[9px] px-2.5 sm:px-3.5 text-[13.5px] font-medium sm:flex-none ${r.days === range ? "bg-white text-foreground shadow-[0_1px_3px_#0002]" : "text-muted hover:text-foreground"}`}>{r.label}</button>
          ))}
        </div>
        {data && single && <ShareReport key={accountId} accountId={accountId} username={data.accounts.find((a) => a.id === accountId)?.username ?? ""} />}
        <details className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false; }}>
          <summary className="flex h-[46px] cursor-pointer list-none items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13.5px] font-medium hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7.500 11 12 15.500 16.500 11M5 19.500h14" /></svg>Download
          </summary>
          <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-border bg-surface p-1.5 shadow-[0_18px_44px_-14px_#0005]">
            {([["Spreadsheet (CSV)", () => data && downloadCsv(data)], ["Save as PDF", () => window.print()]] as const).map(([t, go]) => <button key={t} type="button" disabled={!data} onClick={(e) => { const box = e.currentTarget.closest("details"); if (box) box.open = false; go(); }} className="flex h-11 w-full items-center rounded-xl px-3.5 text-left text-sm hover:bg-surface-hover disabled:opacity-50">{t}</button>)}
          </div>
        </details>
      </section>

      {loading && <Skeleton />}

      {error && (
        <div role="alert" className="panel flex flex-col items-start gap-3 p-6">
          <p className="font-semibold text-foreground">The results could not be loaded.</p>
          <p className="text-sm text-muted">Check your connection, then try again. Nothing was lost.</p>
          <button
            type="button"
            onClick={retry}
            className="min-h-11 rounded-xl bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            Try again
          </button>
        </div>
      )}

      {data && !loading && !error && (
        <div className="space-y-6 sm:space-y-8">
          {!single && <ResultsOverview accounts={data.accounts} range={range} dmsDelivered={data.kpis.sent.value} dmsChange={data.kpis.sent.change} />}
          {!single && accountId !== null && <GoalsPanel accountId={accountId} />}

          <h2 className="pt-2 text-lg font-semibold" style={{ fontFamily: "var(--font-display)" }}>Automation results</h2>
          <KpiRow kpis={data.kpis} />
          {single && accountId !== null && <GoalsPanel accountId={accountId} />}

          <SetupChecklist setup={data.setup} />

          <Panel
            title="Needs your attention"
            subtitle={data.attention.length ? `${data.attention.length} to look at, most urgent first` : undefined}
          >
            <AttentionPanel items={data.attention} />
          </Panel>

          <Panel title="Results over time" subtitle={`Last ${periodLabel}, in Lagos time`}>
            <TrendChart daily={data.daily} />
          </Panel>

          <div className="grid gap-6 sm:gap-8 lg:grid-cols-2">
            <Panel title="From comment to click" subtitle="Where people drop off">
              <Funnel funnel={data.funnel} />
            </Panel>
            <Panel title="When your audience comments">
              <HoursChart hours={data.hours} />
            </Panel>
          </div>

          {!single && (
            <Panel title="Every client at a glance" subtitle="Tap a client to focus the page on them. Then you can share their monthly report.">
              <ClientsTable clients={data.clients} onSelect={pickClient} />
            </Panel>
          )}

          <div className="grid gap-6 sm:gap-8 lg:grid-cols-5">
            <Panel title="Best automations" className="lg:col-span-3">
              <AutomationsTable rows={data.automations} />
            </Panel>
            <Panel title="Words people comment" className="lg:col-span-2">
              <KeywordList keywords={data.keywords} />
            </Panel>
          </div>

          {data.truncated && (
            <p className="text-sm text-muted">
              This period has a very large number of events, so the oldest ones are left out. Pick a shorter period for exact numbers.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
