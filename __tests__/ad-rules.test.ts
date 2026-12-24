import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/meta/ads-tools", () => ({ alertOnce: vi.fn(), all: vi.fn(), results: vi.fn(), setStatus: vi.fn(), tokenFor: vi.fn() }));
import { breaksRule } from "@/lib/meta/ad-rules";

const cpr = { kind: "cost_per_result" as const, threshold: 5000, window_days: 3, min_spend: 0 };
const burn = { kind: "spend_no_results" as const, threshold: 10000, window_days: 1, min_spend: 0 };

describe("ads rules", () => {
  it("flags cost per result above the limit and leaves good ad sets alone", () => {
    expect(breaksRule(cpr, { spend: 30000, results: 4 })).toMatch(/Cost per result is 7500/);
    expect(breaksRule(cpr, { spend: 20000, results: 4 })).toBeNull();
  });

  it("flags an ad set that spent more than one result is worth without any result", () => {
    expect(breaksRule(cpr, { spend: 6000, results: 0 })).toMatch(/without a single result/);
    expect(breaksRule(cpr, { spend: 4000, results: 0 })).toBeNull();
  });

  it("flags spend with no results only at the limit", () => {
    expect(breaksRule(burn, { spend: 10000, results: 0 })).toMatch(/today with no results/);
    expect(breaksRule(burn, { spend: 12000, results: 1 })).toBeNull();
    expect(breaksRule(burn, { spend: 9000, results: 0 })).toBeNull();
  });

  it("waits until the minimum spend", () => {
    expect(breaksRule({ ...cpr, min_spend: 50000 }, { spend: 30000, results: 2 })).toBeNull();
  });
});
