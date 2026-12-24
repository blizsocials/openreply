import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
import { cleanGoals, currentMonth, monthElapsed, progress } from "@/lib/growth/goals";

describe("monthly goals", () => {
  it("keeps whole positive numbers for known metrics only", () => {
    expect(cleanGoals({ reach: "5000", followers: 0, leads: -3, sends: 12.6, bogus: 9 })).toEqual({ reach: 5000, sends: 13 });
    expect(cleanGoals(null)).toEqual({});
  });

  it("measures the month in Lagos time", () => {
    expect(currentMonth(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01");
    expect(monthElapsed("2027-01", new Date("2026-12-31T23:00:00Z"))).toBe(0);
    expect(monthElapsed("2026-12", new Date("2027-02-01T00:00:00Z"))).toBe(1);
    const mid = monthElapsed("2027-01", new Date("2027-01-16T23:00:00Z"));
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(0.54);
  });

  it("is on pace when the share done keeps up with the share of the month gone", () => {
    const p = progress({ reach: 10000, leads: 40 }, { reach: 5200, leads: 10 }, 0.5);
    expect(p.find((x) => x.metric === "reach")).toMatchObject({ pct: 52, onPace: true });
    expect(p.find((x) => x.metric === "leads")).toMatchObject({ pct: 25, onPace: false });
  });

  it("says when there is no data yet", () => {
    expect(progress({ sends: 100 }, { sends: null }, 0.3)[0]).toMatchObject({ actual: null, pct: null, onPace: null });
  });
});
