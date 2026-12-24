import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
import { monthEnded } from "@/lib/reports/approvals";

describe("monthly report approval", () => {
  it("allows approving only months that have ended in Lagos", () => {
    const now = new Date("2027-01-01T00:30:00Z"); // 1:30am on 1 Jan in Lagos
    expect(monthEnded("2026-12", now)).toBe(true);
    expect(monthEnded("2027-01", now)).toBe(false);
    expect(monthEnded("2026-12", new Date("2026-12-31T22:00:00Z"))).toBe(false);
    expect(monthEnded("bad", now)).toBe(false);
  });
});
