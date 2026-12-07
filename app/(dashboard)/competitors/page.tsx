"use client";

/**
 * Competitor watch: follower growth, posting rhythm, engagement and top posts
 * of any public Instagram business or creator account, checked daily.
 */

import { useState } from "react";
import { api, Box, ClientSelect, Ghost, Msg, useClients, useLoad, when, Yellow } from "@/components/growth/ui";

type Snap = { date: string; followers: number; postsLast7: number; avgLikes: number; avgComments: number };
type Comp = { id: string; username: string; name: string; avatarUrl: string | null; followers: number | null; mediaCount: number | null; lastPostAt: string | null; lastCheckedAt: string | null; error: string | null; instagramAccountId: string | null; history: Snap[] };
type Post = { id: string; caption?: string; like_count?: number; comments_count?: number; timestamp: string; media_type: string; media_product_type?: string; permalink: string; media_url?: string; thumbnail_url?: string };

const n = (v: number | null | undefined, d = 0) => (v == null ? "n/a" : v.toLocaleString("en-NG", { maximumFractionDigits: d }));

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-[11px] text-muted">builds daily</span>;
  const min = Math.min(...values), max = Math.max(...values), w = 90, h = 26;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / Math.max(1, max - min)) * h}`).join(" ");
  return <svg width={w} height={h}><polyline points={pts} fill="none" stroke={values[values.length - 1] >= values[0] ? "#16A34A" : "#DC2626"} strokeWidth={2} /></svg>;
}

export default function CompetitorsPage() {
  const clients = useClients();
  const [client, setClient] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, reload } = useLoad<{ list: Comp[]; alerts: { id: string; message: string; createdAt: string }[] }>(`/api/competitors${client ? `?client=${client}` : ""}`);
  const me = clients.find((c) => c.id === client);

  async function add(u: string) {
    setBusy(true); setMsg(null);
    try { await api("/api/competitors", { username: u, instagramAccountId: client || null }); setUsername(""); reload(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Could not add"); } finally { setBusy(false); }
  }

  const rows = (data?.list ?? []).map((c) => {
    const h = c.history;
    const last = h[h.length - 1];
    const weekAgo = h.find((s) => Date.parse(s.date) >= Date.parse(last?.date ?? "") - 7 * 86400000);
    const er = last && c.followers ? ((last.avgLikes + last.avgComments) / c.followers) * 100 : null;
    return { c, last, growth7: last && weekAgo && weekAgo !== last ? last.followers - weekAgo.followers : null, er, isYou: me?.username.toLowerCase() === c.username };
  });
  const best = (k: "er" | "growth7") => Math.max(...rows.map((r) => r[k] ?? -Infinity));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ClientSelect clients={clients} value={client} onChange={setClient} all="All clients" />
        <input value={username} onChange={(e) => setUsername(e.target.value)} onKeyDown={(e) => e.key === "Enter" && username && add(username)} placeholder="Competitor's Instagram @username or link" className="h-9 min-w-[260px] flex-1 rounded-lg border border-border bg-white px-3 text-sm" />
        <Yellow disabled={busy || !username} onClick={() => add(username)}>{busy ? "Looking them up…" : "Watch"}</Yellow>
        {me && !rows.some((r) => r.isYou) && <Ghost onClick={() => add(me.username)}>Add @{me.username} to compare</Ghost>}
      </div>
      {msg && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{msg}</p>}
      <Box><p className="text-sm text-muted">Works for any public business or creator account (personal accounts are private to Instagram). Checked once a day for free, so follower and posting trends build up from today. You get an alert when a competitor gains followers fast, posts a lot, or has a post doing 3 times their usual likes.</p></Box>

      {!data ? <Msg error={error} /> : (
        <>
          {data.alerts.length > 0 && (
            <Box>
              <p className="text-sm font-semibold">What competitors did lately</p>
              {data.alerts.slice(0, 8).map((a) => <p key={a.id} className="mt-1 text-sm">⚡ {a.message} <span className="text-xs text-muted">· {when(a.createdAt)}</span></p>)}
            </Box>
          )}
          <div className="overflow-x-auto rounded-2xl border border-border bg-white">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white">
                <tr><th className="px-3 py-2">Account</th><th className="px-3 py-2 text-right">Followers</th><th className="px-3 py-2">Trend</th><th className="px-3 py-2 text-right">Last 7 days</th><th className="px-3 py-2 text-right">Posts / week</th><th className="px-3 py-2 text-right">Avg likes</th><th className="px-3 py-2 text-right">Avg comments</th><th className="px-3 py-2 text-right" title="(average likes + comments) divided by followers">Engagement</th><th className="px-3 py-2">Last post</th><th /></tr>
              </thead>
              <tbody>
                {rows.map(({ c, last, growth7, er, isYou }) => (
                  <tr key={c.id} className="border-t border-border" style={isYou ? { background: "#FFFBE3" } : undefined}>
                    <td className="px-3 py-2">
                      <button type="button" onClick={() => setOpen(c.id)} className="flex items-center gap-2 text-left">
                        {c.avatarUrl ? <img src={c.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="h-8 w-8 rounded-full bg-[#F4F2EC]" />}
                        <span><span className="font-semibold hover:underline">@{c.username}</span>{isYou && <span className="ml-1 rounded bg-[#FFD701] px-1 text-[10px] font-bold">YOU</span>}<span className="block text-[11px] text-muted">{c.name}</span></span>
                      </button>
                      {c.error && <p className="text-[11px] text-red-700">{c.error}</p>}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold">{n(c.followers)}</td>
                    <td className="px-3 py-2"><Spark values={c.history.map((h) => h.followers)} /></td>
                    <td className="px-3 py-2 text-right" style={{ color: growth7 != null && growth7 === best("growth7") && rows.length > 1 ? "#16A34A" : undefined }}>{growth7 == null ? <span className="text-xs text-muted">from next week</span> : `${growth7 >= 0 ? "+" : ""}${n(growth7)}`}</td>
                    <td className="px-3 py-2 text-right">{n(last?.postsLast7)}</td>
                    <td className="px-3 py-2 text-right">{n(last?.avgLikes)}</td>
                    <td className="px-3 py-2 text-right">{n(last?.avgComments)}</td>
                    <td className="px-3 py-2 text-right font-semibold" style={{ color: er != null && er === best("er") && rows.length > 1 ? "#16A34A" : undefined }}>{er == null ? "n/a" : `${er.toFixed(2)}%`}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{when(c.lastPostAt)}</td>
                    <td className="px-3 py-2"><button type="button" className="text-xs text-muted underline" onClick={() => window.confirm(`Stop watching @${c.username}?`) && api(`/api/competitors?id=${c.id}`, undefined, "DELETE").then(reload)}>Remove</button></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={10} className="px-3 py-8 text-center text-muted">No competitors yet. Type a username above and press Watch.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {open && <Detail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, reload } = useLoad<{ competitor: Comp; snaps: (Snap & { topPosts: { recent?: Post[]; top?: Post[] } | null })[] }>(`/api/competitors?id=${id}`);
  const [view, setView] = useState<"top" | "recent">("top");
  const c = data?.competitor;
  const last = data?.snaps[data.snaps.length - 1];
  const posts = (view === "top" ? last?.topPosts?.top : last?.topPosts?.recent) ?? [];
  const formats = (last?.topPosts?.recent ?? []).reduce<Record<string, { n: number; likes: number }>>((m, p) => {
    const k = p.media_product_type === "REELS" ? "Reels" : p.media_type === "CAROUSEL_ALBUM" ? "Carousels" : p.media_type === "VIDEO" ? "Videos" : "Images";
    m[k] = { n: (m[k]?.n ?? 0) + 1, likes: (m[k]?.likes ?? 0) + (p.like_count ?? 0) };
    return m;
  }, {});
  const hours = (last?.topPosts?.recent ?? []).reduce<Record<number, number>>((m, p) => { const h = (new Date(p.timestamp).getUTCHours() + 1) % 24; m[h] = (m[h] ?? 0) + 1; return m; }, {});
  const peak = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div className="h-full w-full max-w-3xl overflow-y-auto bg-[#F4F2EC] p-5" onClick={(e) => e.stopPropagation()}>
        {!c ? <Msg /> : (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              {c.avatarUrl && <img src={c.avatarUrl} alt="" className="h-12 w-12 rounded-full" />}
              <div className="flex-1"><p className="text-lg font-semibold">@{c.username}</p><p className="text-xs text-muted">{c.name} · checked {when(c.lastCheckedAt)}</p></div>
              <Ghost onClick={() => api("/api/competitors", { id, refresh: true }).then(reload)}>Check now</Ghost>
              <button type="button" onClick={onClose} className="text-xl">×</button>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <a className="rounded-lg bg-white px-3 py-2 font-semibold" href={`https://instagram.com/${c.username}`} target="_blank" rel="noreferrer">Open their Instagram</a>
              <a className="rounded-lg bg-white px-3 py-2 font-semibold" href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${encodeURIComponent(c.name || c.username)}&search_type=keyword_unordered`} target="_blank" rel="noreferrer">See their live ads (Meta Ad Library)</a>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["Followers", n(c.followers)], ["Posts in total", n(c.mediaCount)], ["Posts last 7 days", n(last?.postsLast7)], ["Usually posts at", peak ? `${peak[0]}:00 Lagos` : "n/a"]] as const).map(([l, v]) => <Box key={l}><p className="text-[11px] font-semibold uppercase text-muted">{l}</p><p className="text-lg font-semibold">{v}</p></Box>)}
            </div>
            {Object.keys(formats).length > 0 && (
              <Box>
                <p className="text-sm font-semibold">What formats they use (last 30 posts)</p>
                <div className="mt-2 flex flex-wrap gap-2">{Object.entries(formats).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => <span key={k} className="rounded-lg bg-[#F4F2EC] px-3 py-1.5 text-sm"><b>{k}</b>: {v.n} posts · {n(v.likes / v.n)} likes each</span>)}</div>
              </Box>
            )}
            <div className="flex gap-1">{(["top", "recent"] as const).map((v) => <button key={v} type="button" onClick={() => setView(v)} className="h-8 rounded-lg px-3 text-xs font-semibold" style={view === v ? { background: "#0E0E0E", color: "#fff" } : { background: "#fff" }}>{v === "top" ? "Best posts" : "Latest posts"}</button>)}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {posts.map((p) => (
                <a key={p.id} href={p.permalink} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl bg-white">
                  {(p.thumbnail_url || p.media_url) ? <img src={p.thumbnail_url || p.media_url} alt="" className="aspect-square w-full object-cover" /> : <div className="aspect-square bg-[#FFF8CC]" />}
                  <div className="p-2 text-xs"><p>❤ {n(p.like_count)} · 💬 {n(p.comments_count)}</p><p className="line-clamp-2 text-muted">{p.caption}</p><p className="text-[10px] text-muted">{when(p.timestamp)}</p></div>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
