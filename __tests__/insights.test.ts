import { describe, expect, it } from "vitest";
import { formatName, whatsWorking, type Measured } from "@/lib/schedule/insights";

const post = (reach: number, tags: string[] = [], extra: Partial<Measured> = {}): Measured => ({ reach, engaged: Math.round(reach / 10), tags, mediaKind: "IMAGE", mediaAssetIds: ["a"], ...extra });

describe("what's working", () => {
  it("needs enough posts before it says anything", () => {
    expect(whatsWorking([post(100), post(200), post(300)]).best).toEqual([]);
  });
  it("finds the tags and formats that beat the client's average", () => {
    const r = whatsWorking([
      post(1000, ["Offer"]), post(1200, ["Offer"]),
      post(300, ["Motivation"]), post(200, ["Motivation"]),
      post(900, [], { mediaKind: "REEL", mediaAssetIds: [] }), post(1100, [], { mediaKind: "REEL", mediaAssetIds: [] }),
      post(400), post(500),
    ]);
    expect(r.average).toBe(700);
    expect(r.best[0]).toMatchObject({ label: "Offer", kind: "tag", posts: 2, vsAverage: 1.6 });
    expect(r.best.map((b) => b.label)).toContain("Reels and videos");
    expect(r.weakest).toMatchObject({ label: "Motivation", vsAverage: 0.4 });
    expect(r.best[0].engagementRate).toBe(10);
  });
  it("ignores a group with a single post and one that covers every post", () => {
    const r = whatsWorking([post(5000, ["Lucky"]), post(100, ["All"]), post(120, ["All"]), post(110, ["All"]), post(90, ["All"])]);
    expect(r.best.find((b) => b.label === "Lucky")).toBeUndefined();
    expect(r.best.find((b) => b.label === "All")).toBeUndefined();
  });
  it("names formats plainly", () => {
    expect(formatName({ mediaKind: "REEL" })).toBe("Reels and videos");
    expect(formatName({ mediaKind: "IMAGE", mediaAssetIds: ["a", "b"] })).toBe("Carousels");
    expect(formatName({ story: true })).toBe("Stories");
  });
});
