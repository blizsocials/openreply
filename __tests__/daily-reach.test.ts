import { describe, it, expect, vi, beforeEach } from "vitest";

const upsert = vi.fn();
vi.mock("@/lib/db/client", () => ({
  prisma: { accountDailyReach: { upsert: (a: unknown) => upsert(a), findMany: vi.fn() } },
}));
const series = vi.fn();
vi.mock("@/lib/instagram/provider", () => ({
  getDailyReachSeries: (a: unknown) => series(a),
}));

import { recordDailyReach } from "@/lib/reports/daily-reach";

describe("recordDailyReach", () => {
  beforeEach(() => { upsert.mockReset(); series.mockReset(); });

  it("stores one row per day and reports the count", async () => {
    series.mockResolvedValue([
      { date: "2026-12-01", reach: 120 },
      { date: "2026-12-02", reach: 340 },
    ]);
    const n = await recordDailyReach("acc1", { provider: "META", accessToken: "t" } as never, "ig1");
    expect(n).toBe(2);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[1][0].create.reach).toBe(340);
  });

  it("stores nothing when Instagram gives no data", async () => {
    series.mockResolvedValue(null);
    const n = await recordDailyReach("acc1", { provider: "META", accessToken: "t" } as never, "ig1");
    expect(n).toBe(0);
    expect(upsert).not.toHaveBeenCalled();
  });
});
