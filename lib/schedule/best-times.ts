/**
 * Best times to post, from a client's own Instagram history: the weekday and
 * hour (Lagos time) where their recent posts earned the most likes and comments
 * on average. Needs at least 8 posts; otherwise nothing is suggested.
 */

export type BestSlot = { weekday: number; hour: number; score: number; posts: number };

const LAGOS_OFFSET_MS = 60 * 60 * 1000; // WAT, no daylight saving

export function bestSlots(media: Array<{ timestamp?: string; like_count?: number; comments_count?: number }>, limit = 4): BestSlot[] {
  const dated = media.filter((m) => m.timestamp && Number.isFinite(Date.parse(m.timestamp)));
  if (dated.length < 8) return [];
  const cells = new Map<string, { sum: number; n: number; weekday: number; hour: number }>();
  for (const m of dated) {
    const t = new Date(Date.parse(m.timestamp!) + LAGOS_OFFSET_MS);
    const weekday = t.getUTCDay();
    const hour = t.getUTCHours();
    const key = `${weekday}-${hour}`;
    const c = cells.get(key) ?? { sum: 0, n: 0, weekday, hour };
    c.sum += (m.like_count ?? 0) + 2 * (m.comments_count ?? 0);
    c.n += 1;
    cells.set(key, c);
  }
  // A slot needs two posts behind it unless the account posts rarely.
  const minPosts = dated.length >= 30 ? 2 : 1;
  return [...cells.values()]
    .filter((c) => c.n >= minPosts)
    .map((c) => ({ weekday: c.weekday, hour: c.hour, score: c.sum / c.n, posts: c.n }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
