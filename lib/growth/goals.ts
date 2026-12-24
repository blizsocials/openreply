import { prisma } from "@/lib/db/client";

/**
 * A monthly goal per client (Results and the client portal). Goals live in the
 * client's ClientSetting under settings.goals["YYYY-MM"]; progress is counted
 * from data the tool already stores, so it matches the portal and reports.
 * Paid results are never counted: reach is the account's organic reach.
 */

export const GOAL_METRICS = [
  { id: "reach", label: "Organic accounts reached", short: "Reach" },
  { id: "followers", label: "New followers", short: "Followers" },
  { id: "leads", label: "New leads and contacts", short: "Leads" },
  { id: "sends", label: "Times posts were sent to friends", short: "Sends" },
] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number]["id"];
export type Goals = Partial<Record<GoalMetric, number>>;
export type GoalProgress = { metric: GoalMetric; label: string; target: number; actual: number | null; pct: number | null; onPace: boolean | null };

const LAGOS_MS = 3600_000;

/** First instant of a month in Lagos, as a UTC Date. */
function monthStart(month: string): Date {
  return new Date(Date.parse(`${month}-01T00:00:00Z`) - LAGOS_MS);
}
function nextMonth(month: string): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 7);
}
export function currentMonth(now = new Date()): string {
  return new Date(now.getTime() + LAGOS_MS).toISOString().slice(0, 7);
}

/** How far through the month we are, 0 to 1 (1 for past months). */
export function monthElapsed(month: string, now = new Date()): number {
  const start = monthStart(month).getTime(), end = monthStart(nextMonth(month)).getTime();
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
}

/** Clean goals from a form: whole positive numbers for known metrics only. */
export function cleanGoals(input: unknown): Goals {
  const out: Goals = {};
  if (!input || typeof input !== "object") return out;
  for (const m of GOAL_METRICS) {
    const v = Math.round(Number((input as Record<string, unknown>)[m.id]));
    if (Number.isFinite(v) && v > 0 && v <= 100_000_000) out[m.id] = v;
  }
  return out;
}

/** Progress against goals; on pace means at least the share of the month that has passed. */
export function progress(goals: Goals, actual: Partial<Record<GoalMetric, number | null>>, elapsed: number): GoalProgress[] {
  return GOAL_METRICS.filter((m) => goals[m.id]).map((m) => {
    const target = goals[m.id]!;
    const a = actual[m.id] ?? null;
    const pct = a == null ? null : Math.round((a / target) * 100);
    return { metric: m.id, label: m.label, target, actual: a, pct, onPace: a == null ? null : a / target >= elapsed * 0.95 };
  });
}

type SettingsRow = { clientKey: string; settings: unknown };
const goalsOf = (row: SettingsRow | undefined, month: string): Goals => cleanGoals(((row?.settings as { goals?: Record<string, unknown> } | null)?.goals ?? {})[month]);

export async function readGoals(workspaceId: string, accountId: string, month: string): Promise<Goals> {
  const row = await prisma.clientSetting.findUnique({ where: { workspaceId_clientKey: { workspaceId, clientKey: accountId } }, select: { clientKey: true, settings: true } });
  return goalsOf(row ?? undefined, month);
}

export async function saveGoals(workspaceId: string, accountId: string, month: string, goals: Goals) {
  const current = await prisma.clientSetting.findUnique({ where: { workspaceId_clientKey: { workspaceId, clientKey: accountId } }, select: { settings: true } });
  const settings = (current?.settings as Record<string, unknown> | null) ?? {};
  const all = { ...((settings.goals as Record<string, unknown> | undefined) ?? {}) };
  if (Object.keys(goals).length) all[month] = goals; else delete all[month];
  // Keep a year of goals at most.
  const keep = Object.keys(all).sort().slice(-12);
  const next = { ...settings, goals: Object.fromEntries(keep.map((k) => [k, all[k]])) };
  await prisma.clientSetting.upsert({
    where: { workspaceId_clientKey: { workspaceId, clientKey: accountId } },
    create: { workspaceId, clientKey: accountId, settings: next as never },
    update: { settings: next as never },
  });
}

/** This month's numbers for one client, from stored data only. */
export async function actuals(workspaceId: string, accountId: string, month: string): Promise<Record<GoalMetric, number | null>> {
  const from = monthStart(month), to = monthStart(nextMonth(month));
  const [reach, before, last, leads, sends] = await Promise.all([
    prisma.accountDailyReach.aggregate({ where: { instagramAccountId: accountId, date: { gte: from, lt: to } }, _sum: { reach: true }, _count: true }),
    prisma.followerSnapshot.findFirst({ where: { instagramAccountId: accountId, date: { lt: from } }, orderBy: { date: "desc" } }),
    prisma.followerSnapshot.findFirst({ where: { instagramAccountId: accountId, date: { gte: from, lt: to } }, orderBy: { date: "desc" } }),
    prisma.contact.count({ where: { workspaceId, instagramAccountId: accountId, createdAt: { gte: from, lt: to } } }),
    prisma.$queryRaw<{ n: number | null; posts: number }[]>`SELECT SUM(COALESCE(shares,0))::float8 AS n, COUNT(*)::int AS posts FROM growth.post_results
      WHERE instagram_account_id=${accountId} AND published_at >= ${from} AND published_at < ${to}`.catch(() => [{ n: null, posts: 0 }]),
  ]);
  return {
    reach: reach._count ? Number(reach._sum.reach ?? 0) : null,
    followers: before && last ? last.followersCount - before.followersCount : null,
    leads,
    sends: sends[0]?.posts ? Math.round(Number(sends[0].n ?? 0)) : null,
  };
}

/** Goals with progress for one client this month (null when no goals are set). */
export async function goalReport(workspaceId: string, accountId: string, month = currentMonth()): Promise<GoalProgress[] | null> {
  const goals = await readGoals(workspaceId, accountId, month);
  if (!Object.keys(goals).length) return null;
  return progress(goals, await actuals(workspaceId, accountId, month), monthElapsed(month));
}

