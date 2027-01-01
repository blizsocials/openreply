import { dated } from "@/lib/schedule/spread";

type Media = { id: string; caption?: string; media_type: string; media_product_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; like_count?: number; comments_count?: number };
export type BestPost = { id: string; caption: string; kind: "Reel" | "Carousel" | "Picture"; thumb: string | null; permalink: string; at: string; likes: number; comments: number; /** 2.5 means two and a half times this client's usual. */ times: number; dated: boolean; /** Instagram will not hand the file back. */ locked: boolean };

/** Followers have mostly forgotten a post after this long. */
export const REST_DAYS = 30;

/** Posts that clearly beat the client's usual, strongest first. A comment counts as two likes. */
export function rankPosts(media: Media[], now = Date.now(), limit = 24): BestPost[] {
  const score = (m: Media) => (m.like_count ?? 0) + 2 * (m.comments_count ?? 0);
  const scores = media.map(score).filter((s) => s > 0).sort((a, b) => a - b);
  if (scores.length < 5) return [];
  const usual = scores.length % 2 ? scores[(scores.length - 1) / 2] : (scores[scores.length / 2 - 1] + scores[scores.length / 2]) / 2;
  return media.filter((m) => m.timestamp && now - Date.parse(m.timestamp) > REST_DAYS * 86_400_000 && score(m) >= usual * 1.3)
    .sort((a, b) => score(b) - score(a)).slice(0, limit)
    .map((m) => ({
      id: m.id, caption: m.caption ?? "", kind: m.media_type === "VIDEO" ? "Reel" : m.media_type === "CAROUSEL_ALBUM" ? "Carousel" : "Picture",
      thumb: m.thumbnail_url ?? (m.media_type === "VIDEO" ? null : m.media_url ?? null), permalink: m.permalink ?? "", at: m.timestamp!, likes: m.like_count ?? 0, comments: m.comments_count ?? 0,
      times: Math.round((score(m) / usual) * 10) / 10, dated: dated(m.caption ?? ""), locked: !m.media_url && m.media_type !== "CAROUSEL_ALBUM",
    }));
}
