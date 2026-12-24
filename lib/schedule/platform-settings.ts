import { z } from "zod";
import type { SchedulePlatform } from "@/lib/schedule/media-fit";

/**
 * Blizsocials Schedule: each platform's extras on a post, kept in one JSON
 * column so new options never need a database change. Pure functions, shared
 * by the composer, the API checks and the publisher, and covered by tests.
 */

export type PostFormat = "POST" | "STORY";

export type PlatformSettings = {
  /** A platform's own caption. Missing or empty means the main caption. */
  captions?: Partial<Record<SchedulePlatform, string>>;
  instagram?: {
    format?: PostFormat; firstComment?: string; collaborators?: string[];
    /** Cover choices offered to the client in their portal (image ids). For a video it is the cover; for a post, the first image. */
    coverOptions?: string[];
    /** The client chose the cover (or uploaded it) in their portal. */
    coverByClient?: boolean;
    /** Post a Reel as a trial reel (shown to non-followers first). SS_PERFORMANCE: Instagram shares it with followers if it does well; MANUAL: the team decides in the Instagram app. */
    trial?: "SS_PERFORMANCE" | "MANUAL";
  };
  facebook?: { format?: PostFormat };
  pinterest?: { boardId?: string; boardName?: string; title?: string; link?: string; altText?: string };
};

const username = z.string().trim().transform((u) => u.replace(/^@+/, "")).pipe(z.string().regex(/^[A-Za-z0-9._]{1,30}$/, "Collaborators must be Instagram usernames"));

export const platformSettingsSchema = z.object({
  captions: z.record(z.string(), z.string().max(5000)).optional(),
  instagram: z.object({
    format: z.enum(["POST", "STORY"]).optional(),
    firstComment: z.string().max(2200).optional(),
    collaborators: z.array(username).max(3, "Instagram allows up to 3 collaborators").optional(),
    coverOptions: z.array(z.string().min(1).max(40)).max(6, "Offer up to 6 cover options").optional(),
    coverByClient: z.boolean().optional(),
    trial: z.enum(["SS_PERFORMANCE", "MANUAL"]).optional(),
  }).optional(),
  facebook: z.object({ format: z.enum(["POST", "STORY"]).optional() }).optional(),
  pinterest: z.object({
    boardId: z.string().max(64).optional(),
    boardName: z.string().max(200).optional(),
    title: z.string().max(100, "Pinterest titles can be up to 100 characters").optional(),
    link: z.string().max(2048).optional(),
    altText: z.string().max(500, "Pinterest alt text can be up to 500 characters").optional(),
  }).optional(),
}).strict();

/** Removes empty values so stored settings stay small and "empty" means "use the default". */
export function cleanSettings(s: PlatformSettings | null | undefined): PlatformSettings | null {
  if (!s) return null;
  const out: PlatformSettings = {};
  const captions = Object.fromEntries(Object.entries(s.captions ?? {}).filter(([, v]) => typeof v === "string" && v.trim()));
  if (Object.keys(captions).length) out.captions = captions;
  const ig = {
    ...(s.instagram?.format === "STORY" ? { format: "STORY" as const } : {}),
    ...(s.instagram?.firstComment?.trim() ? { firstComment: s.instagram.firstComment.trim() } : {}),
    ...(s.instagram?.collaborators?.length ? { collaborators: [...new Set(s.instagram.collaborators.map((u) => u.trim().replace(/^@+/, "")).filter(Boolean))] } : {}),
    ...(s.instagram?.coverOptions?.length ? { coverOptions: [...new Set(s.instagram.coverOptions)].slice(0, 6) } : {}),
    ...(s.instagram?.coverByClient ? { coverByClient: true } : {}),
    ...(s.instagram?.trial && s.instagram.format !== "STORY" ? { trial: s.instagram.trial } : {}),
  };
  if (Object.keys(ig).length) out.instagram = ig;
  if (s.facebook?.format === "STORY") out.facebook = { format: "STORY" };
  const pin = Object.fromEntries(Object.entries(s.pinterest ?? {}).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, (v as string).trim()]));
  if (Object.keys(pin).length) out.pinterest = pin;
  return Object.keys(out).length ? out : null;
}

/** The caption a platform receives: its own if one was written, otherwise the main one. */
export function captionFor(caption: string, settings: PlatformSettings | null | undefined, platform: SchedulePlatform): string {
  const own = settings?.captions?.[platform];
  return own && own.trim() ? own : caption;
}

/** Whether Instagram or Facebook get this as a Story. Other platforms always get a post. */
export function formatFor(settings: PlatformSettings | null | undefined, platform: SchedulePlatform): PostFormat {
  if (platform === "instagram") return settings?.instagram?.format === "STORY" ? "STORY" : "POST";
  if (platform === "facebook") return settings?.facebook?.format === "STORY" ? "STORY" : "POST";
  return "POST";
}

export function isHttpsUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * What still stops a post from being scheduled, in plain words, or null.
 * Drafts are not checked. `images` and `isVideo` describe the media.
 */
export function settingsProblem(
  settings: PlatformSettings | null | undefined,
  ctx: { platforms: SchedulePlatform[]; images: number; isVideo: boolean },
): string | null {
  const s = settings ?? {};
  for (const p of ["instagram", "facebook"] as const) {
    if (!ctx.platforms.includes(p) || formatFor(s, p) !== "STORY") continue;
    const name = p === "instagram" ? "Instagram" : "Facebook";
    if (!ctx.isVideo && ctx.images !== 1) return `A ${name} Story takes one image or one video. Choose Post for a carousel.`;
  }
  if (ctx.platforms.includes("instagram") && s.instagram?.trial && !ctx.isVideo) return "A trial reel needs one video. Turn off Trial reel for a photo or carousel.";
  if (ctx.platforms.includes("pinterest")) {
    const pin = s.pinterest ?? {};
    if (!pin.boardId) return "Choose a Pinterest board";
    if (pin.link && !isHttpsUrl(pin.link)) return "The Pinterest link must be a full web address starting with https://";
    if (!ctx.isVideo && ctx.images > 5) return "Pinterest carousels take 2 to 5 images";
  }
  return null;
}
