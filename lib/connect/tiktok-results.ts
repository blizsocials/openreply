import { open, zernio } from "@/lib/connect/zernio-tiktok";

/**
 * TikTok results, without adverts: the plain view, like and comment counts
 * leave paid ones out (TikTok's "IncludingPaid" counts are never asked for).
 * Each video counts in the period it was published.
 */
export type TiktokVideo = { url: string | null; caption: string; publishedAt: string | null; views: number | null; likes: number | null; comments: number | null; shares: number | null };
export type TiktokResults = { followers: number | null; videos: number | null; views: number | null; likes: number | null; comments: number | null; shares: number | null; top: TiktokVideo[] };

type Metrics = Record<string, number | null | undefined>;

export async function tiktokResults(connectionId: string, since: string, until: string): Promise<TiktokResults> {
  const { key, accountId } = await open(connectionId);
  const days = { fromDate: since, toDate: until };
  const [account, posts] = await Promise.all([
    zernio<{ data: Array<{ metrics: Metrics }> }>(key, `/metrics/accounts?${new URLSearchParams({ accountId, ...days, groupBy: "account", granularity: "total", attribution: "publish", metrics: "followers,postCount,views,likes,comments,shares" })}`),
    zernio<{ data: Array<{ platformPostUrl: string | null; publishedAt: string | null; metrics: Metrics; post?: { content?: string | null } | null }> }>(key, `/metrics/posts?${new URLSearchParams({ accountId, ...days, include: "post", sort: "views-desc", limit: "5", metrics: "views,likes,comments,shares" })}`),
  ]);
  const m = account.data[0]?.metrics ?? {};
  const n = (x: Metrics, k: string) => x[k] ?? null;
  return {
    followers: n(m, "followers"), videos: n(m, "postCount"), views: n(m, "views"), likes: n(m, "likes"), comments: n(m, "comments"), shares: n(m, "shares"),
    top: posts.data.map((p) => ({ url: p.platformPostUrl?.startsWith("https://") ? p.platformPostUrl : null, caption: (p.post?.content ?? "").trim(), publishedAt: p.publishedAt, views: n(p.metrics, "views"), likes: n(p.metrics, "likes"), comments: n(p.metrics, "comments"), shares: n(p.metrics, "shares") })),
  };
}
