import { describe, expect, it } from "vitest";
import { captionFor, cleanSettings, formatFor, platformSettingsSchema, settingsProblem } from "@/lib/schedule/platform-settings";
import { fitFor, type MediaFacts } from "@/lib/schedule/media-fit";

const video = (width: number, height: number, seconds: number): MediaFacts => ({ kind: "VIDEO", images: 0, video: { width, height, seconds, bytes: 1 }, captionLength: 40 });
const imgs = (n: number): MediaFacts => ({ kind: n > 1 ? "CAROUSEL" : n === 1 ? "IMAGE" : "TEXT", images: n, video: null, captionLength: 40 });

describe("per-platform captions", () => {
  it("uses a platform's own caption when written, else the main one", () => {
    const s = { captions: { threads: "Short version" } };
    expect(captionFor("Long main caption", s, "threads")).toBe("Short version");
    expect(captionFor("Long main caption", s, "instagram")).toBe("Long main caption");
    expect(captionFor("Main", { captions: { threads: "   " } }, "threads")).toBe("Main");
    expect(captionFor("Main", null, "linkedin")).toBe("Main");
  });
});

describe("formats", () => {
  it("only Instagram and Facebook can be Stories", () => {
    const s = { instagram: { format: "STORY" as const }, facebook: { format: "STORY" as const } };
    expect(formatFor(s, "instagram")).toBe("STORY");
    expect(formatFor(s, "facebook")).toBe("STORY");
    expect(formatFor(s, "threads")).toBe("POST");
    expect(formatFor(null, "instagram")).toBe("POST");
  });
  it("a Story takes one image or one video up to 60 seconds", () => {
    expect(fitFor("instagram", imgs(1), "STORY").state).toBe("ok");
    expect(fitFor("instagram", imgs(3), "STORY").state).toBe("block");
    expect(fitFor("facebook", video(1080, 1920, 45), "STORY").state).toBe("ok");
    expect(fitFor("instagram", video(1080, 1920, 90), "STORY").state).toBe("block");
    expect(fitFor("instagram", video(1920, 1080, 20), "STORY").state).toBe("warn");
  });
});

describe("Pinterest", () => {
  it("takes images, 2 to 5 image carousels and videos of 4 seconds or more", () => {
    expect(fitFor("pinterest", imgs(1)).label).toBe("Image Pin");
    expect(fitFor("pinterest", imgs(4)).state).toBe("ok");
    expect(fitFor("pinterest", imgs(7)).state).toBe("block");
    expect(fitFor("pinterest", imgs(0)).state).toBe("block");
    expect(fitFor("pinterest", video(1000, 1500, 3)).state).toBe("block");
    expect(fitFor("pinterest", video(1000, 1500, 30)).label).toBe("Video Pin");
  });
  it("needs a board and a proper link before scheduling", () => {
    const ctx = { platforms: ["pinterest" as const], images: 1, isVideo: false };
    expect(settingsProblem({}, ctx)).toBe("Choose a Pinterest board");
    expect(settingsProblem({ pinterest: { boardId: "1", link: "blizsocials.com" } }, ctx)).toMatch(/https/);
    expect(settingsProblem({ pinterest: { boardId: "1", link: "https://blizsocials.com" } }, ctx)).toBeNull();
  });
});

describe("checks and clean-up", () => {
  it("refuses a carousel as a Story", () => {
    expect(settingsProblem({ instagram: { format: "STORY" } }, { platforms: ["instagram"], images: 3, isVideo: false })).toMatch(/Story/);
    expect(settingsProblem({ instagram: { format: "STORY" } }, { platforms: ["facebook"], images: 3, isVideo: false })).toBeNull();
  });
  it("accepts up to 3 collaborators and strips the @", () => {
    const ok = platformSettingsSchema.safeParse({ instagram: { collaborators: ["@lumi.ng", "trivo_games"] } });
    expect(ok.success && ok.data.instagram?.collaborators).toEqual(["lumi.ng", "trivo_games"]);
    expect(platformSettingsSchema.safeParse({ instagram: { collaborators: ["a", "b", "c", "d"] } }).success).toBe(false);
    expect(platformSettingsSchema.safeParse({ instagram: { collaborators: ["not a username"] } }).success).toBe(false);
    expect(platformSettingsSchema.safeParse({ somethingElse: true }).success).toBe(false);
  });
  it("drops empty values so the defaults apply", () => {
    expect(cleanSettings({ captions: { threads: "" }, instagram: { format: "POST", firstComment: "  " }, pinterest: { link: "" } })).toBeNull();
    expect(cleanSettings({ captions: { threads: "Hi" }, instagram: { firstComment: " #lagos " } })).toEqual({ captions: { threads: "Hi" }, instagram: { firstComment: "#lagos" } });
  });
});

describe("trial reels", () => {
  it("keeps a trial setting and accepts only Meta's two strategies", async () => {
    const { cleanSettings, platformSettingsSchema, settingsProblem } = await import("@/lib/schedule/platform-settings");
    expect(cleanSettings({ instagram: { trial: "MANUAL" } })?.instagram?.trial).toBe("MANUAL");
    expect(cleanSettings({ instagram: { trial: "MANUAL", format: "STORY" } })?.instagram?.trial).toBeUndefined();
    expect(platformSettingsSchema.safeParse({ instagram: { trial: "SOMETIMES" } }).success).toBe(false);
    expect(settingsProblem({ instagram: { trial: "SS_PERFORMANCE" } }, { platforms: ["instagram"], images: 2, isVideo: false })).toMatch(/one video/);
    expect(settingsProblem({ instagram: { trial: "SS_PERFORMANCE" } }, { platforms: ["instagram"], images: 0, isVideo: true })).toBeNull();
  });
});
