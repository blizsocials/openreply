"use client";

import { useEffect, useState } from "react";
import { Block, Metric, fmt } from "@/components/reports/parts";
import type { TiktokResults } from "@/lib/connect/tiktok-results";
import type { GoogleBusinessResults } from "@/lib/connect/google-business-results";

type Range = { from: string; to: string };
type Platform = "tiktok" | "google_business";
type Answer = { name: string; results: TiktokResults | GoogleBusinessResults };
const PATH: Record<Platform, string> = { tiktok: "/api/tiktok/report", google_business: "/api/google-business/report" };
const NAME: Record<Platform, string> = { tiktok: "TikTok", google_business: "Google Business" };

/** One client on TikTok or Google Business, this period beside the one before. */
export default function ChannelReport({ platform, query, range, prev, rangeLabel, prevLabel }: { platform: Platform; query: string; range: Range; prev: Range; rangeLabel: string; prevLabel: string }) {
  const [now, setNow] = useState<Answer | null>(null);
  const [before, setBefore] = useState<Answer | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    if (!query) return;
    let live = true;
    const get = (r: Range) => fetch(`${PATH[platform]}?${query}&since=${r.from}&until=${r.to}`).then((x) => x.json());
    void Promise.resolve().then(() => { if (live) { setBusy(true); setErr(null); } });
    Promise.all([get(range), get(prev).catch(() => null)])
      .then(([a, b]) => {
        if (!live) return;
        if (!a.success) { setErr(a.error ?? `Could not load ${NAME[platform]}`); setNow(null); return; }
        setNow(a.data);
        setBefore(b?.success ? b.data : null);
      })
      .catch(() => live && setErr(`Could not load ${NAME[platform]}`))
      .finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [platform, query, range, prev]);

  if (err) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted">{err}</p>;
  if (busy || !now) return <p className="p-6 text-sm text-muted">Loading the {NAME[platform]} report…</p>;
  const intro = (text: string) => <p className="rounded-xl bg-[#F4F4F4] p-3 text-xs text-[#333]">{now.name}. {text} {rangeLabel} compared with {prevLabel}.</p>;

  if (platform === "google_business") {
    const r = now.results as GoogleBusinessResults, b = before?.results as GoogleBusinessResults | undefined;
    return (
      <div className="space-y-4">
        {intro("Google gives these numbers a few days late, so the last days can still grow.")}
        <Block title="How people found the business">
          <Metric label="Seen on Search" value={r.search} prev={b?.search} />
          <Metric label="Seen on Maps" value={r.maps} prev={b?.maps} />
        </Block>
        <Block title="What they did next">
          <Metric label="Calls" value={r.calls} prev={b?.calls} />
          <Metric label="Asked for directions" value={r.directions} prev={b?.directions} />
          <Metric label="Website visits" value={r.website} prev={b?.website} />
        </Block>
      </div>
    );
  }

  const r = now.results as TiktokResults, b = before?.results as TiktokResults | undefined;
  return (
    <div className="space-y-4">
      {intro("Without adverts. Each video counts in the period it was published.")}
      <Block title="TikTok">
        <Metric label="Followers" value={r.followers} prev={b?.followers} />
        <Metric label="Videos published" value={r.videos} prev={b?.videos} />
        <Metric label="Views" value={r.views} prev={b?.views} />
        <Metric label="Likes" value={r.likes} prev={b?.likes} />
        <Metric label="Comments" value={r.comments} prev={b?.comments} />
        <Metric label="Shares" value={r.shares} prev={b?.shares} />
      </Block>
      {r.top.length > 0 && (
        <div className="rounded-xl border border-border p-4">
          <p className="text-sm font-semibold" style={{ fontFamily: "var(--font-display)" }}>Most watched videos</p>
          <ul className="mt-2 divide-y divide-border">
            {r.top.map((v, i) => (
              <li key={v.url ?? i} className="flex flex-wrap items-baseline gap-x-5 gap-y-1 py-2.5 text-sm">
                <span className="line-clamp-2 min-w-[200px] flex-1">{v.url ? <a href={v.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">{v.caption || "Video without a caption"}</a> : v.caption || "Video without a caption"}</span>
                {([["views", v.views], ["likes", v.likes], ["comments", v.comments]] as const).map(([k, n]) => <span key={k} className="tabular-nums text-[#666]"><b className="font-semibold text-black">{n == null ? "Not shown" : fmt(n)}</b> {k}</span>)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
