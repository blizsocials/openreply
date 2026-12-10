"use client";

import { useMemo, useState } from "react";
import { Box, when } from "@/components/growth/ui";

export type CompetitorPost = {
  id: string;
  caption?: string;
  like_count?: number;
  comments_count?: number;
  timestamp: string;
  media_type: string;
  media_product_type?: string;
  permalink: string;
  media_url?: string;
  thumbnail_url?: string;
};

export type CompetitorPostSnapshot = {
  date: string;
  topPosts: { recent?: CompetitorPost[]; top?: CompetitorPost[] } | null;
};

const formats = ["Reels", "Carousels", "Videos", "Images"] as const;
type Format = (typeof formats)[number];
const rankings = {
  interactions: "Most likes + comments",
  likes: "Most likes",
  comments: "Most comments",
  recent: "Most recent",
} as const;
type Ranking = keyof typeof rankings;

export function postFormat(post: CompetitorPost): Format {
  if (post.media_product_type === "REELS") return "Reels";
  if (post.media_type === "CAROUSEL_ALBUM") return "Carousels";
  if (post.media_type === "VIDEO") return "Videos";
  return "Images";
}

function metric(post: CompetitorPost, ranking: Ranking): number | null {
  if (ranking === "recent") return Date.parse(post.timestamp);
  if (ranking === "likes") return post.like_count ?? null;
  if (ranking === "comments") return post.comments_count ?? null;
  if (post.like_count == null || post.comments_count == null) return null;
  return post.like_count + post.comments_count;
}

const count = (value: number | null | undefined) => value == null ? "Unavailable" : value.toLocaleString("en-NG");
const DAY = 86_400_000;
const WAT = 3_600_000;
const initialCount = 3;

export function CompetitorPostRankings({ snapshots }: { snapshots: CompetitorPostSnapshot[] }) {
  const [ranking, setRanking] = useState<Ranking>("interactions");
  const [format, setFormat] = useState<Format | "all">("all");
  const [days, setDays] = useState(30);
  const [limit, setLimit] = useState(initialCount);
  const [today] = useState(() => Math.floor((Date.now() + WAT) / DAY) * DAY - WAT);
  const posts = useMemo(() => {
    const byId = new Map<string, CompetitorPost>();
    for (const snapshot of snapshots) {
      for (const post of snapshot.topPosts?.recent ?? snapshot.topPosts?.top ?? []) byId.set(post.id, post);
    }
    return Array.from(byId.values());
  }, [snapshots]);
  const earliestDay = today - (days - 1) * DAY;
  const candidates = posts.filter((post) => {
    const publishedAt = Date.parse(post.timestamp);
    return publishedAt >= earliestDay && publishedAt < today + DAY && (format === "all" || postFormat(post) === format);
  });
  const sorted = candidates.flatMap((post) => {
    const value = metric(post, ranking);
    return value == null ? [] : [{ post, value }];
  }).sort((a, b) => b.value - a.value || Date.parse(b.post.timestamp) - Date.parse(a.post.timestamp) || a.post.id.localeCompare(b.post.id));

  return (
    <Box>
      <h2 className="text-base font-semibold">Top posts</h2>
      <p className="mt-1 text-sm text-muted">Rank captured posts by their latest available counts. The date filter uses when a post was published.</p>
      <div className="my-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-xs font-semibold">Rank by
          <select className="h-11 min-w-0 rounded-lg border border-border bg-white px-2 text-sm" value={ranking} onChange={(e) => { setRanking(e.target.value as Ranking); setLimit(initialCount); }}>
            {Object.entries(rankings).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">Published in
          <select className="h-11 min-w-0 rounded-lg border border-border bg-white px-2 text-sm" value={days} onChange={(e) => { setDays(Number(e.target.value)); setLimit(initialCount); }}>
            {[7, 30, 90].map((value) => <option key={value} value={value}>Last {value} days</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">Format
          <select className="h-11 min-w-0 rounded-lg border border-border bg-white px-2 text-sm" value={format} onChange={(e) => { setFormat(e.target.value as Format | "all"); setLimit(initialCount); }}>
            <option value="all">All formats</option>
            {formats.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <p className="mb-2 text-xs text-muted" aria-live="polite">{sorted.length} of {candidates.length} captured posts can be ranked by this metric.</p>
      <p className="mb-4 rounded-lg bg-[#F4F2EC] p-3 text-sm">Shares, saves and reach are unavailable for competitor posts from this Instagram connection.</p>
      {sorted.length === 0 && <p className="py-4 text-sm">Try a wider date range, another format or the Most recent ranking.</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.slice(0, limit).map(({ post }, index) => {
          const image = post.thumbnail_url || (post.media_type !== "VIDEO" ? post.media_url : undefined);
          return (
            <article key={post.id} className="min-w-0 overflow-hidden rounded-xl border border-border bg-white">
              {image && <img src={image} loading="lazy" alt="" className="aspect-[4/3] w-full object-cover" />}
              <div className="space-y-2 p-3 text-sm">
                <p className="text-xs font-semibold">#{index + 1} · {postFormat(post)} · {when(post.timestamp)}</p>
                <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <div><dt>Likes</dt><dd className="font-semibold">{count(post.like_count)}</dd></div>
                  <div><dt>Comments</dt><dd className="font-semibold">{count(post.comments_count)}</dd></div>
                </dl>
                <p className="line-clamp-3 break-words text-muted">{post.caption}</p>
                <a className="inline-flex min-h-11 items-center font-semibold underline" href={post.permalink} target="_blank" rel="noreferrer">Open Instagram post <span className="sr-only">ranked {index + 1}</span></a>
              </div>
            </article>
          );
        })}
      </div>
      {sorted.length > limit && <button type="button" onClick={() => setLimit(limit + 9)} className="mt-3 min-h-11 rounded-lg border border-border px-3 text-sm font-semibold">Show more posts</button>}
    </Box>
  );
}
