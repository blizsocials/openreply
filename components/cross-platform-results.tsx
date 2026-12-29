"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Account = { id: string; username: string };
type Platform = "facebook" | "youtube";
type Post = { timestamp: string; reach: number | null; views: number | null; likes: number; comments: number; shares: number | null };
type Report = { followers: number | null; posts: Post[] };
type Row = { key: string; name: string; current: Report | null; previous: Report | null; error: string | null };
type Connection = { platform: string; instagramAccountId: string | null; clientName: string; name: string };

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fmt = (value: number) => value.toLocaleString("en-NG");
const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const metric = (report: Report | null, platform: Platform) => {
  if (!report) return null;
  if (!report.posts.length) return 0;
  const known = report.posts.map((post) => platform === "youtube" ? post.views : post.reach).filter((value): value is number => value !== null);
  return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
};
const engagements = (report: Report | null) => report?.posts.reduce((sum, post) => sum + post.likes + post.comments + (post.shares ?? 0), 0) ?? null;

/** Only reports returned by the platform API contribute to totals. A missing connection never becomes zero. */
export default function CrossPlatformResults({ platform, accounts, range }: { platform: Platform; accounts: Account[]; range: 7 | 30 | 90 }) {
  const [today] = useState(() => Date.now());
  const [connections, setConnections] = useState<Connection[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const current = useMemo(() => ({ since: iso(today - (range - 1) * DAY), until: iso(today) }), [today, range]);
  const previous = useMemo(() => ({ since: iso(today - (2 * range - 1) * DAY), until: iso(today - range * DAY) }), [today, range]);
  const accountKey = accounts.map((account) => `${account.id}:${account.username}`).join("|");

  useEffect(() => {
    let live = true;
    void fetch("/api/connect-links", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload) => {
        if (!live) return;
        if (!payload.success) throw new Error("Could not check client connections");
        setConnections(payload.data.connections as Connection[]);
        setConnectionError(false);
      })
      .catch(() => { if (live) setConnectionError(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    const targets = platform === "facebook"
      ? accounts.map((account) => ({ key: account.id, name: `@${account.username}`, query: `instagramAccountId=${encodeURIComponent(account.id)}` }))
      : connections.filter((connection) => connection.platform === "youtube").map((connection) => {
        const account = accounts.find((item) => item.id === connection.instagramAccountId || norm(item.username) === norm(connection.clientName || connection.name));
        return { key: account?.id ?? `conn:${connection.clientName || connection.name}`, name: connection.clientName || connection.name, query: account ? `instagramAccountId=${encodeURIComponent(account.id)}` : `clientName=${encodeURIComponent(connection.clientName || connection.name)}` };
      }).filter((target, index, list) => list.findIndex((other) => other.key === target.key) === index);
    void Promise.resolve().then(() => { setRows([]); setLoading(true); });
    const get = async (query: string, period: { since: string; until: string }): Promise<Report> => {
      const response = await fetch(`/api/${platform}/report?${query}&since=${period.since}&until=${period.until}`, { signal: AbortSignal.timeout(60_000) });
      const payload = await response.json();
      if (!payload.success) throw new Error(payload.error || `${platform} report unavailable`);
      return { followers: payload.data.followers ?? null, posts: payload.data.posts ?? [] };
    };
    const load = async (target: (typeof targets)[number]): Promise<Row> => {
      try {
        const a = await get(target.query, current);
        const b = await get(target.query, previous).catch(() => null);
        return { key: target.key, name: target.name, current: a, previous: b, error: null };
      } catch (error) {
        return { key: target.key, name: target.name, current: null, previous: null, error: error instanceof Error ? error.message : "Report unavailable" };
      }
    };
    // A client-wide view must not open two database-backed reports for every
    // account simultaneously on the free database's small connection budget.
    const results: Row[] = new Array(targets.length);
    let next = 0;
    async function worker() {
      while (live && next < targets.length) {
        const index = next++;
        results[index] = await load(targets[index]);
      }
    }
    void Promise.all(Array.from({ length: Math.min(2, targets.length) }, () => worker()))
      .then(() => { if (live) { setRows(results); setLoading(false); } });
    return () => { live = false; };
  }, [platform, accountKey, accounts, connections, current, previous]);

  const available = rows.filter((row) => row.current);
  const total = (pick: (report: Report) => number | null) => {
    const known = available.map((row) => pick(row.current!)).filter((value): value is number => value !== null);
    return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
  };
  const display = (value: number | null) => value === null ? "Not available" : fmt(value);
  const label = platform === "youtube" ? "Video views" : "Post reach";
  return <div className="space-y-4">
    <section className="rounded-2xl border border-border bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{platform === "youtube" ? "YouTube" : "Facebook"} results</h2><p className="mt-1 text-sm text-muted">{platform === "youtube" ? "Channel videos" : "Page posts"} · {current.since} to {current.until} · organic only</p></div>
        <Link href="/reports" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold">Detailed client report</Link>
      </div>
      {loading ? <p className="mt-5 text-sm text-muted">Loading connected clients…</p> : available.length ? <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Stat label={label} value={display(total((report) => metric(report, platform)))} />
        <Stat label="Engagements" value={display(total(engagements))} />
        <Stat label="Posts" value={display(total((report) => report.posts.length))} />
      </div> : <p className="mt-5 text-sm text-muted">No readable {platform === "youtube" ? "YouTube channel" : "Facebook Page"} report is connected for this client set. <Link href="/clients" className="font-semibold underline">Check connections</Link>.</p>}
      {!loading && <p className="mt-3 text-xs text-muted">Totals include {available.length} readable client{available.length === 1 ? "" : "s"}. Missing reports and metrics are excluded, never counted as zero. Post reach is a sum of post reach, not unique people across posts.</p>}
    </section>
    {!loading && rows.length > 0 && <section className="overflow-x-auto rounded-2xl border border-border bg-white p-5"><h3 className="mb-3 font-semibold">By client</h3><table className="w-full min-w-[550px] text-sm"><thead><tr className="text-left text-muted"><th className="py-2">Client</th><th className="py-2 text-right">{label}</th><th className="py-2 text-right">Engagements</th><th className="py-2 text-right">Posts</th></tr></thead><tbody>{rows.map((row) => <tr key={row.key} className="border-t border-border"><td className="py-3 font-semibold">{row.name}{row.error && <span className="block text-xs font-normal text-muted">{row.error}</span>}</td><td className="py-3 text-right">{display(metric(row.current, platform))}</td><td className="py-3 text-right">{display(engagements(row.current))}</td><td className="py-3 text-right">{row.current ? row.current.posts.length : "Not available"}</td></tr>)}</tbody></table></section>}
    {connectionError && <p className="text-sm text-red-700">Client connection status could not be loaded. Try refreshing this page.</p>}
  </div>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-border bg-[#F8F7F3] p-4"><p className="text-xs text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>;
}
