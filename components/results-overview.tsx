"use client";

/**
 * Results hero (matches the approved preview): range and platform controls,
 * four headline cards, organic reach by day (this period vs the one before)
 * and a by-client table. Instagram organic only; paid never mixed in.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PlatformIcon } from "@/components/platform-icon";
import CrossPlatformResults from "@/components/cross-platform-results";
import LinkedInGrowthResults from "@/components/linkedin-growth-results";
import ConnectedGrowthResults from "@/components/connected-growth-results";

type Post = { timestamp: string; reach: number | null; likes: number; comments: number; saved: number | null; shares: number | null };
type Ov = { truncated?: boolean; followers: number | null; followerHistory: Array<{ date: string; followers: number }>; totals: { posts: number; reach: number; interactions: number }; posts: Post[] };
type Account = { id: string; username: string; name?: string | null };

const DAY = 86_400_000;
/** One answer covering both periods, cut in two by date. */
function part(d: Ov, from: string, to: string): Ov {
  const posts = d.posts.filter((p) => { const day = new Date(p.timestamp).toISOString().slice(0, 10); return day >= from && day <= to; });
  return { ...d, posts, totals: { posts: posts.length, reach: posts.reduce((t, p) => t + (p.reach ?? 0), 0), interactions: posts.reduce((t, p) => t + p.likes + p.comments + (p.saved ?? 0) + (p.shares ?? 0), 0) } };
}
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2).replace(/\.?0+$/, "")}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K` : n.toLocaleString("en-NG"));
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
const COLORS = [["#FFE0D6", "#B23A12"], ["#DDF0FF", "#0B5C9E"], ["#E3F6E8", "#1E7A3C"], ["#F0E6FF", "#6B2FC4"], ["#FFF3C4", "#7A6300"], ["#EEEEEE", "#444444"]];

export default function ResultsOverview({ accounts, range, dmsDelivered, dmsChange, showAutomationDms = true, allClients = false, connectionIds }: { accounts: Account[]; range: 7 | 30 | 90; dmsDelivered: number; dmsChange: number | null; showAutomationDms?: boolean; allClients?: boolean; connectionIds?: string[] }) {
  const [platform, setPlatform] = useState<"instagram" | "facebook" | "youtube" | "linkedin" | "threads" | "pinterest" | "tiktok">("instagram");
  const [today] = useState(() => Date.now());
  const cur = useMemo(() => ({ from: iso(today - (range - 1) * DAY), to: iso(today) }), [today, range]);
  const prev = useMemo(() => ({ from: iso(today - (2 * range - 1) * DAY), to: iso(today - range * DAY) }), [today, range]);
  const [data, setData] = useState<Record<string, { a: Ov | null; b: Ov | null }>>({});
  const [loading, setLoading] = useState(true);

  const ids = accounts.map((x) => x.id).join(",");
  useEffect(() => {
    if (platform !== "instagram") return;
    let live = true;
    const list = ids ? ids.split(",") : [];
    void Promise.resolve().then(() => { setLoading(true); setData({}); });
    const get = (id: string, r: { from: string; to: string }) =>
      fetch(`/api/instagram/overview?instagramAccountId=${id}&since=${r.from}&until=${r.to}`, { signal: AbortSignal.timeout(60_000) }).then((x) => x.json()).then((p) => (p.success ? (p.data as Ov) : null)).catch(() => null);
    // All-clients reporting used to fire two requests per account at once.
    // On Aiven Free, a single Results visit could exhaust the connection cap.
    // Keep at most three overview requests in flight while still showing each
    // client's results as soon as they arrive.
    let next = 0;
    let completed = 0;
    if (!list.length) void Promise.resolve().then(() => setLoading(false));
    async function worker() {
      while (live && next < list.length) {
        const id = list[next++];
        const all = await get(id, { from: prev.from, to: cur.to });
        // A very busy client can be too much in one go. Then at least show this period.
        const now = all ? part(all, cur.from, cur.to) : await get(id, cur);
        if (!live) return;
        setData((d) => ({ ...d, [id]: { a: now, b: all && !all.truncated ? part(all, prev.from, prev.to) : null } }));
        completed += 1;
        if (completed === list.length) setLoading(false);
      }
    }
    for (let i = 0; i < Math.min(3, list.length); i++) void worker();
    return () => { live = false; };
  }, [ids, cur, prev, platform]);

  const rows = accounts.map((acc, i) => {
    const d = data[acc.id];
    const a = d?.a, b = d?.b;
    const reach = a?.totals.reach ?? 0, prevReach = b?.totals.reach ?? 0;
    const eng = a?.totals.interactions ?? 0;
    return { acc, i, followers: a?.followers ?? 0, reach, prevReach, eng, prevEng: b?.totals.interactions ?? 0, posts: a?.totals.posts ?? 0, rate: reach ? (eng / reach) * 100 : 0, change: a && b ? pct(reach, prevReach) : null, a, b };
  }).sort((x, y) => y.reach - x.reach);

  const none = !rows.some((row) => row.a);
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0);
  const answered = accounts.filter((x) => data[x.id]).length, missing = loading ? 0 : rows.filter((row) => !row.a).length;
  // Only clients whose two periods both loaded are compared. One missing month must not look like growth.
  const both = rows.filter((row) => row.a && row.b), change = (now: (r: (typeof rows)[number]) => number, was: (r: (typeof rows)[number]) => number) => (loading || !both.length ? null : pct(both.reduce((t, x) => t + now(x), 0), both.reduce((t, x) => t + was(x), 0)));
  const followers = sum((r) => r.followers);
  const gained = rows.reduce((s, r) => {
    const h = r.a?.followerHistory?.filter((p) => p.date >= cur.from) ?? [];
    return s + (h.length > 1 ? h[h.length - 1].followers - h[0].followers : 0);
  }, 0);

  const days = Array.from({ length: Math.min(range, 30) }, (_, i) => iso(today - (Math.min(range, 30) - 1 - i) * DAY));
  const byDay = (which: "a" | "b") => {
    const shift = which === "b" ? range * DAY : 0;
    const m = new Map(days.map((d) => [d, 0]));
    for (const r of rows) for (const p of (which === "a" ? r.a : r.b)?.posts ?? []) {
      const d = iso(new Date(p.timestamp).getTime() + 3_600_000 + shift);
      if (m.has(d)) m.set(d, (m.get(d) ?? 0) + (p.reach ?? 0));
    }
    return days.map((d) => m.get(d) ?? 0);
  };
  const thisWeek = byDay("a"), lastWeek = byDay("b");
  const max = Math.max(1, ...thisWeek, ...lastWeek);
  const step = Math.max(1, Math.ceil(days.length / 10));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {!showAutomationDms && <span className="flex h-9 items-center gap-2 rounded-xl border border-border bg-white px-3 text-[13px] font-medium">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#777" strokeWidth="2"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
          {new Date(cur.from + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })} to {new Date(cur.to + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
          <span className="text-xs text-muted">vs previous {range} days</span>
        </span>}
        {!showAutomationDms && <div className="flex-1" />}
        <div className="flex flex-wrap rounded-xl bg-[#EBEBEB] p-[3px]" role="group" aria-label="Results platform">
          {([ ["instagram", "Instagram"], ["facebook", "Facebook"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"], ["threads", "Threads"], ["pinterest", "Pinterest"], ["tiktok", "TikTok"] ] as const).map(([id, name]) => (
            <button key={id} type="button" aria-pressed={platform === id} onClick={() => setPlatform(id)} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13.5px] font-medium hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black" style={platform === id ? { background: "#fff", boxShadow: "0 1px 2px #0002" } : { color: "#555" }}>
              <PlatformIcon id={id} size={14} />{name}
            </button>
          ))}
        </div>
      </div>

      {platform === "facebook" || platform === "youtube" ? <CrossPlatformResults platform={platform} accounts={accounts} range={range} connectionIds={connectionIds} /> : platform === "linkedin" ? <LinkedInGrowthResults accounts={accounts} range={range} allClients={allClients} connectionIds={connectionIds} /> : platform === "threads" || platform === "pinterest" ? <ConnectedGrowthResults key={platform} platform={platform} accounts={accounts} range={range} connectionIds={connectionIds} allClients={allClients} /> : platform === "tiktok" ? (
        <section className="rounded-2xl border border-border bg-white p-6">
          <h2 className="text-lg font-semibold">TikTok results</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">TikTok publishing is being prepared for verification. This overview cannot show reliable TikTok reach or automation delivery yet. We will display numbers here only after the account access and reporting source are verified.</p>
          <div className="mt-4 flex flex-wrap gap-2"><Link href="/clients" className="rounded-lg bg-black px-4 py-2 text-sm font-semibold text-white">Check TikTok connection</Link><Link href="/schedule" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold">Open publishing</Link></div>
        </section>
      ) : <>

      {!allClients && accounts.length === 0 && <p className="rounded-2xl border border-border bg-white p-4 text-sm text-muted">This client has no Instagram account connected. Select another platform above to see its available results.</p>}
      {!loading && accounts.length > 0 && rows.every((row) => !row.a) && <p role="alert" className="rounded-2xl border border-[#F0C9C4] bg-[#FFF5F3] p-4 text-sm text-[#9B2D21]">Instagram reporting is unavailable for the selected client. Refresh the Meta connection under <Link href="/clients" className="font-semibold underline">Clients</Link>. Other platform tabs remain available.</p>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card dark label="Followers" value={none ? (loading ? "…" : "No answer") : fmt(followers)} sub={none || loading ? "" : `${gained >= 0 ? "▲" : "▼"} ${fmt(Math.abs(gained))} this period`} up={gained >= 0} />
        <Card label="Organic reach" value={none ? (loading ? "…" : "No answer") : fmt(sum((r) => r.reach))} change={change((r) => r.reach, (r) => r.prevReach)} />
        <Card label="Engagements" value={none ? (loading ? "…" : "No answer") : fmt(sum((r) => r.eng))} change={change((r) => r.eng, (r) => r.prevEng)} />
        {showAutomationDms && <Card label="DMs delivered by automations" value={fmt(dmsDelivered)} change={dmsChange} />}
      </div>

      {(loading || missing > 0) && !none && <p role="status" className="text-[13px] text-muted">{loading ? `Adding up: ${answered} of ${accounts.length} clients so far.` : `${missing} ${missing === 1 ? "client is" : "clients are"} not counted, because Instagram did not answer.`}</p>}

      <div className="rounded-2xl border border-border bg-white">
        <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
          <h3 className="text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>Organic reach by day</h3>
          <div className="flex-1" />
          <span className="flex gap-3 text-[12.5px] text-muted"><span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FFD701]" />This period</span><span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#DADADA]" />Period before</span></span>
        </div>
        <div className="px-5 pb-4 pt-3">
          <div className="flex h-44 items-end gap-1.5 border-b border-border sm:gap-2.5">
            {days.map((d, i) => (
              <div key={d} className="flex h-full flex-1 items-end gap-[2px]" title={`${d}: ${thisWeek[i]} (before: ${lastWeek[i]})`}>
                <i className="block flex-1 rounded-t" style={{ height: `${(lastWeek[i] / max) * 100}%`, background: "#DADADA" }} />
                <i className="block flex-1 rounded-t" style={{ height: `${(thisWeek[i] / max) * 100}%`, background: "#FFD701" }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-1.5 sm:gap-2.5">{days.map((d, i) => <span key={d} className="flex-1 text-center text-[11.5px] text-muted">{i % step === 0 ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", range === 7 ? { weekday: "short" } : { day: "numeric", month: "short" }) : ""}</span>)}</div>
          <p className="mt-2 text-[12.5px] text-muted">Organic only. Paid results are reported separately and never added to these numbers.</p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-white">
        <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
          <h3 className="text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>By client</h3>
          <span className="text-[12.5px] text-muted">Instagram, organic only, most reach first</span>
          <div className="flex-1" />
          <Link href="/reports" className="flex h-8 items-center rounded-lg border border-border px-3 text-xs font-semibold">Client report</Link>
        </div>
        <div className="overflow-x-auto px-3 pb-3">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead><tr className="text-left text-[12.5px] text-muted"><th className="px-2 py-2 font-semibold">Client</th><th className="px-2 py-2 text-right font-semibold">Followers</th><th className="px-2 py-2 text-right font-semibold">Reach</th><th className="px-2 py-2 text-right font-semibold">Engagement</th><th className="px-2 py-2 text-right font-semibold">Posts</th><th className="px-2 py-2 text-right font-semibold">Change</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const [bg, fg] = COLORS[r.i % COLORS.length];
                return (
                  <tr key={r.acc.id} className="border-t border-[#F0F0F0]">
                    <td className="px-2 py-2.5"><span className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full text-[9px] font-bold" style={{ background: bg, color: fg }}>{r.acc.username.slice(0, 2).toUpperCase()}</span><b>@{r.acc.username}</b></span></td>
                    <td className="px-2 text-right">{!data[r.acc.id] ? "…" : r.a ? fmt(r.followers) : "No answer"}</td>
                    <td className="px-2 text-right">{!data[r.acc.id] ? "…" : r.a ? fmt(r.reach) : "No answer"}</td>
                    <td className="px-2 text-right">{!data[r.acc.id] ? "…" : r.a ? `${r.rate.toFixed(1)}%` : "No answer"}</td>
                    <td className="px-2 text-right">{!data[r.acc.id] ? "…" : r.a ? r.posts : "No answer"}</td>
                    <td className="px-2 text-right font-semibold" style={{ color: r.change == null ? "#999" : r.change < 0 ? "#E0433A" : "#1F9D55" }}>{!data[r.acc.id] || r.change == null ? "–" : `${r.change > 0 ? "+" : ""}${r.change}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      </>}
    </div>
  );
}

function Card({ label, value, change, sub, up, dark }: { label: string; value: string; change?: number | null; sub?: string; up?: boolean; dark?: boolean }) {
  return (
    <div className="rounded-2xl border p-4" style={dark ? { background: "#0E0E0E", borderColor: "#0E0E0E", color: "#fff" } : { background: "#fff", borderColor: "#E6E6E6" }}>
      <p className="text-xs font-medium" style={{ color: dark ? "#aaa" : "#5A5A5A" }}>{label}</p>
      <p className="my-1 text-2xl font-semibold" style={{ fontFamily: "var(--font-display)", color: dark ? "#FFD701" : undefined }}>{value}</p>
      {sub != null ? <p className="text-xs font-semibold" style={{ color: up ? "#1F9D55" : "#E0433A" }}>{sub}</p> : change === 0 ? <p className="text-xs text-muted">No change</p> : change != null ? <p className="text-xs font-semibold" style={{ color: change < 0 ? "#E0433A" : "#1F9D55" }}>{change < 0 ? "▼" : "▲"} {Math.abs(change)}%</p> : <p className="text-xs text-muted">&nbsp;</p>}
    </div>
  );
}

