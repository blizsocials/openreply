import { describe, expect, it } from "vitest";
import { durationLabel, fitFor, mediaKindOf, ratioLabel, shapeOf, type MediaFacts } from "@/lib/schedule/media-fit";

const video = (width: number, height: number, seconds: number, captionLength = 50): MediaFacts => ({ kind: "VIDEO", images: 0, video: { width, height, seconds, bytes: 1 }, captionLength });
const images = (n: number, captionLength = 50): MediaFacts => ({ kind: mediaKindOf(n, false), images: n, video: null, captionLength });
const text = (captionLength: number): MediaFacts => ({ kind: "TEXT", images: 0, video: null, captionLength });

describe("media facts", () => {
  it("works out the format from the media", () => {
    expect(mediaKindOf(0, false)).toBe("TEXT");
    expect(mediaKindOf(1, false)).toBe("IMAGE");
    expect(mediaKindOf(4, false)).toBe("CAROUSEL");
    expect(mediaKindOf(0, true)).toBe("VIDEO");
  });
  it("names shapes, ratios and lengths", () => {
    expect(shapeOf(1280, 720)).toBe("horizontal");
    expect(shapeOf(1080, 1920)).toBe("vertical");
    expect(shapeOf(1080, 1080)).toBe("square");
    expect(ratioLabel(1280, 720)).toBe("16:9");
    expect(ratioLabel(1080, 1350)).toBe("4:5");
    expect(durationLabel(80)).toBe("1 min 20 s");
    expect(durationLabel(42)).toBe("42 s");
  });
});

describe("fit per platform", () => {
  it("YouTube: vertical and short is a Short, otherwise a regular video", () => {
    expect(fitFor("youtube", video(1080, 1920, 60)).label).toBe("Short");
    expect(fitFor("youtube", video(1080, 1920, 240)).label).toBe("Regular video");
    expect(fitFor("youtube", video(1280, 720, 80)).label).toBe("Regular video");
    expect(fitFor("youtube", images(1)).state).toBe("block");
  });
  it("Instagram and TikTok warn about bars on horizontal video", () => {
    expect(fitFor("instagram", video(1280, 720, 80)).state).toBe("warn");
    expect(fitFor("instagram", video(1080, 1920, 30)).state).toBe("ok");
    expect(fitFor("tiktok", video(1280, 720, 80)).state).toBe("warn");
    expect(fitFor("instagram", text(20)).state).toBe("block");
  });
  it("LinkedIn takes text or images, not video", () => {
    expect(fitFor("linkedin", text(40)).state).toBe("ok");
    expect(fitFor("linkedin", text(0)).state).toBe("block");
    // LinkedIn takes native video (3 seconds to 30 minutes); Telegram still takes text or images.
    expect(fitFor("linkedin", video(1280, 720, 30)).state).toBe("ok");
    expect(fitFor("linkedin", video(1280, 720, 2)).state).toBe("block");
    expect(fitFor("telegram", video(1280, 720, 30)).state).toBe("block");
  });
  it("Threads takes anything but warns over 500 characters", () => {
    expect(fitFor("threads", text(120)).state).toBe("ok");
    expect(fitFor("threads", text(800)).state).toBe("warn");
    expect(fitFor("threads", video(1080, 1920, 30)).state).toBe("ok");
  });
});
