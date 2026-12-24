/**
 * Blizsocials Schedule: client time zones. The team works in Lagos time; a
 * client abroad can have their own zone, and the composer then reads and
 * writes post times in the client's clock. Pure functions using the
 * browser's or Node's own time zone data, covered by tests.
 */

export const LAGOS = "Africa/Lagos";

/** Zones offered first in the picker: where Blizsocials' clients are. */
export const COMMON_ZONES: Array<{ id: string; label: string }> = [
  { id: "Africa/Lagos", label: "Lagos, Nigeria" },
  { id: "Europe/London", label: "London, United Kingdom" },
  { id: "Africa/Accra", label: "Accra, Ghana" },
  { id: "Africa/Nairobi", label: "Nairobi, Kenya" },
  { id: "Africa/Johannesburg", label: "Johannesburg, South Africa" },
  { id: "Africa/Cairo", label: "Cairo, Egypt" },
  { id: "Europe/Dublin", label: "Dublin, Ireland" },
  { id: "Europe/Paris", label: "Paris and Central Europe" },
  { id: "America/New_York", label: "New York, US East" },
  { id: "America/Chicago", label: "Chicago, US Central" },
  { id: "America/Los_Angeles", label: "Los Angeles, US West" },
  { id: "America/Toronto", label: "Toronto, Canada" },
  { id: "Asia/Dubai", label: "Dubai, UAE" },
];

export function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function parts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(date)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, mo: o.month, d: o.day, h: o.hour === 24 ? 0 : o.hour, mi: o.minute, s: o.second };
}

/** Minutes the zone is ahead of UTC at that moment (Lagos is +60, London +0 in winter and +60 in summer). */
export function offsetMinutes(date: Date, tz: string): number {
  const p = parts(date, tz);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** "2026-12-24T19:00" read as a clock time in `tz` → the exact moment. */
export function zonedInputToDate(value: string, tz: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return new Date(NaN);
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = guess - offsetMinutes(new Date(guess), tz) * 60000;
  // Around a clock change the first guess can be an hour out; one more pass settles it.
  t = guess - offsetMinutes(new Date(t), tz) * 60000;
  return new Date(t);
}

/** The exact moment → "2026-12-24T19:00" on `tz`'s clock, for a date-time input. */
export function dateToZonedInput(date: Date, tz: string): string {
  const p = parts(date, tz);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

/** "7:00 pm" on `tz`'s clock. */
export function zonedTimeLabel(date: Date, tz: string): string {
  return date.toLocaleTimeString("en-GB", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?([ap])\.?m\.?$/i, (_, x: string) => ` ${x.toLowerCase()}m`);
}

/** "London" from "Europe/London"; a picker label when there is one. */
export function zoneName(tz: string): string {
  const common = COMMON_ZONES.find((z) => z.id === tz);
  if (common) return common.label.split(",")[0];
  return (tz.split("/").pop() ?? tz).replace(/_/g, " ");
}

/** "1 hour behind Lagos", "same time as Lagos", "4 hours ahead of Lagos" at that moment. */
export function relativeToLagos(tz: string, at = new Date()): string {
  const diff = offsetMinutes(at, tz) - offsetMinutes(at, LAGOS);
  if (diff === 0) return "same time as Lagos";
  const h = Math.abs(diff) / 60;
  const amount = Number.isInteger(h) ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.floor(h)} h ${Math.abs(diff) % 60} min`;
  return `${amount} ${diff < 0 ? "behind" : "ahead of"} Lagos`;
}
