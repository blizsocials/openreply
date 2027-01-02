"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Account = { id: string; username: string };
type Connection = { id: string; platform: string; instagramAccountId: string | null; clientName: string; name: string };
type Organic = { followers: number; impressions: number; clicks: number; reactions: number; comments: number; shares: number };
type Row = { id: string; name: string; organic: Organic | null; error: string | null };
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export default function LinkedInGrowthResults({ accounts, range, allClients = false, connectionIds }: { accounts: Account[]; range: 7 | 30 | 90; allClients?: boolean; connectionIds?: string[] }) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [today] = useState(() => Date.now());
  const accountKey = accounts.map((account) => account.id).join("|");
  const connectionKey = connectionIds?.join("|") ?? "";
  const dates = useMemo(() => ({ since: iso(today - (range - 1) * DAY), until: iso(today) }), [today, range]);

  useEffect(() => {
    let live = true;
    fetch("/api/connect-links", { cache: "no-store" }).then((response) => response.json()).then((payload) => {
      if (!payload.success) throw new Error("Could not load connections");
      if (live) setConnections(payload.data.connections ?? []);
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    const targets = connections.filter((connection) => connection.platform === "linkedin").map((connection) => {
      const account = accounts.find((item) => item.id === connection.instagramAccountId || normalize(item.username) === normalize(connection.clientName || connection.name));
      return (connectionIds ? connectionIds.includes(connection.id) : account || allClients) ? { connection, query: `connectionId=${encodeURIComponent(connection.id)}` } : null;
    }).filter((item): item is { connection: Connection; query: string } => item !== null);
    void Promise.resolve().then(() => setLoading(true));
    void Promise.all(targets.map(async ({ connection, query }): Promise<Row> => {
      try {
        const response = await fetch(`/api/linkedin/report?${query}&since=${dates.since}&until=${dates.until}`, { signal: AbortSignal.timeout(60_000) });
        const payload = await response.json();
        if (!payload.success) throw new Error(payload.error || "LinkedIn report unavailable");
        return { id: connection.id, name: connection.clientName || connection.name, organic: payload.data.organic as Organic, error: null };
      } catch (cause) {
        return { id: connection.id, name: connection.clientName || connection.name, organic: null, error: cause instanceof Error ? cause.message : "LinkedIn report unavailable" };
      }
    })).then((next) => { if (live) { setRows(next); setLoading(false); } });
    return () => { live = false; };
  }, [connections, accountKey, accounts, dates, allClients, connectionKey, connectionIds]);

  const available = rows.filter((row) => row.organic);
  const value = (key: "followers" | "impressions" | "engagements") => available.length ? available.reduce((sum, row) => sum + (key === "engagements" ? (row.organic?.reactions ?? 0) + (row.organic?.comments ?? 0) + (row.organic?.shares ?? 0) : row.organic?.[key] ?? 0), 0).toLocaleString("en-NG") : "Not available";
  return <div className="space-y-4 rounded-2xl border border-border bg-white p-5">
    <div><h2 className="text-lg font-semibold">LinkedIn Page growth</h2><p className="mt-1 text-sm text-muted">Organic Page results, {dates.since} to {dates.until}. Followers are the current Page total; impressions and engagement cover the selected period.</p></div>
    {loading ? <p role="status" className="text-sm text-muted">Loading LinkedIn reports…</p> : rows.length ? <>
      <div className="grid gap-3 sm:grid-cols-3">{([ ["Followers", "followers"], ["Impressions", "impressions"], ["Engagements", "engagements"] ] as const).map(([label, key]) => <div key={key} className="rounded-xl border border-border bg-[#F8F7F3] p-4"><p className="text-xs text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{value(key)}</p></div>)}</div>
      <div className="space-y-2">{rows.map((row) => <p key={row.id} className="border-t border-border pt-2 text-sm"><strong>{row.name}</strong>: {row.organic ? `${row.organic.impressions.toLocaleString("en-NG")} impressions · ${row.organic.clicks.toLocaleString("en-NG")} clicks · ${(row.organic.reactions + row.organic.comments + row.organic.shares).toLocaleString("en-NG")} interactions` : row.error}</p>)}</div>
    </> : <p className="text-sm text-muted">No LinkedIn Page is linked to this client. <Link href="/clients" className="font-semibold underline">Check connections</Link>.</p>}
    {error && <p role="alert" className="text-sm text-error">Connection status could not be loaded. Refresh to try again.</p>}
  </div>;
}

