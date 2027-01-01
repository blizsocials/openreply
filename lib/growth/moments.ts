/**
 * Days worth planning for in Nigeria. Unlike a viral sound, these are known
 * weeks ahead, so a client can be ready. Islamic dates depend on the moon and
 * are marked as expected.
 */

export type Moment = { id: string; date: string; name: string; expected?: boolean };

const two = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
/** The nth given weekday (0 is Sunday) of a month. */
const nth = (y: number, m: number, weekday: number, n: number) => day(y, m, 1 + ((weekday - day(y, m, 1).getUTCDay() + 7) % 7) + (n - 1) * 7);
const plus = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Easter Sunday (Gregorian). */
export function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return day(y, Math.floor(n / 31), (n % 31) + 1);
}

const FIXED: [number, number, string, string][] = [
  [1, 1, "new-year", "New Year's Day"], [1, 15, "armed-forces", "Armed Forces Remembrance Day"], [1, 24, "education", "International Day of Education"],
  [2, 4, "cancer", "World Cancer Day"], [2, 14, "valentine", "Valentine's Day"], [3, 8, "women", "International Women's Day"],
  [4, 7, "health", "World Health Day"], [4, 22, "earth", "Earth Day"], [5, 1, "workers", "Workers' Day"], [5, 27, "children", "Children's Day"],
  [6, 5, "environment", "World Environment Day"], [6, 12, "democracy", "Democracy Day"], [6, 30, "social-media", "Social Media Day"],
  [7, 30, "friendship", "Friendship Day"], [8, 12, "youth", "International Youth Day"], [8, 19, "photography", "World Photography Day"],
  [10, 1, "independence", "Independence Day"], [10, 5, "teachers", "World Teachers' Day"], [10, 10, "mental-health", "World Mental Health Day"],
  [11, 19, "men", "International Men's Day"], [12, 25, "christmas", "Christmas Day"], [12, 31, "crossover", "Crossover night"],
];
/** Checked against published Nigerian holiday lists on 1 January 2027. Add each new year here. */
const MOON: [string, string, string][] = [
  ["2027-02-08", "ramadan", "Ramadan begins"], ["2027-03-10", "fitr", "Eid-el-Fitr"], ["2027-05-17", "kabir", "Eid-el-Kabir"], ["2027-08-15", "maulud", "Eid-el-Maulud"], ["2028-02-27", "fitr", "Eid-el-Fitr"],
];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function inYear(y: number): Moment[] {
  const e = easter(y);
  const list: [Date, string, string][] = [
    ...FIXED.map(([m, d, id, name]) => [day(y, m, d), id, name] as [Date, string, string]),
    ...MONTHS.slice(1).map((name, i) => [day(y, i + 2, 1), "new-month", `New month, ${name}`] as [Date, string, string]),
    [plus(e, -21), "mothers-ng", "Mothering Sunday"], [plus(e, -2), "good-friday", "Good Friday"], [e, "easter", "Easter Sunday"],
    [nth(y, 5, 0, 2), "mothers", "Mother's Day"], [nth(y, 6, 0, 3), "fathers", "Father's Day"], [plus(nth(y, 11, 4, 4), 1), "black-friday", "Black Friday"],
  ];
  return [...list.map(([d, id, name]) => ({ id: `${iso(d)}:${id}`, date: iso(d), name })), ...MOON.filter(([d]) => d.startsWith(`${y}-`)).map(([d, id, name]) => ({ id: `${d}:${id}`, date: d, name, expected: true }))];
}

/** What is coming, soonest first. `from` is any moment of the first day, read in Lagos time. */
export function upcomingMoments(from: Date, days = 60): Moment[] {
  const lagos = new Date(from.getTime() + 3_600_000), start = iso(lagos), end = iso(plus(lagos, days)), y = lagos.getUTCFullYear();
  return [...inYear(y), ...inYear(y + 1)].filter((m) => m.date >= start && m.date <= end).sort((a, b) => a.date.localeCompare(b.date));
}
export const momentById = (id: string, from = new Date()) => upcomingMoments(from, 370).find((m) => m.id === id) ?? null;
