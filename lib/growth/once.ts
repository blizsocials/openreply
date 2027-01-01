import { getRedisConnection } from "@/lib/queue/client";

/**
 * "Once a day" that survives a restart. Keeping it in the worker's memory meant
 * every release ran the daily jobs again and used up YouTube's free searches.
 */

const HOUR = 3600;
const quick = <T>(p: Promise<T>): Promise<T> => Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error("Redis did not answer")), 4000))]);
/** Only for when Redis cannot be reached. */
const local = new Map<string, number>();

/** Runs the job unless it already finished in the last 20 hours. A failed one waits 4 hours, a killed one 30 minutes. */
export async function onceADay(key: string, job: () => Promise<unknown>): Promise<boolean> {
  const name = `once:${key}`;
  const redis = getRedisConnection();
  try {
    if ((await quick(redis.set(name, "running", "EX", HOUR / 2, "NX"))) !== "OK") return false;
  } catch {
    if (Date.now() - (local.get(name) ?? 0) < 20 * HOUR * 1000) return false;
  }
  local.set(name, Date.now());
  try {
    await job();
    await quick(redis.set(name, "done", "EX", 20 * HOUR)).catch(() => null);
  } catch (e) {
    console.warn(`[${key}]`, e instanceof Error ? e.message : e);
    await quick(redis.set(name, "failed", "EX", 4 * HOUR)).catch(() => null);
  }
  return true;
}

/** Keeps an answer for a while, so many clients share one question. Never stores an empty answer. */
export async function remember<T>(key: string, seconds: number, ask: () => Promise<T[]>): Promise<T[]> {
  const redis = getRedisConnection(), name = `keep:${key}`;
  const held = await quick(redis.get(name)).catch(() => null);
  if (held) try { return JSON.parse(held) as T[]; } catch { /* ask again */ }
  const fresh = await ask();
  if (fresh.length) await quick(redis.set(name, JSON.stringify(fresh), "EX", seconds)).catch(() => null);
  return fresh;
}
