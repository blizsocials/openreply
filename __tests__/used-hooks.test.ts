import { describe, expect, it } from "vitest";
import { badge, join, sameHook } from "@/lib/studio/used";

const now = Date.parse("2027-01-20T10:00:00Z"), at = (d: string) => new Date(`2027-01-${d}T10:00:00Z`);
const post = (media_id: string, opening: string, reach: number | null, day: string) => ({ media_id, permalink: `https://i/${media_id}`, opening, reach, avg_watch_ms: 6400, published_at: at(day) });
const f = (line: string, media: string | null = null, scheduled = false) => ({ line, media, scheduled, on: "2027-01-10" });

describe("what a chosen hook brought", () => {
  it("knows the same hook after small edits, and not a different one", () => {
    expect(sameHook("Your landlord gave you two weeks. Now what?", "Your landlord gave you 2 weeks. So now what do you do?")).toBe(true);
    expect(sameHook("Your landlord gave you two weeks. Now what?", "Your fridge will not fit in that van")).toBe(false);
    expect(sameHook("Moving house?", "Moving house is hard")).toBe(false);
  });
  it("follows the Schedule post first, and says how far past usual it went", () => {
    const [u] = join([f("Anything at all here", "m1", true)], [post("m1", "Words changed completely by the team", 90, "12")], 30, now);
    expect(u).toMatchObject({ state: "done", times: 3, reach: 90, watch: 6.4, url: "https://i/m1" });
  });
  it("does not judge a post before two days, or one with no reach yet", () => {
    expect(join([f("A brand new line for today", "m2", true)], [post("m2", "x", 5, "19")], 30, now)[0]).toMatchObject({ state: "counting", times: null, reach: null });
    expect(join([f("A brand new line for today", "m3", true)], [post("m3", "x", null, "10")], 30, now)[0].state).toBe("counting");
  });
  it("shows planned and scheduled ones, and each line once", () => { const l = join([f("Line one is here"), f("line one is here"), f("Line two is here", null, true)], [], 30, now); expect(l.map((x) => x.state)).toEqual(["planned", "scheduled"]); });
  it("gives the bank a badge only from a finished post", () => { const l = join([f("Your landlord gave you two weeks", "m1", true)], [post("m1", "x", 63, "10")], 30, now); expect(badge("Your landlord gave you two weeks", l)).toBe(2.1); expect(badge("Something else altogether", l)).toBeNull(); });
});
