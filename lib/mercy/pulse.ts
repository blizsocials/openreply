import { getRedisConnection } from "@/lib/queue/client";

/** The worker leaves a note after every round, so anybody can see that Mercy is awake and what stopped her. */
const KEY = "mercy:pulse";
export type Pulse = { at: string; checked: number; answered: number; errors: string[] };
export async function leavePulse(p: Pulse) { await getRedisConnection().set(KEY, JSON.stringify({ ...p, errors: p.errors.slice(0, 5).map((e) => e.slice(0, 200)) }), "EX", 86_400); }
export async function readPulse(): Promise<Pulse | null> {
  const v = await Promise.race([getRedisConnection().get(KEY), new Promise<null>((r) => setTimeout(() => r(null), 3000))]).catch(() => null);
  try { return v ? (JSON.parse(v) as Pulse) : null; } catch { return null; }
}
