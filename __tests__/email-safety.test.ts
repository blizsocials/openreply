import { describe, expect, it } from "vitest";
import { addressProblem, HARD_BOUNCE, warmupCap } from "@/lib/growth/email-safety";

describe("email warm-up", () => {
  it("starts small and grows by day", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    expect(warmupCap(null, now)).toBe(50);
    expect(warmupCap(new Date("2026-12-24T08:00:00Z"), now)).toBe(50);
    expect(warmupCap(new Date("2026-12-21T08:00:00Z"), now)).toBe(250);
    expect(warmupCap(new Date("2026-11-01T08:00:00Z"), now)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("address check", () => {
  it("rejects bad, throwaway and system addresses without a network call", async () => {
    expect(await addressProblem("not-an-email")).toBe("Not a valid email address");
    expect(await addressProblem("someone@mailinator.com")).toBe("Throwaway inbox");
    expect(await addressProblem("no-reply@example.org")).toBe("System address, not a person");
  });
  it("recognises dead-address replies", () => {
    expect(HARD_BOUNCE.test("550 5.1.1 The email account that you tried to reach does not exist")).toBe(true);
    expect(HARD_BOUNCE.test("421 Too many connections")).toBe(false);
  });
});
