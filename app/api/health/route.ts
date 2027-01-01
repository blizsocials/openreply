import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getDMQueue, getRedisConnection } from "@/lib/queue/client";
import { getWorkerHealth } from "@/lib/ops/worker-health";

export const runtime = "nodejs";
// Health must reflect live state (worker heartbeat, queue depth), never a
// cached response, or it reports stale worker start times.
export const dynamic = "force-dynamic";

type CheckStatus = "ok" | "error";

interface HealthCheck {
  status: CheckStatus;
  detail?: string;
}

async function checkDatabase(): Promise<HealthCheck & { connections?: { used: number; idle: number; max: number; reserved: number; holders?: unknown }; distance?: { region: string; firstMs: number; pingMs: number } }> {
  try {
    // How far the database is from this server. Every page asks it several questions in a row, so this number decides how fast the app feels.
    const opened = performance.now();
    await prisma.$queryRaw`SELECT 1`;
    const asked = performance.now();
    await prisma.$queryRaw`SELECT 1`;
    const distance = { region: process.env.VERCEL_REGION ?? "local", firstMs: Math.round(asked - opened), pingMs: Math.round(performance.now() - asked) };
    // Blizsocials: show how full the connection limit is, the free plan's tightest limit.
    const [row] = await prisma.$queryRaw<{ used: number; idle: number; max: number; reserved: number }[]>`SELECT
      (SELECT count(*) FROM pg_stat_activity WHERE backend_type='client backend')::int AS used,
      (SELECT count(*) FROM pg_stat_activity WHERE backend_type='client backend' AND state='idle')::int AS idle,
      current_setting('max_connections')::int AS max,
      current_setting('superuser_reserved_connections')::int AS reserved`;
    // Who holds them, by source (connection origin only, no queries or data).
    const holders = await prisma.$queryRaw<{ source: string; n: number; idle_s: number }[]>`SELECT coalesce(nullif(application_name,''), 'unnamed') || ' ' || coalesce(host(client_addr),'local') AS source, count(*)::int AS n,
      max(extract(epoch FROM now() - state_change))::int AS idle_s FROM pg_stat_activity WHERE backend_type='client backend' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`;
    return { status: "ok", connections: row ? { used: row.used, idle: row.idle, max: row.max, reserved: row.reserved, holders } : undefined, distance };
  } catch (error) {
    return {
      status: "error",
      detail: error instanceof Error ? error.message : "Database check failed",
    };
  }
}

async function checkRedis(): Promise<HealthCheck> {
  try {
    const pong = await getRedisConnection().ping();
    return { status: pong === "PONG" ? "ok" : "error", detail: pong };
  } catch (error) {
    return {
      status: "error",
      detail: error instanceof Error ? error.message : "Redis check failed",
    };
  }
}

// A fresh heartbeat does not mean the worker is still doing anything. The
// heartbeat runs on its own interval, so BullMQ's consumer can stop taking jobs
// — a dropped queue connection, a crashed consumer loop — while the process,
// and its heartbeat, stay perfectly alive. Health then keeps answering 200
// while the backlog grows and nobody is served. Seen in production: 385 jobs
// waiting for hours behind an uptime monitor that never once alerted.
//
// A backlog with nothing in flight is the signal, and it is unambiguous: a
// healthy worker with a concurrency of 5 never leaves jobs waiting with zero
// active. The threshold only exists to ride out the moment between a job being
// enqueued and the worker picking it up.
const STUCK_QUEUE_MIN_WAITING = Number(
  process.env.HEALTH_STUCK_QUEUE_WAITING ?? 25
);

async function checkQueue(): Promise<HealthCheck & { counts?: unknown }> {
  try {
    const counts = await getDMQueue().getJobCounts(
      "waiting",
      "active",
      "delayed",
      "failed"
    );
    const waiting = counts.waiting ?? 0;
    const active = counts.active ?? 0;
    if (waiting >= STUCK_QUEUE_MIN_WAITING && active === 0) {
      return {
        status: "error",
        detail: `${waiting} jobs waiting with none active — the worker is not consuming`,
        counts,
      };
    }
    return { status: "ok", counts };
  } catch (error) {
    return {
      status: "error",
      detail: error instanceof Error ? error.message : "Queue check failed",
    };
  }
}

// Blizsocials: scheduled posts are the promise to clients. Any post more than
// ten minutes past its time and still not out means the scheduler has stopped
// keeping that promise, even if every process looks alive.
const OVERDUE_MS = 10 * 60 * 1000;
async function checkSchedule(): Promise<HealthCheck & { overdue?: number }> {
  try {
    const overdue = await prisma.scheduledPost.count({
      where: { status: { in: ["SCHEDULED", "PUBLISHING"] }, scheduledAt: { lt: new Date(Date.now() - OVERDUE_MS) } },
    });
    return overdue
      ? { status: "error", detail: `${overdue} scheduled post(s) more than 10 minutes late`, overdue }
      : { status: "ok", overdue: 0 };
  } catch (error) {
    return { status: "error", detail: error instanceof Error ? error.message : "Schedule check failed" };
  }
}

/**
 * How fresh the daily data is, as ages only (no data leaves here). This is
 * information for Diagnostics and the uptime check, never a reason to report
 * the app as down: a stale table means a nightly job needs a look.
 */
async function checkData() {
  const hours = (d: Date | null | undefined) => (d ? Math.round((Date.now() - new Date(d).getTime()) / 3600_000) : null);
  try {
    const [reach, followers, results, queued, oldestQueued, lastSent] = await Promise.all([
      prisma.accountDailyReach.findFirst({ orderBy: { date: "desc" }, select: { date: true } }),
      prisma.followerSnapshot.findFirst({ orderBy: { date: "desc" }, select: { date: true } }),
      prisma.$queryRaw<{ at: Date | null }[]>`SELECT max(fetched_at) AS at FROM growth.post_results`.catch(() => [{ at: null }]),
      prisma.emailSend.count({ where: { status: "QUEUED" } }),
      prisma.emailCampaign.findFirst({ where: { status: "SENDING" }, orderBy: { sentAt: "asc" }, select: { sentAt: true } }).catch(() => null),
      prisma.emailSend.findFirst({ where: { sentAt: { not: null } }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
    ]);
    const ages = {
      dailyReachHours: hours(reach?.date),
      followersHours: hours(followers?.date),
      postResultsHours: hours(results[0]?.at),
      emailsWaiting: queued,
      emailSendingSinceHours: hours(oldestQueued?.sentAt),
      lastEmailSentHours: hours(lastSent?.sentAt),
    };
    // Daily jobs: more than 2 days old means one has stopped.
    // Daily tables hold a date (midnight) and Instagram's insights run a day behind, so allow 3 days.
    const stale = [ages.dailyReachHours, ages.followersHours].some((h) => h != null && h > 74) || (ages.postResultsHours ?? 0) > 50 || (queued > 0 && (ages.emailSendingSinceHours ?? 0) > 26);
    return { status: stale ? ("stale" as const) : ("ok" as const), ...ages };
  } catch (error) {
    return { status: "unknown" as const, detail: error instanceof Error ? error.message : "Data check failed" };
  }
}

export async function GET() {
  const dataCheck = checkData();
  const [database, redis, queue, worker, schedule] = await Promise.all([
    checkDatabase(),
    checkRedis(),
    checkQueue(),
    getWorkerHealth().catch((error) => ({
      healthy: false,
      heartbeat: null,
      ageMs: null,
      error: error instanceof Error ? error.message : "Worker check failed",
    })),
    checkSchedule(),
  ]);

  const healthy =
    database.status === "ok" &&
    redis.status === "ok" &&
    queue.status === "ok" &&
    schedule.status === "ok" &&
    worker.healthy;

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      checks: {
        database,
        redis,
        queue,
        worker,
        schedule,
        data: await dataCheck,
      },
    },
    { status: healthy ? 200 : 503 }
  );
}
