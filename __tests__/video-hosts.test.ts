import { describe, expect, it } from "vitest";
import { isOwnVideoUrl } from "@/lib/schedule/video-hosts";

describe("isOwnVideoUrl", () => {
  it("accepts the tool's uploads and our media project", () => {
    expect(isOwnVideoUrl("https://abc.public.blob.vercel-storage.com/a.mp4")).toBe(true);
    expect(isOwnVideoUrl("https://bliz-studio-reels.pages.dev/day-02-front-row-school.mp4")).toBe(true);
  });
  it("refuses everything else", () => {
    expect(isOwnVideoUrl("https://other.pages.dev/a.mp4")).toBe(false);
    expect(isOwnVideoUrl("https://bliz-studio-reels.pages.dev.evil.com/a.mp4")).toBe(false);
    expect(isOwnVideoUrl("http://bliz-studio-reels.pages.dev/a.mp4")).toBe(false);
    expect(isOwnVideoUrl("not a link")).toBe(false);
  });
});
