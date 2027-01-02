/**
 * Blizsocials Schedule: what a post is (worked out from its media) and how it
 * will land on each platform. Pure functions, used by the composer as you type
 * and covered by tests.
 */

export type SchedulePlatform = "instagram" | "facebook" | "youtube" | "tiktok" | "linkedin" | "threads" | "telegram" | "pinterest" | "google_business" | "x";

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
  // A Pin's description.
  pinterest: 500,
  google_business: 1500,
  x: 280,
};

export const X_LIMIT = 280;
const X_LINK = /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|ng|org|net|co|io|africa|tech|app|me|ly|gle|info|shop|store)\b(?:\/\S*)?/gi;
export const hasLink = (t: string) => (X_LINK.lastIndex = 0, X_LINK.test(t));
/** X's own way of counting: every link is 23, and emoji and some scripts count twice. */
export const xLength = (t: string) => (t.match(X_LINK)?.length ?? 0) * 23 + [...t.replace(X_LINK, "")].reduce((n, c) => { const p = c.codePointAt(0)!; return n + (p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2); }, 0);

/** Google turns down an update that has a phone number in its words. */
export const hasPhone = (t: string) => /(?:\+?\d[\s().-]?){10,}/.test(t);

const ok = (label: string, detail = ""): Fit => ({ state: "ok", label, detail });
const warn = (label: string, detail: string): Fit => ({ state: "warn", label, detail });
const block = (label: string, detail: string): Fit => ({ state: "block", label, detail });

/**
 * How this post will land on one platform. "block" means the platform cannot
 * take it. `format` is STORY when Instagram or Facebook should get a Story.
 */
export function fitFor(platform: SchedulePlatform, m: MediaFacts, format: "POST" | "STORY" = "POST"): Fit {
  const v = m.video;
  const shape = v ? shapeOf(v.width, v.height) : null;
  const secs = v?.seconds ?? null;
  const tooLong = m.captionLength > CAPTION_LIMIT[platform];
  const captionWarn = tooLong ? warn("Caption too long", `${platform === "threads" ? "Threads" : platform === "pinterest" ? "A Pin description" : "This platform"} takes ${CAPTION_LIMIT[platform].toLocaleString("en-NG")} characters; the rest will be cut.`) : null;

  if (format === "STORY" && (platform === "instagram" || platform === "facebook")) {
    const name = platform === "instagram" ? "Instagram" : "Facebook";
    if (m.kind === "TEXT") return block("Needs media", `A ${name} Story needs an image or a video.`);
    if (m.kind === "CAROUSEL") return block("One item only", `A ${name} Story takes one image or one video. Choose Post for a carousel.`);
    if (m.kind === "VIDEO") {
      if (secs != null && secs < 3) return block("Too short", `${name} Story videos must be at least 3 seconds.`);
      if (secs != null && secs > 60) return block("Too long", `${name} Story videos can be up to 60 seconds.`);
      return shape === "vertical" ? ok("Story", "Vertical, fills the screen. Stories show no caption.") : warn("Story with bars", `This ${shape} video shows with bars on a Story. Stories show no caption.`);
    }
    return ok("Story", "Crop to Tall 9:16 to fill the screen. Stories show no caption.");
  }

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
      if (m.kind === "VIDEO" && platform === "linkedin") {
        if (secs != null && secs < 3) return block("Too short", "LinkedIn videos must be at least 3 seconds.");
        if (secs != null && secs > 1800) return block("Too long", "LinkedIn videos can be up to 30 minutes.");
        if (tooLong) return captionWarn!;
        return ok("Video", "Posts as a native LinkedIn video. LinkedIn takes a few minutes to process it.");
      }
      if (m.kind === "VIDEO") return block("Text or images only", `${name} posting from here takes text or images for now.`);
      if (m.kind === "TEXT" && !m.captionLength) return block("Write the post", `${name} needs the post text.`);
      if (tooLong) return captionWarn!;
      return ok(m.kind === "TEXT" ? "Text post" : m.kind === "CAROUSEL" ? `${m.images} images` : "Image post");
    }
    case "pinterest": {
      if (m.kind === "TEXT") return block("Needs media", "Pinterest needs an image or a video.");
      if (m.kind === "CAROUSEL" && m.images > 5) return block("Too many images", "Pinterest carousels take 2 to 5 images.");
      if (m.kind === "VIDEO") {
        if (secs != null && secs < 4) return block("Too short", "Pinterest videos must be at least 4 seconds.");
        if (secs != null && secs > 900) return block("Too long", "Pinterest videos can be up to 15 minutes.");
      }
      if (tooLong) return captionWarn!;
      return ok(m.kind === "VIDEO" ? "Video Pin" : m.kind === "CAROUSEL" ? `Carousel Pin of ${m.images}` : "Image Pin", m.kind === "IMAGE" ? "Tall 2:3 images get the most room on Pinterest." : "");
    }
    case "x": {
      if (m.kind === "TEXT" && !m.captionLength) return block("Write the post", "X needs the words.");
      if (tooLong) return block("Too long", "X takes 280 characters. Write a shorter version for it.");
      if (m.kind === "VIDEO" && secs != null && secs > 1200) return block("Too long", "X videos can be up to 20 minutes.");
      if (m.kind === "CAROUSEL" && m.images > 4) return warn("First 4 pictures", "X takes up to 4 pictures, so it gets the first 4.");
      return ok(m.kind === "TEXT" ? "Post" : m.kind === "VIDEO" ? "Video" : m.kind === "CAROUSEL" ? `${m.images} pictures` : "Post with a picture", "Leave links out, unless this X account was added through Buffer.");
    }
    case "google_business": {
      if (m.kind === "VIDEO") return block("Picture or words only", "Google Business updates take words and one picture, not video.");
      if (!m.captionLength) return block("Write the post", "Google Business needs the words.");
      if (tooLong) return block("Too long", "Google Business takes up to 1,500 characters. Write a shorter version for it.");
      return m.kind === "CAROUSEL" ? warn("First picture only", "Google Business takes one picture, so it gets the first.") : ok(m.kind === "TEXT" ? "Update" : "Update with a picture", "Leave phone numbers out of the words. Google turns those down.");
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
