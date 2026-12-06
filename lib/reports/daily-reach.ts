import { prisma } from "@/lib/db/client";
import { getDailyReachSeries, type InstagramContext } from "@/lib/instagram/provider";

function toUtcDay(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`);
}

/**
 * Save the last 30 days of reach for one account. Safe to run every night:
 * each day is written once and corrected if Instagram revises it.
 * Returns how many days were stored, or 0 when Instagram gave nothing.
 */
export async function recordDailyReach(
  instagramAccountId: string,
  context: InstagramContext,
  igUserId: string
): Promise<number> {
  const series = await getDailyReachSeries({ context, igUserId });
  if (!series?.length) return 0;
  let stored = 0;
  for (const point of series) {
    const date = toUtcDay(point.date);
    await prisma.accountDailyReach.upsert({
      where: { instagramAccountId_date: { instagramAccountId, date } },
      create: { instagramAccountId, date, reach: point.reach },
      update: { reach: point.reach },
    });
    stored += 1;
  }
  return stored;
}

/** Stored daily reach between two ISO days (inclusive), oldest first. */
export async function getStoredDailyReach(
  instagramAccountId: string,
  fromIso: string,
  toIso: string
): Promise<Array<{ date: string; reach: number }>> {
  const rows = await prisma.accountDailyReach.findMany({
    where: {
      instagramAccountId,
      date: { gte: toUtcDay(fromIso), lte: toUtcDay(toIso) },
    },
    orderBy: { date: "asc" },
    select: { date: true, reach: true },
  });
  return rows.map((r: { date: Date; reach: number }) => ({ date: r.date.toISOString().slice(0, 10), reach: r.reach }));
}
