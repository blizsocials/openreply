import { describe, expect, it } from "vitest";
import { dateToZonedInput, isValidZone, offsetMinutes, relativeToLagos, zonedInputToDate, zonedTimeLabel, zoneName } from "@/lib/schedule/time-zone";

describe("client time zones", () => {
  it("knows the offsets, including summer time in London", () => {
    expect(offsetMinutes(new Date("2026-12-24T12:00:00Z"), "Africa/Lagos")).toBe(60);
    expect(offsetMinutes(new Date("2026-12-24T12:00:00Z"), "Europe/London")).toBe(0);
    expect(offsetMinutes(new Date("2026-07-01T12:00:00Z"), "Europe/London")).toBe(60);
    expect(offsetMinutes(new Date("2026-12-24T12:00:00Z"), "America/New_York")).toBe(-300);
  });
  it("reads a clock time in the client's zone as the right moment", () => {
    expect(zonedInputToDate("2026-12-24T19:00", "Africa/Lagos").toISOString()).toBe("2026-12-24T18:00:00.000Z");
    expect(zonedInputToDate("2026-12-24T19:00", "Europe/London").toISOString()).toBe("2026-12-24T19:00:00.000Z");
    expect(zonedInputToDate("2026-07-01T09:30", "Europe/London").toISOString()).toBe("2026-07-01T08:30:00.000Z");
    expect(zonedInputToDate("2026-12-24T19:00", "America/New_York").toISOString()).toBe("2026-12-25T00:00:00.000Z");
  });
  it("round-trips through the date-time input", () => {
    for (const tz of ["Africa/Lagos", "Europe/London", "America/Los_Angeles", "Asia/Dubai"]) {
      for (const v of ["2026-03-29T00:30", "2026-03-29T12:00", "2026-10-25T18:45", "2027-01-01T00:00"]) {
        expect(dateToZonedInput(zonedInputToDate(v, tz), tz)).toBe(v);
      }
    }
  });
  it("speaks plainly about the difference with Lagos", () => {
    expect(relativeToLagos("Europe/London", new Date("2026-12-24T12:00:00Z"))).toBe("1 hour behind Lagos");
    expect(relativeToLagos("Europe/London", new Date("2026-07-01T12:00:00Z"))).toBe("same time as Lagos");
    expect(relativeToLagos("Asia/Dubai", new Date("2026-12-24T12:00:00Z"))).toBe("3 hours ahead of Lagos");
    expect(zoneName("Europe/London")).toBe("London");
    expect(zoneName("America/Sao_Paulo")).toBe("Sao Paulo");
    expect(zonedTimeLabel(new Date("2026-12-24T18:00:00Z"), "Africa/Lagos")).toBe("7:00 pm");
    expect(isValidZone("Europe/London")).toBe(true);
    expect(isValidZone("Mars/Base")).toBe(false);
  });
});
