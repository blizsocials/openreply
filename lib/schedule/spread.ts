import type { BestSlot } from "@/lib/schedule/best-times";

/** Used until a client has enough posts to show their own best times (Lagos time). */
export const USUAL: BestSlot[] = [{ weekday: 2, hour: 12, score: 0, posts: 0 }, { weekday: 4, hour: 18, score: 0, posts: 0 }, { weekday: 6, hour: 10, score: 0, posts: 0 }, { weekday: 0, hour: 17, score: 0, posts: 0 }];
const HOUR = 3_600_000, DAY = 24 * HOUR;

/**
 * Finds a free time for each post: on the client's best hours, no more than
 * `perWeek` in any seven days from the start, and never within 3 hours of
 * something already planned. Times are worked out in Lagos time.
 */
export function spread(count: number, perWeek: number, best: BestSlot[], busy: number[], from: Date, maxWeeks = 26): Date[] {
  const slots = best.length ? [...best, ...USUAL.filter((u) => !best.some((b) => b.weekday === u.weekday))] : USUAL;
  const taken = [...busy], out: Date[] = [];
  const start = from.getTime() + HOUR, lagosMidnight = Math.floor((from.getTime() + HOUR) / DAY) * DAY - HOUR;
  for (let week = 0; week < maxWeeks && out.length < count; week++) {
    const free: number[] = [];
    for (const s of slots) {
      for (let d = 0; d < 7; d++) {
        const day = lagosMidnight + (week * 7 + d) * DAY;
        if (new Date(day + HOUR).getUTCDay() !== s.weekday) continue;
        const t = day + s.hour * HOUR;
        if (t > start && !taken.some((b) => Math.abs(b - t) < 3 * HOUR) && !free.some((f) => Math.abs(f - t) < 20 * HOUR)) free.push(t);
      }
      if (free.length >= perWeek) break;
    }
    for (const t of free.sort((a, b) => a - b)) { if (out.length >= count) break; out.push(new Date(t)); taken.push(t); }
  }
  return out;
}

/** Words that tie a post to a moment or a price, so it should be read before it goes out again. */
export const dated = (caption: string) => /₦|\b(today|tonight|tomorrow|this (week|weekend|month)|last (chance|day)|new year|christmas|valentine|easter|eid|ramadan|sallah|independence|happy new month|black friday|promo|discount|giveaway|packages?|prices?|naira|\d+k|% ?off|sale ends|20(2[0-9])|(mon|tues|wednes|thurs|fri|satur|sun)day|jan(uary)?|feb(ruary)?|march|april|june|july|aug(ust)?|sept(ember)?|oct(ober)?|nov(ember)?|dec(ember)?) ?\b/i.test(caption);
