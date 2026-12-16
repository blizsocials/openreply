import { prisma } from "@/lib/db/client";

/**
 * Write one small row so the free database counts as active. Supabase pauses
 * free projects that see too little database activity over a week, and only
 * real writes count. Never throws: a failed beat must not stop a cron job.
 */
export async function recordHeartbeat(source: string): Promise<boolean> {
  try {
    await prisma.systemHeartbeat.upsert({
      where: { id: source },
      create: { id: source, beats: 1 },
      update: { beatAt: new Date(), beats: { increment: 1 } },
    });
    return true;
  } catch (err) {
    console.warn("[heartbeat] failed:", err instanceof Error ? err.message : err);
    return false;
  }
}
