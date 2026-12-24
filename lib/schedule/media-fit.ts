/**
 * Blizsocials Schedule: what a post is (worked out from its media) and how it
 * will land on each platform. Pure functions, used by the composer as you type
 * and covered by tests.
 */

export type SchedulePlatform = "instagram" | "facebook" | "youtube" | "tiktok" | "linkedin" | "threads" | "telegram";

export type VideoFacts = { seconds: number | null; width: number; height: number; bytes: number };

export type MediaFacts = {
  /** TEXT: words only. IMAGE: one image. CAROUSEL: 2 to 10 images. VIDEO: one video. */
  kind: "TEXT" | "IMAGE" | "CAROUSEL" | "VIDEO";
  images: number;
  video: VideoFacts | null;
  captionLength: number;
};

export type FitState = "ok" | "warn" | "block";
export type Fit = { state: FitState; label: string; detail: string };

export function mediaKindOf(images: number, hasVideo: boolean): MediaFacts["kind"] {
  if (hasVideo) return "VIDEO";
  if (images > 1) return "CAROUSEL";
  if (images === 1) return "IMAGE";
  return "TEXT";
}

export function shapeOf(width: number, height: number): "vertical" | "square" | "horizontal" {
  if (!width || !height) return "vertical";
  const r = width / height;
  if (r < 0.9) return "vertical";
  if (r > 1.1) return "horizontal";
  return "square";
}

/** "16:9", "9:16", "4:5" and so on, or a decimal ratio when it is not a common one. */
export function ratioLabel(width: number, height: number): string {
  if (!width || !height) return "";
  const common: Array<[number, string]> = [[16 / 9, "16:9"], [9 / 16, "9:16"], [4 / 5, "4:5"], [1, "1:1"], [4 / 3, "4:3"], [3 / 4, "3:4"], [1.91, "1.91:1"], [2 / 3, "2:3"]];
  const r = width / height;
  const hit = common.find(([v]) => Math.abs(v - r) < 0.03);
  return hit ? hit[1] : `${r.toFixed(2)}:1`;
}

export function durationLabel(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

export function sizeLabel(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** The longest caption each platform accepts. */
export const CAPTION_LIMIT: Record<SchedulePlatform, number> = {
  instagram: 2200,
  facebook: 63206,
  youtube: 5000,
  tiktok: 2200,
  linkedin: 3000,
  threads: 500,
  telegram: 4096,
};

const ok = (label: string, detail = ""): Fit => ({ state: "ok", label, detail });
const warn = (label: string, detail: string): Fit => ({ state: "warn", label, detail });
const block = (label: string, detail: string): Fit => ({ state: "block", label, detail });

/** How this post will land on one platform. "block" means the platform cannot take it. */
export function fitFor(platform: SchedulePlatform, m: MediaFacts): Fit {
  const v = m.video;
  const shape = v ? shapeOf(v.width, v.height) : null;
  const secs = v?.seconds ?? null;
  const tooLong = m.captionLength > CAPTION_LIMIT[platform];
  const captionWarn = tooLong ? warn("Caption too long", `${platform === "threads" ? "Threads" : "This platform"} takes ${CAPTION_LIMIT[platform].toLocaleString("en-NG")} characters; the rest will be cut.`) : null;

  switch (platform) {
    case "instagram": {
      if (m.kind === "TEXT") return block("Needs media", "Instagram needs an image or a video.");
      if (m.kind === "VIDEO") {
        if (secs != null && secs < 3) return block("Too short", "Instagram Reels must be at least 3 seconds.");
        if (secs != null && secs > 900) return block("Too long", "Instagram Reels can be up to 15 minutes.");
        if (tooLong) return captionWarn!;
        return shape === "vertical" ? ok("Reel", "Vertical, fills the screen.") : warn("Reel with bars", `This ${shape} video shows with black bars above and below.`);
      }
      if (tooLong) return captionWarn!;
      return ok(m.kind === "CAROUSEL" ? `Carousel of ${m.images}` : "Feed post");
    }
    case "facebook": {
      if (m.kind === "TEXT") return block("Needs media", "Facebook posting from here needs an image or a video.");
      return ok(m.kind === "VIDEO" ? "Video" : m.kind === "CAROUSEL" ? `${m.images} photos` : "Photo post");
    }
    case "youtube": {
      if (m.kind !== "VIDEO") return block("Needs a video", "YouTube only takes videos.");
      if (shape === "vertical" && secs != null && secs <= 180) return ok("Short", "Vertical and 3 minutes or less, so YouTube shows it as a Short.");
      return ok("Regular video", shape === "vertical" ? "Vertical but longer than 3 minutes, so it posts as a regular video." : "Horizontal, so it posts as a regular video.");
    }
    case "tiktok": {
      if (m.kind !== "VIDEO") return block("Needs a video", "TikTok posting from here takes videos.");
      if (secs != null && secs < 3) return block("Too short", "TikTok videos must be at least 3 seconds.");
      if (tooLong) return captionWarn!;
      return shape === "vertical" ? ok("Video", "Vertical, fills the screen.") : warn("Video with bars", `This ${shape} video shows with black bars on TikTok.`);
    }
    case "linkedin":
    case "telegram": {
      const name = platform === "linkedin" ? "LinkedIn" : "Telegram";
      if (m.kind === "VIDEO") return block("Text or images only", `${name} posting from here takes text or images for now.`);
      if (m.kind === "TEXT" && !m.captionLength) return block("Write the post", `${name} needs the post text.`);
      if (tooLong) return captionWarn!;
      return ok(m.kind === "TEXT" ? "Text post" : m.kind === "CAROUSEL" ? `${m.images} images` : "Image post");
    }
    case "threads": {
      if (m.kind === "TEXT" && !m.captionLength) return block("Write the post", "Threads needs the post text.");
      if (m.kind === "VIDEO" && secs != null && secs > 300) return block("Too long", "Threads videos can be up to 5 minutes.");
      if (tooLong) return captionWarn!;
      return ok(m.kind === "TEXT" ? "Text post" : m.kind === "VIDEO" ? "Video" : m.kind === "CAROUSEL" ? `Carousel of ${m.images}` : "Image post");
    }
  }
}

/** A short description of the media, for the composer: "Video, horizontal". */
export function describeMedia(m: MediaFacts): string {
  if (m.kind === "VIDEO" && m.video) return `Video, ${shapeOf(m.video.width, m.video.height)}`;
  if (m.kind === "VIDEO") return "Video";
  if (m.kind === "CAROUSEL") return `Carousel, ${m.images} images`;
  if (m.kind === "IMAGE") return "Image";
  return "Text only";
}
