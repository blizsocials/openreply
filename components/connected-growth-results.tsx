"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Platform = "threads" | "pinterest" | "tiktok" | "google_business";
type Account = { id: string; username: string };
type Connection = { id: string; platform: string; instagramAccountId: string | null; clientName: string; name: string };
type ThreadsReport = { name: string; results: { followers: number | null; views: number; likes: number; replies: number; reposts: number; quotes: number } };
type PinterestReport = { name: string; organic: { impressions: number; engagements: number; saves: number; pinClicks: number; outboundClicks: number } | null; note: string | null };
type Plain = { name: string; results: Record<string, number | null> };
type Report = ThreadsReport | PinterestReport | Plain;
type Row = { id: string; name: string; report: Report | null; error: string | null };

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fmt = (n: number | null) => n == null ? "Not shown" : n.toLocaleString("en-NG");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const TITLES: Record<Platform, string> = { threads: "Threads", pinterest: "Pinterest", tiktok: "TikTok", google_business: "Google Business" };
const NOTES: Record<Platform, string> = { threads: ", without adverts", pinterest: ", without adverts", tiktok: ", without adverts. Counts the videos published in these dates", google_business: ". Google is a few days behind" };
const plain = (key: string) => (r: Report) => (r as Plain).results[key] ?? null;
const pin = (key: "impressions" | "engagements" | "saves") => (r: Report) => (r as PinterestReport).organic?.[key] ?? null;
const COLUMNS: Record<Platform, Array<{ label: string; of: (r: Report) => number | null }>> = {
  threads: [{ label: "Followers", of: plain("followers") }, { label: "Views", of: plain("views") }, { label: "Interactions", of: (r) => { const x = (r as ThreadsReport).results; return x.likes + x.replies + x.reposts + x.quotes; } }],
  pinterest: [{ label: "Impressions", of: pin("impressions") }, { label: "Engagements", of: pin("engagements") }, { label: "Saves", of: pin("saves") }],
  tiktok: [{ label: "Followers", of: plain("followers") }, { label: "Videos", of: plain("videos") }, { label: "Views", of: plain("views") }, { label: "Likes", of: plain("likes") }],
  google_business: [{ label: "Seen on Search", of: plain("search") }, { label: "Seen on Maps", of: plain("maps") }, { label: "Calls", of: plain("calls") }, { label: "Website visits", of: plain("website") }],
};

/** Connected, client-scoped organic reports. Paid Pinterest activity belongs in Ads. */
export default function ConnectedGrowthResults({ platform, accounts, range, connectionIds, allClients = false }: { platform: Platform; accounts: Account[]; range: 7 | 30 | 90; connectionIds?: string[]; allClients?: boolean }) {
  const [today] = useState(() => Date.now());
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const since = useMemo(() => iso(today - (range - 1) * DAY), [today, range]);
  const until = useMemo(() => iso(today), [today]);
  const accountKey = accounts.map((a) => `${a.id}:${a.username}`).join("|");
  const connectionKey = connectionIds?.join("|") ?? "";

  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => { setRows([]); setLoading(true); setConnectionError(false); });
    async function load() {
      try {
        const response = await fetch("/api/connect-links", { cache: "no-store", signal: AbortSignal.timeout(30_000) });
        const payload = await response.json();
        if (!payload.success) throw new Error("Could not load connected clients");
        const connections = (payload.data.connections as Connection[]).filter((c) => c.platform === platform);
        const targets = connections.filter((c) => connectionIds ? connectionIds.includes(c.id) : allClients || accounts.some((a) => c.instagramAccountId === a.id || (!c.instagramAccountId && norm(c.clientName || c.name) === norm(a.username))));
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
              const res = await fetch(`/api/${platform === "google_business" ? "google-business" : platform}/report?${params}`, { signal: AbortSignal.timeout(60_000) });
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
  }, [platform, accountKey, accounts, since, until, connectionKey, connectionIds, allClients]);

  const readable = rows.filter((row) => row.report);
  const pinterest = (row: Row) => row.report as PinterestReport | null;
  const columns = COLUMNS[platform];
  const perClient = (row: Row): (number | null)[] => columns.map((c) => (row.report ? c.of(row.report) : null));
  const total = (i: number) => {
    const known = readable.map((row) => perClient(row)[i]).filter((n): n is number => n !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  };
  const stats = columns.map((c, i) => [c.label, total(i)] as const);

  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const title = TITLES[platform];
  return <section className="rounded-2xl border border-border bg-white p-5 sm:p-6">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2 className="text-lg font-semibold">{title}</h2><p className="text-[14px] text-[#666]">{day(since)} to {day(until)}{NOTES[platform]}</p></div>
    {loading ? <div role="status" aria-label={`Loading ${title}`} className="mt-5 grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <span key={i} className="h-[84px] animate-pulse rounded-xl bg-[#EDEDED]" />)}</div>
      : connectionError ? <p role="alert" className="mt-4 text-[14.5px]">We could not check which accounts are connected. Refresh the page to try again.</p>
      : !rows.length ? <p className="mt-4 text-[14.5px] leading-relaxed">No {title} account is connected here yet. <Link href="/clients" className="font-medium underline underline-offset-4">Connect one in Clients</Link>.</p>
      : <>
        {readable.length > 0 && <dl className={`mt-5 grid gap-3 ${stats.length > 3 ? "grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>{stats.map(([label, value]) => <div key={label} className="rounded-xl border border-border p-4"><dt className="text-[13.5px] text-[#666]">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{fmt(value)}</dd></div>)}</dl>}
        {(rows.length > 1 || rows.some((r) => r.error || pinterest(r)?.note)) && <ul className="mt-5 divide-y divide-border border-t border-border">{rows.map((row) => { const note = row.error ?? (platform === "pinterest" ? pinterest(row)?.note : null); return <li key={row.id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-3 text-[14px]"><b className="min-w-[180px] flex-1 font-semibold">{row.name}{note && <span className={`block text-[13px] font-normal ${row.error ? "text-[#9B1C1C]" : "text-[#666]"}`}>{note}</span>}</b>{row.report && perClient(row).map((v, i) => <span key={stats[i][0]} className="tabular-nums"><span className="text-[#666]">{stats[i][0]}</span> {fmt(v)}</span>)}</li>; })}</ul>}
      </>}
  </section>;
}
