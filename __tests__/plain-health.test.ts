import { describe, expect, it } from "vitest";
import { checksFrom, plainError, troublesFrom } from "@/lib/ops/plain-health";

const now = Date.parse("2027-01-02T02:00:00Z"), ok = { checks: { database: { status: "ok", connections: { used: 4, max: 20, reserved: 3 } }, redis: { status: "ok" }, queue: { status: "ok", counts: { waiting: 0 } }, worker: { healthy: true }, schedule: { status: "ok", overdue: 0 }, data: { dailyReachHours: 50, postResultsHours: 10 } } };
const awake = { brain: { ok: true }, at: "2027-01-02T01:59:30Z" };
describe("is everything working", () => {
  it("is all good on a normal night", () => { const c = checksFrom(ok, awake, [], true, now); expect(c.every((x) => x.good)).toBe(true); expect(c.map((x) => x.id)).toContain("mercy"); });
  it("names who is signed out and where to go", () => { const c = checksFrom(ok, awake, ["Trivo"], true, now).find((x) => x.id === "clients")!; expect(c).toMatchObject({ good: false, go: { href: "/clients" } }); expect(c.tell).toContain("Trivo needs to sign in again"); });
  it("says when Mercy is quiet, cannot think, or is switched off", () => {
    expect(checksFrom(ok, { ...awake, at: "2027-01-02T01:00:00Z" }, [], true, now).find((x) => x.id === "mercy")!.good).toBe(false);
    expect(checksFrom(ok, { brain: { ok: false }, at: awake.at }, [], true, now).find((x) => x.id === "mercy")!.tell).toContain("cannot think");
    expect(checksFrom(ok, null, [], false, now).some((x) => x.id === "mercy")).toBe(false);
  });
  it("counts late posts and a full database", () => { const c = checksFrom({ checks: { ...ok.checks, schedule: { status: "error", overdue: 2 }, database: { status: "ok", connections: { used: 16, max: 20, reserved: 3 } } } }, awake, [], true, now); expect(c.filter((x) => !x.good).map((x) => x.id)).toEqual(["posts", "room"]); expect(c[0].tell).toBe("2 posts should have gone out already."); });
});
describe("what went wrong", () => {
  const e = (message: string, createdAt: string, level = "WARNING") => ({ source: "SYSTEM", level, message, createdAt, payload: { kind: "ads_alert" } });
  it("says the same trouble once, newest first, with a count", () => { const t = troublesFrom({ operationalEvents: [e("SchoolHUB: spent 154 in the last hour with no results", "2027-01-01T22:00:00Z"), e("SchoolHUB: spent 187 in the last hour with no results", "2027-01-01T21:00:00Z"), e("All fine", "2027-01-01T23:00:00Z", "INFO")] }); expect(t).toHaveLength(1); expect(t[0]).toMatchObject({ times: 2, kind: "ads", go: { href: "/ads" } }); expect(t[0].text).toContain("154"); });
  it("puts Instagram's errors in plain words", () => { expect(plainError("Error validating access token: Session has expired")).toBe("The client has to sign in again."); expect(plainError("Hourly Instagram DM rate limit reached")).toContain("slow down"); expect(plainError(null)).toBe("Instagram did not say why."); });
});
