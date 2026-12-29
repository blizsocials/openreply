"use client";

import { useEffect, useState } from "react";
import ResultsOverview from "@/components/results-overview";
import { onClientChange, readClient } from "@/lib/client-selection";

type Account = { id: string; username: string; name?: string | null };

/** Load the client list independently of any platform report. */
export default function OverviewPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedClient, setSelectedClient] = useState<string | null>(() => typeof window === "undefined" ? null : readClient());
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const stop = onClientChange(setSelectedClient);
    fetch("/api/instagram/accounts", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload) => {
        if (!payload.success) throw new Error("Could not load client accounts");
        setAccounts(payload.data.instagramAccounts ?? []);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
    return stop;
  }, []);

  if (loading) return <p role="status" className="text-sm text-muted">Loading connected accounts…</p>;
  if (error) return <p role="alert" className="rounded-2xl border border-border bg-white p-6 text-sm text-error">Client accounts could not be loaded. Refresh this page to try again.</p>;

  const visible = selectedClient && selectedClient !== "all"
    ? accounts.filter((account) => account.id === selectedClient)
    : accounts;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-border bg-white p-5">
      <div>
        <h1 className="text-xl font-semibold">Account growth</h1>
        <p className="mt-1 text-sm text-muted">Organic performance by platform. Each network reports its own available metrics; missing access is shown explicitly.</p>
      </div>
      <div role="group" aria-label="Time period" className="flex gap-1 rounded-xl bg-[#F1EFE8] p-1">
        {([7, 30, 90] as const).map((days) => <button key={days} type="button" aria-pressed={range === days} onClick={() => setRange(days)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${range === days ? "bg-white shadow-sm" : "text-muted"}`}>{days} days</button>)}
      </div>
    </div>
    <ResultsOverview accounts={visible} range={range} dmsDelivered={0} dmsChange={null} showAutomationDms={false} allClients={!selectedClient || selectedClient === "all"} />
  </div>;
}

