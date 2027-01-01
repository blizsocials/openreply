import type { BdMedia } from "./competitors";

/** Competitor watch sums. Pure, so they can be tested: no database and no Instagram here. */

export const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
const DAY = 86_400_000;
export type RivalPost = { id: string; who: string; opening: string; caption: string; kind: "Reel" | "Carousel" | "Photo"; at: string; url: string; image: string | null; likes: number | null; comments: number; times: number | null };
export type Side = { followers: number | null; grew: number | null; grewDays: number; perWeek: number | null; likes: number | null; perThousand: number | null; kinds: { kind: string; n: number }[]; best: { kind: string; times: number } | null; hours: number[]; days: number[] };

export const kindOf = (p: { media_type?: string; media_product_type?: string }): RivalPost["kind"] => (p.media_product_type === "REELS" || p.media_type === "VIDEO" ? "Reel" : p.media_type === "CAROUSEL_ALBUM" ? "Carousel" : "Photo");
const firstLine = (c: string) => (c.split("\n").map((x) => x.trim()).find((x) => x.replace(/[^\p{L}\p{N}]/gu, "").length > 2) ?? "").slice(0, 160);

/** Their posts, each measured against what that account usually gets, not against a bigger account. */
export function postsOf(who: string, media: BdMedia[], now: number, days = 45): RivalPost[] {
  const counted = media.slice(0, 40).map((m) => m.like_count).filter((n): n is number => typeof n === "number"), usual = counted.length >= 5 ? median(counted) : 0;
  return media.filter((m) => now - Date.parse(m.timestamp) < days * DAY).map((m) => ({
    id: m.id, who, caption: (m.caption ?? "").slice(0, 500), opening: firstLine(m.caption ?? ""), kind: kindOf(m), at: new Date(m.timestamp).toISOString(), url: m.permalink,
    image: m.thumbnail_url ?? (m.media_type === "VIDEO" ? null : m.media_url ?? null), likes: m.like_count ?? null, comments: m.comments_count ?? 0,
    times: usual > 0 && typeof m.like_count === "number" ? Math.round((m.like_count / usual) * 10) / 10 : null,
  }));
}

/** One account's last 30 days in the same words for us and for them. */
export function sideOf(media: { like_count?: number; comments_count?: number; timestamp: string; media_type?: string; media_product_type?: string }[], followers: number | null, history: { date: string; followers: number }[], now: number): Side {
  const month = media.filter((m) => now - Date.parse(m.timestamp) < 30 * DAY), liked = month.map((m) => m.like_count).filter((n): n is number => typeof n === "number"), likes = liked.length ? median(liked) : null;
  // The oldest post we hold tells how many days we can really speak for.
  const oldest = media.length ? Math.min(...media.map((m) => Date.parse(m.timestamp))) : now, span = Math.min(30, Math.max(7, (now - oldest) / DAY));
  const h = [...history].filter((s) => now - Date.parse(s.date) < 32 * DAY && s.followers > 0).sort((a, b) => a.date.localeCompare(b.date)), a = h[0], z = h[h.length - 1];
  const count = (key: (d: Date) => number) => { const by = new Map<number, number>(); for (const m of month) { const k = key(new Date(Date.parse(m.timestamp) + 3_600_000)); by.set(k, (by.get(k) ?? 0) + 1); } return [...by.entries()].sort((x, y) => y[1] - x[1]).map(([k]) => k); };
  const kinds = (["Reel", "Carousel", "Photo"] as const).map((kind) => { const l = month.filter((m) => kindOf(m) === kind); return { kind, n: l.length, mid: median(l.map((m) => m.like_count).filter((n): n is number => typeof n === "number")) }; }).filter((k) => k.n);
  const top = likes ? [...kinds].filter((k) => k.n >= 2).sort((x, y) => y.mid - x.mid)[0] : undefined;
  return {
    followers, grew: a && z && a !== z ? z.followers - a.followers : null, grewDays: a && z ? Math.round((Date.parse(z.date) - Date.parse(a.date)) / DAY) : 0,
    perWeek: media.length ? Math.round((month.filter((m) => now - Date.parse(m.timestamp) < span * DAY).length / span) * 70) / 10 : null,
    likes: likes === null ? null : Math.round(likes), perThousand: likes !== null && followers ? Math.round((likes / followers) * 10_000) / 10 : null,
    kinds: kinds.map(({ kind, n }) => ({ kind, n })), best: top && likes && top.mid / likes >= 1.15 ? { kind: top.kind, times: Math.round((top.mid / likes) * 10) / 10 } : null,
    hours: count((d) => d.getUTCHours()).slice(0, 2), days: count((d) => (d.getUTCDay() + 6) % 7).slice(0, 2),
  };
}
