import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("lead forms", () => {
  it("are checked every hour for every client, not only the Academy", () => {
    const tick = readFileSync("lib/growth/tick-extra.ts", "utf8"), leads = readFileSync("lib/growth/leads.ts", "utf8");
    expect(tick.slice(tick.indexOf("everyHour"))).toContain("await catchUpLeads()");
    expect(leads).toMatch(/syncLeads\(workspaceId, false, 14\)/);
  });
});
