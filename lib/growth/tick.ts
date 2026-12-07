import { prisma } from "@/lib/db/client";
import { syncContactsFromDmLogs } from "@/lib/growth/contacts";
import { processEmailQueue } from "@/lib/growth/email";

/**
 * One worker tick (every minute) for the growth suite. Each job keeps its own
 * pace: email every minute, contacts every hour, the rest as noted.
 */
let lastHourly = 0;
export async function runGrowthTick() {
  await processEmailQueue().catch((e) => console.error("[Email]", e instanceof Error ? e.message : e));
  const extra = await import("@/lib/growth/tick-extra").catch(() => null);
  await extra?.everyMinute?.().catch((e: unknown) => console.error("[Growth minute]", e instanceof Error ? e.message : e));
  if (Date.now() - lastHourly < 60 * 60_000) return;
  lastHourly = Date.now();
  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  for (const w of workspaces) await syncContactsFromDmLogs(w.id).catch(() => 0);
  await extra?.everyHour?.().catch((e: unknown) => console.error("[Growth hourly]", e instanceof Error ? e.message : e));
}
