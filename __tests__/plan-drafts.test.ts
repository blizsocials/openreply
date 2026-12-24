import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
const { nextMonthStart, planLabel, planPostToDraft, planRange } = await import("@/lib/growth/plan-drafts");

describe("plans to drafts", () => {
  it("turns a planned idea into a draft at its Lagos time", () => {
    const d = planPostToDraft({ date: "2027-01-05", time: "19:00", pillar: "Offers", format: "Carousel", hook: "Stop scrolling if you sell food", caption: "Three ways to fill your tables this January.", hashtags: ["lagos", "#food"], visual: "Three slides of dishes", goal: "Saves" }, "month")!;
    expect(d.scheduledAt.toISOString()).toBe("2027-01-05T18:00:00.000Z");
    expect(d.caption).toBe("Stop scrolling if you sell food\n\nThree ways to fill your tables this January.\n\n#lagos #food");
    expect(d.mediaKind).toBe("IMAGE");
    expect(d.tags).toEqual(["Offers", "Monthly plan"]);
    expect(d.teamNote).toBe("From the approved monthly plan. Shoot or design: Three slides of dishes. Goal: Saves.");
  });
  it("does not repeat a hook the caption already opens with, and knows Reels and Stories", () => {
    const reel = planPostToDraft({ date: "2027-01-06", time: "9:30", format: "Reel", hook: "You are losing sales", caption: "You are losing sales every time you reply late." }, "week")!;
    expect(reel.caption.startsWith("You are losing sales every time")).toBe(true);
    expect(reel.mediaKind).toBe("REEL");
    expect(reel.scheduledAt.toISOString()).toBe("2027-01-06T08:30:00.000Z");
    expect(planPostToDraft({ date: "2027-01-07", format: "Story", caption: "Poll" }, "week")!.story).toBe(true);
    expect(planPostToDraft({ date: "not a date", caption: "x" }, "week")).toBeNull();
  });
  it("labels and spans weeks and months", () => {
    const jan = new Date("2027-01-01T00:00:00Z");
    expect(planLabel(jan, "month")).toBe("January 2027");
    expect(planRange(jan, "month").end.toISOString().slice(0, 10)).toBe("2027-01-31");
    expect(planLabel(new Date("2026-12-28T00:00:00Z"), "week")).toBe("Week of 28 December");
    expect(planRange(new Date("2026-12-28T00:00:00Z"), "week").end.toISOString().slice(0, 10)).toBe("2027-01-03");
    expect(nextMonthStart(new Date("2026-12-24T12:00:00Z"))).toBe("2027-01-01");
    expect(nextMonthStart(new Date("2026-12-31T23:30:00Z"))).toBe("2027-02-01");
  });
});
