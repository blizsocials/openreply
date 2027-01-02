import type { SchedulePlatform } from "@/lib/schedule/media-fit";
import type { TiktokSettings } from "@/components/tiktok-post-panel";
import type { PlatformSettings } from "@/lib/schedule/platform-settings";

export type Account = { id: string; username: string; name?: string | null; profilePictureUrl?: string | null };

export type Channel = { id: string; name: string; platform: string; clientName: string; instagramAccountId: string | null; avatarUrl?: string | null; handle?: string | null };

export type Post = {
  id: string;
  instagramAccountId: string | null;
  caption: string;
  mediaAssetIds: string[];
  mediaKind?: string;
  videoUrl?: string | null;
  scheduledAt: string;
  platforms?: string[];
  socialConnectionIds?: string[];
  facebookPostId?: string | null;
  externalPostIds?: Record<string, string> | null;
  coverAssetId?: string | null;
  youtubePrivacy?: string | null;
  youtubeTitle?: string | null;
  tiktokSettings?: TiktokSettings | null;
  platformSettings?: PlatformSettings | null;
  tags?: string[];
  teamNote?: string | null;
  repeatEveryDays?: number | null;
  repeatUntil?: string | null;
  repeatOfId?: string | null;
  /** From a Growth Studio plan: shown on the calendar at its planned time even as a draft. */
  planId?: string | null;
  /** Instagram results, measured daily. */
  results?: PostResults | null;
  /** The client's answer from their portal. */
  approval?: { status: "APPROVED" | "CHANGES" | string; note: string; decidedAt: string | null } | null;
  status: string;
  permalink: string | null;
  errorMessage: string | null;
  updatedAt?: string;
};

export type PostResults = { reach: number | null; views: number | null; likes: number | null; comments: number | null; saves: number | null; shares: number | null; fetchedAt: string | null };

export type BestSlot = { weekday: number; hour: number; score: number; posts: number };

export const BLACK = "#0E0E0E";
export const YELLOW = "#FFD701";

export const PLATFORM_LABEL: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  threads: "Threads",
  telegram: "Telegram",
  pinterest: "Pinterest",
  google_business: "Google Business",
  x: "X",
};

export const POSTABLE: SchedulePlatform[] = ["instagram", "facebook", "youtube", "tiktok", "linkedin", "threads", "pinterest", "google_business", "x", "telegram"];

/** Every platform a post goes to, in a stable order. */
export function postPlatforms(p: Post, channelOf: Map<string, Channel>): SchedulePlatform[] {
  const list = new Set<SchedulePlatform>();
  for (const pl of p.platforms ?? []) if (pl === "instagram" || pl === "facebook") list.add(pl);
  for (const id of p.socialConnectionIds ?? []) {
    const pl = channelOf.get(id)?.platform as SchedulePlatform | undefined;
    if (pl && POSTABLE.includes(pl)) list.add(pl);
  }
  return POSTABLE.filter((x) => list.has(x));
}

/** A picture for the post: its first image, its cover, or nothing (video without a cover). */
export function postThumb(p: Post): string | null {
  if (p.mediaAssetIds?.[0]) return `/api/media/${p.mediaAssetIds[0]}`;
  if (p.coverAssetId) return `/api/media/${p.coverAssetId}`;
  return null;
}

export const STATUS: Record<string, { label: string; color: string; bg: string }> = {
  DRAFT: { label: "Draft", color: "#6B6A66", bg: "#F1EFE8" },
  SCHEDULED: { label: "Scheduled", color: "#7A5C00", bg: "#FFF6C2" },
  PUBLISHING: { label: "Publishing", color: "#1D3F8F", bg: "#E3ECFF" },
  PUBLISHED: { label: "Published", color: "#1F7A3A", bg: "#E7F5EA" },
  FAILED: { label: "Needs attention", color: "#B42318", bg: "#FDECEA" },
};

export const STATUS_BAR: Record<string, string> = { DRAFT: "#B9B5AA", SCHEDULED: "#E0B400", PUBLISHING: "#3B6FE0", PUBLISHED: "#1F7A3A", FAILED: "#B42318" };

export function startOfWeek(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const day = (x.getDay() + 6) % 7; // Monday first
  x.setDate(x.getDate() - day);
  return x;
}

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function timeLabel(d: Date) {
  return d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?([AaPp])\.?[Mm]\.?$/, (_, x: string) => ` ${x.toLowerCase()}m`);
}

export function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The next few occurrences of the client's best slots, soonest first. */
export function upcomingBest(slots: BestSlot[], from = new Date(), count = 3): Date[] {
  const out: Date[] = [];
  for (let add = 0; add < 14 && out.length < 12; add++) {
    const day = addDays(from, add);
    for (const s of slots) {
      if (day.getDay() !== s.weekday) continue;
      const at = new Date(day);
      at.setHours(s.hour, 0, 0, 0);
      if (at.getTime() > from.getTime() + 15 * 60_000) out.push(at);
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, count);
}
