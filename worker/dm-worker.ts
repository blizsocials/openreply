import { createDMWorker } from "@/lib/queue/dm-worker";
import { recordWorkerHeartbeat } from "@/lib/ops/worker-health";
import { reconcileComments } from "@/lib/polling/comment-reconciler";
import { sweepTaps } from "@/lib/polling/tap-sweep";
import { attachPendingNextReels } from "@/lib/automation/attach-next-reel";
import os from "node:os";
import { finishPublishing, prepareUpcomingReels, publishDuePosts } from "@/lib/publishing/publish-due";
import { runUptimeWatch } from "@/lib/monitor/uptime";
import { runPreflight } from "@/lib/publishing/preflight";
import { closeStaleConnections } from "@/lib/db/janitor";
import { runAdsMonitor } from "@/lib/meta/ads-tools";
import { evaluateAdRules } from "@/lib/meta/ad-rules";
import { runGrowthTick } from "@/lib/growth/tick";

// Lets lib/ops/ask-web.ts know it may ask the website for what only the website holds.
process.env.BLIZ_WORKER = "1";

const worker = createDMWorker();
const startedAt = new Date().toISOString();
const HEARTBEAT_INTERVAL_MS = 30_000;
// Polling safety net for comments that webhooks miss. Runs in the worker because
// it must fire every few minutes and Vercel's free crons only run once a day.
const POLL_INTERVAL_MS = Number(
  process.env.COMMENT_POLL_INTERVAL_MS ?? 90_000
);

console.log("[DM Worker] Started");

async function heartbeat() {
  try {
    await recordWorkerHeartbeat({
      pid: process.pid,
      hostname: os.hostname(),
      startedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[DM Worker] Heartbeat failed:", message);
  }
}

void heartbeat();
const heartbeatTimer = setInterval(() => void heartbeat(), HEARTBEAT_INTERVAL_MS);

async function poll() {
  try {
    const attached = await attachPendingNextReels();
    if (attached.bound > 0 || attached.failedAccounts > 0) {
      console.log("[DM Worker] Next-reel attachment:", attached);
    }
    await reconcileComments({ backoff: process.env.COMMENT_POLL_BACKOFF !== "off" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[DM Worker] Comment reconciliation failed:", message);
  }
}

// Blizsocials: publish scheduled posts every minute.
let publishing = false;
async function publishTick() {
  if (publishing) return;
  publishing = true;
  try {
    const result = await publishDuePosts();
    if (result.published || result.failed || result.recovered) console.log("[Scheduler]", result);
  } catch (error) {
    console.error("[Scheduler] failed:", error instanceof Error ? error.message : error);
  } finally {
    publishing = false;
  }
}
const publishTimer = setInterval(() => void publishTick(), 60_000);

// Blizsocials: send Reels due in the next 10 minutes to Instagram for
// processing, on its own timer so a busy publish run never delays it.
let preparing = false;
async function prepareTick() {
  if (preparing) return;
  preparing = true;
  try {
    const n = await prepareUpcomingReels();
    if (n) console.log("[Scheduler] Reels prepared ahead:", n);
  } catch (error) {
    console.error("[Scheduler] prepare failed:", error instanceof Error ? error.message : error);
  } finally {
    preparing = false;
  }
}
const prepareTimer = setInterval(() => void prepareTick(), 60_000);

// Blizsocials uptime watch: every 5 minutes, check the website, Academy and
// Automations and ring the team's phones if one stays down.
let watching = false;
async function uptimeTick() {
  if (watching) return;
  watching = true;
  try {
    const r = await runUptimeWatch();
    if (r.down.length) console.warn("[Uptime]", r.down.join("; "));
  } catch (error) {
    console.error("[Uptime] failed:", error instanceof Error ? error.message : error);
  } finally {
    watching = false;
  }
}
const uptimeTimer = setInterval(() => void uptimeTick(), 5 * 60_000);

// Blizsocials pre-flight: every 15 minutes, check posts due in the next 24 hours.
let preflighting = false;
async function preflightTick() {
  if (preflighting) return;
  preflighting = true;
  try {
    const r = await runPreflight();
    if (r.flagged) console.log("[Preflight]", r);
  } catch (error) {
    console.error("[Preflight] failed:", error instanceof Error ? error.message : error);
  } finally {
    preflighting = false;
  }
}
const preflightTimer = setInterval(() => void preflightTick(), 15 * 60_000);

// Free database connection slots held by sleeping serverless instances.
async function janitorTick() {
  const closed = await closeStaleConnections().catch((e) => { console.warn("[DB janitor]", e instanceof Error ? e.message : e); return 0; });
  if (closed) console.log("[DB janitor] closed idle connections:", closed);
}
const janitorTimer = setInterval(() => void janitorTick(), 2 * 60_000);
setTimeout(() => void janitorTick(), 5_000);
setTimeout(() => void preflightTick(), 45_000);
setTimeout(() => void publishTick(), 15_000);

// Kick off one sweep shortly after boot, then on a fixed interval.
setTimeout(() => void poll(), 10_000);
// Blizsocials Ads monitor: cost and spend spikes every hour, rejected ads at
// 8 AM, 12 PM, 4 PM and 8 PM Lagos.
let monitoring = false;
async function adsTick() {
  if (monitoring) return;
  monitoring = true;
  try {
    const r = await runAdsMonitor();
    if (r.raised) console.log("[Ads monitor]", r);
    // Ads rules: suggest pauses for a person to approve (never pauses by itself).
    const proposed = await evaluateAdRules().catch((e) => { console.error("[Ad rules] failed:", e instanceof Error ? e.message : e); return 0; });
    if (proposed) console.log("[Ad rules] pauses suggested:", proposed);
  } catch (error) {
    console.error("[Ads monitor] failed:", error instanceof Error ? error.message : error);
  } finally {
    monitoring = false;
  }
}
setTimeout(() => void adsTick(), 120_000);
const adsTimer = setInterval(() => void adsTick(), 60 * 60_000);

// Blizsocials growth suite: email batches every minute; contacts sync,
// competitor checks, WhatsApp broadcasts and weekly portal emails on their own schedules inside.
let growing = false;
async function growthTick() {
  if (growing) return;
  growing = true;
  try {
    await runGrowthTick();
  } catch (error) {
    console.error("[Growth] tick failed:", error instanceof Error ? error.message : error);
  } finally {
    growing = false;
  }
}
const growthTimer = setInterval(() => void growthTick(), 60_000);
// Telegram automations answer within seconds: asked every 4 seconds, but only
// while at least one Telegram automation is on.
const telegramTimer = setInterval(() => void import("@/lib/flows/telegram").then((m) => m.telegramFast()).catch((e) => console.error("[Telegram automations]", e instanceof Error ? e.message : e)), 4_000);
const pollTimer = setInterval(() => void poll(), POLL_INTERVAL_MS);

// "I'm following, send it" taps and keyword DMs, read from the chats until Meta
// sends them to us. Somebody is waiting with the chat open, so this is quick.
const tapTimer = setInterval(() => void sweepTaps().then((r) => { if (r.taps || r.keywords) console.log("[Taps]", r); }).catch((e) => console.error("[Taps] failed:", e instanceof Error ? e.message : e)), 20_000);

// Mercy, the AI sales agent for Instagram DMs: checks enabled accounts every 30 seconds.
let mercyBusy = false;
async function mercyTick() {
  if (mercyBusy) return;
  mercyBusy = true;
  try {
    const { runMercy } = await import("@/lib/mercy/run");
    const round = await runMercy();
    const pulse = await import("@/lib/mercy/pulse");
    await pulse.leavePulse({ brain: await pulse.checkBrain(), at: new Date().toISOString(), checked: round.reduce((n, s) => n + s.checked, 0), answered: round.reduce((n, s) => n + s.answered, 0), errors: round.flatMap((s) => s.errors) }).catch(() => null);
    for (const s of round) if (s.answered || s.drafted || s.followUps || s.handoffs || s.errors.length) console.log("[Mercy]", JSON.stringify(s));
  } catch (error) {
    console.error("[Mercy] tick failed:", error instanceof Error ? error.message : error);
  } finally {
    mercyBusy = false;
  }
}
const mercyTimer = setInterval(() => void mercyTick(), 30_000);
setTimeout(() => void mercyTick(), 30_000);

async function shutdown(signal: string) {
  console.log(`[DM Worker] ${signal} received, closing worker`);
  clearInterval(heartbeatTimer);
  clearInterval(pollTimer);
  clearInterval(tapTimer);
  clearInterval(adsTimer);
  clearInterval(growthTimer);
  clearInterval(telegramTimer);
  clearInterval(publishTimer);
  clearInterval(prepareTimer);
  clearInterval(uptimeTimer);
  clearInterval(preflightTimer);
  clearInterval(janitorTimer);
  clearInterval(mercyTimer);
  const [held] = await Promise.all([finishPublishing().catch((e) => { console.error("[Scheduler] could not hold interrupted posts", e instanceof Error ? e.message : e); return 0; }), worker.close().catch(() => {})]);
  if (held) console.log("[Scheduler] held unfinished posts for review:", held);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
