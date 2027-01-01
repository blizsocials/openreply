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
    <div className="flex flex-wrap items-center gap-3">
      <div className="mr-auto min-w-0">
        <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight">{visible.length === 1 ? `@${visible[0].username}` : "All clients"}</h1>
        <p className="mt-0.5 text-[13.5px] text-muted">Organic only. If a platform is not connected, it says so.</p>
      </div>
      <div role="group" aria-label="Time period" className="flex w-full rounded-xl bg-[#EBEBEB] p-[3px] sm:w-auto">
        {([7, 30, 90] as const).map((days) => <button key={days} type="button" aria-pressed={range === days} onClick={() => setRange(days)} className={`h-10 flex-1 whitespace-nowrap rounded-[9px] px-3.5 text-[13.5px] font-medium sm:flex-none ${range === days ? "bg-white shadow-[0_1px_3px_#0002]" : "text-muted hover:text-foreground"}`}>{days} days</button>)}
      </div>
    </div>
    <ResultsOverview accounts={visible} range={range} dmsDelivered={0} dmsChange={null} showAutomationDms={false} allClients={!selectedClient || selectedClient === "all"} />
  </div>;
}

