import { searchesFor } from "@/lib/studio/searches";
import { describe, expect, it } from "vitest";
import { goodExample, heat, readyFor, tidySaid, todaysThree, videoId } from "@/lib/studio/bank";
import { KINDS, LINES } from "@/lib/studio/ready-lines";
import { scriptsFor } from "@/lib/studio/ready-scripts";

describe("the ready bank", () => {
  it("has two lines of every kind for every brand, short enough to say in a breath", () => {
    for (const who of Object.keys(LINES)) for (const k of KINDS) {
      const l = readyFor(who).filter((r) => r.type === k.id);
      expect([who, k.id, l.length]).toEqual([who, k.id, 2]);
      for (const r of l) { expect(["reach", "trust", "buy"]).toContain(r.stage); expect(r.show.length).toBeGreaterThan(5); expect(r.line.split(/\s+/).length).toBeLessThanOrEqual(18); }
    }
  });
  it("has whole scripts with a peak that is not the first line", () => {
    for (const who of Object.keys(LINES)) { const s = scriptsFor(who); expect(s).toHaveLength(2); for (const { script } of s) { expect(script.peakBeat).toBeGreaterThan(0); expect(script.beats.every((b) => b.spoken && !b.spoken.includes("*") && b.visual)).toBe(true); } }
  });
});
describe("what goes in the bank", () => {
  it("keeps openings people said and leaves adverts, films and far away exams", () => {
    expect(goodExample("If I ask you where is your best spot to eat amala in Lagos, what would your reply be?")).toBe(true);
    for (const s of ["Premium Handheld Gaming with the ASUS – Tech Tips from Best Buy", "Finish Half Yearly Paper in 3 Hours #shorts", "THE FOUR (OFFICIAL TRAILER) | FUNKE AKINDELE", "Matka Dosa In Just 400/- | Indian Street Food"]) expect(goodExample(s)).toBe(false);
  });
  it("cleans hashtags and channel names off", () => expect(tidySaid("How a 50-Cent Juice Sold for $6 |#shorts #viral")).toBe("How a 50-Cent Juice Sold for $6"));
  it("reads the video and how fast it is moving", () => { expect(videoId("https://www.youtube.com/shorts/bVEVcdbK7Fc")).toBe("bVEVcdbK7Fc"); const now = Date.now(); expect(heat(100_000, new Date(now - 10 * 86_400_000), now)).toBe(10_000); expect(heat(1e9, new Date(now - 90 * 86_400_000), now)).toBe(0); });
});
describe("searches", () => { it("turn through a brand's own subjects, three a day", () => { const a = searchesFor("ezeelogistics", 1)!, b = searchesFor("ezeelogistics", 2)!; expect(new Set([...a, ...b]).size).toBe(6); expect(searchesFor("someone_new")).toBeNull(); expect(tidySaid("Magic ABC! 😃 #kids")).toBe("Magic ABC!"); }); });
describe("today's three", () => {
  it("leads with what wins for them, changes tomorrow and never repeats a kind", () => {
    const wins = [{ type: "question", posts: 4, times: 4.6, verdict: "winning" }, { type: "callout", posts: 5, times: 0.6, verdict: "weak" }], r = readyFor("ezeelogistics");
    const a = todaysThree(r, wins, "2027-01-02"), b = todaysThree(r, wins, "2027-01-03");
    expect(a.some((x) => x.type === "question")).toBe(true); expect(a.some((x) => x.type === "callout")).toBe(false); expect(new Set(a.map((x) => x.type)).size).toBe(3);
    expect(a.map((x) => x.id)).not.toEqual(b.map((x) => x.id));
  });
});
