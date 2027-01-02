"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Platform = "threads" | "pinterest";
type Account = { id: string; username: string };
type Connection = { id: string; platform: string; instagramAccountId: string | null; clientName: string; name: string };
type ThreadsReport = { name: string; results: { followers: number | null; views: number; likes: number; replies: number; reposts: number; quotes: number } };
type PinterestReport = { name: string; organic: { impressions: number; engagements: number; saves: number; pinClicks: number; outboundClicks: number } | null; note: string | null };
type Row = { id: string; name: string; report: ThreadsReport | PinterestReport | null; error: string | null };

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fmt = (n: number | null) => n == null ? "Not available" : n.toLocaleString("en-NG");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Connected, client-scoped organic reports. Paid Pinterest activity belongs in Ads. */
export default function ConnectedGrowthResults({ platform, accounts, range }: { platform: Platform; accounts: Account[]; range: 7 | 30 | 90 }) {
  const [today] = useState(() => Date.now());
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const since = useMemo(() => iso(today - (range - 1) * DAY), [today, range]);
  const until = useMemo(() => iso(today), [today]);
  const accountKey = accounts.map((a) => `${a.id}:${a.username}`).join("|");

  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => { setRows([]); setLoading(true); setConnectionError(false); });
    async function load() {
      try {
        const response = await fetch("/api/connect-links", { cache: "no-store", signal: AbortSignal.timeout(30_000) });
        const payload = await response.json();
        if (!payload.success) throw new Error("Could not load connected clients");
        const connections = (payload.data.connections as Connection[]).filter((c) => c.platform === platform);
        const targets = connections.filter((c) => accounts.some((a) => c.instagramAccountId === a.id || (!c.instagramAccountId && norm(c.clientName || c.name) === norm(a.username))));
        const result: Row[] = new Array(targets.length);
        let next = 0;
        async function worker() {
          while (live && next < targets.length) {
            const index = next++;
            const c = targets[index];
            const a = accounts.find((item) => item.id === c.instagramAccountId || (!c.instagramAccountId && norm(item.username) === norm(c.clientName || c.name)));
            const params = new URLSearchParams({ since, until, connectionId: c.id });
            if (platform === "pinterest") params.set("organicOnly", "1");
            if (a) params.set("instagramAccountId", a.id);
            else params.set("clientName", c.clientName || c.name);
            try {
              const res = await fetch(`/api/${platform}/report?${params}`, { signal: AbortSignal.timeout(60_000) });
              const body = await res.json();
              if (!body.success) throw new Error(body.error || "Report unavailable");
              result[index] = { id: c.id, name: c.clientName || c.name, report: body.data, error: null };
            } catch (error) {
              result[index] = { id: c.id, name: c.clientName || c.name, report: null, error: error instanceof Error ? error.message : "Report unavailable" };
            }
          }
        }
        await Promise.all(Array.from({ length: Math.min(2, targets.length) }, () => worker()));
        if (live) setRows(result);
      } catch {
        if (live) setConnectionError(true);
      } finally {
        if (live) setLoading(false);
      }
    }
    void load();
    return () => { live = false; };
  }, [platform, accountKey, accounts, since, until]);

  const readable = rows.filter((row) => row.report);
  const sum = (pick: (row: Row) => number | null) => {
    const known = readable.map(pick).filter((n): n is number => n !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  };
  const threads = (row: Row) => row.report as ThreadsReport | null;
  const pinterest = (row: Row) => row.report as PinterestReport | null;
  const stats = platform === "threads" ? [
    ["Followers", sum((row) => threads(row)?.results.followers ?? null)],
    ["Views", sum((row) => threads(row)?.results.views ?? null)],
    ["Interactions", sum((row) => { const r = threads(row)?.results; return r ? r.likes + r.replies + r.reposts + r.quotes : null; })],
  ] as const : [
    ["Organic impressions", sum((row) => pinterest(row)?.organic?.impressions ?? null)],
    ["Engagements", sum((row) => pinterest(row)?.organic?.engagements ?? null)],
    ["Saves", sum((row) => pinterest(row)?.organic?.saves ?? null)],
  ] as const;

  return <div className="space-y-4">
    <section className="rounded-2xl border border-border bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{platform === "threads" ? "Threads" : "Pinterest"} results</h2><p className="mt-1 text-sm text-muted">{since} to {until} · organic only</p></div>
        <Link href="/clients" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold">Manage connections</Link>
      </div>
      {loading ? <p className="mt-5 text-sm text-muted">Loading connected clients…</p> : readable.length ? <div className="mt-5 grid gap-3 sm:grid-cols-3">{stats.map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-[#F8F7F3] p-4"><p className="text-xs text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{fmt(value)}</p></div>)}</div> : <p className="mt-5 text-sm text-muted">No readable {platform === "threads" ? "Threads profile" : "Pinterest account"} report is connected for this client selection. Check the client connection below.</p>}
      {!loading && <p className="mt-3 text-xs text-muted">Totals include {readable.length} readable client{readable.length === 1 ? "" : "s"}. Missing metrics are excluded. Pinterest paid results are shown separately in Ads.</p>}
    </section>
    {!loading && rows.length > 0 && <section className="overflow-x-auto rounded-2xl border border-border bg-white p-5"><h3 className="mb-3 font-semibold">By client</h3><table className="w-full min-w-[520px] text-sm"><thead><tr className="text-left text-muted"><th className="py-2">Client</th>{stats.map(([label]) => <th key={label} className="py-2 text-right">{label}</th>)}</tr></thead><tbody>{rows.map((row) => { const r = row.report; const values = platform === "threads" ? [r ? (r as ThreadsReport).results.followers : null, r ? (r as ThreadsReport).results.views : null, r ? (() => { const x = (r as ThreadsReport).results; return x.likes + x.replies + x.reposts + x.quotes; })() : null] : [r ? (r as PinterestReport).organic?.impressions ?? null : null, r ? (r as PinterestReport).organic?.engagements ?? null : null, r ? (r as PinterestReport).organic?.saves ?? null : null]; return <tr key={row.id} className="border-t border-border"><td className="py-3 font-semibold">{row.name}{row.error && <span className="block text-xs font-normal text-red-700">{row.error}</span>}{platform === "pinterest" && (r as PinterestReport | null)?.note && <span className="block text-xs font-normal text-muted">{(r as PinterestReport).note}</span>}</td>{values.map((value, i) => <td key={i} className="py-3 text-right">{fmt(value)}</td>)}</tr>; })}</tbody></table></section>}
    {connectionError && <p role="alert" className="text-sm text-red-700">Client connection status could not be loaded. Try refreshing this page.</p>}
  </div>;
}



