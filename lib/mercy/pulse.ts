import { getRedisConnection } from "@/lib/queue/client";

/** The worker leaves a note after every round, so anybody can see that Mercy is awake and what stopped her. */
const KEY = "mercy:pulse";
export type Pulse = { at: string; checked: number; answered: number; errors: string[]; brain?: { ok: boolean; at: string; error?: string } };
export async function leavePulse(p: Pulse) { await getRedisConnection().set(KEY, JSON.stringify({ ...p, errors: p.errors.slice(0, 5).map((e) => e.slice(0, 200)) }), "EX", 86_400); }
let brain: Pulse["brain"];
/** Asks the AI for one word from the worker itself, at the start and every four hours (every ten minutes while it is failing). */
export async function checkBrain(): Promise<Pulse["brain"]> {
  const age = brain ? Date.now() - Date.parse(brain.at) : Infinity;
  if (age < (brain?.ok ? 4 * 3_600_000 : 600_000)) return brain;
  const { generate } = await import("@/lib/growth/ai");
  brain = await generate("Reply with the single word: ready", { fast: true, temperature: 0, timeoutMs: 15_000, deadlineMs: 30_000 }).then(() => ({ ok: true, at: new Date().toISOString() }), (e: unknown) => ({ ok: false, at: new Date().toISOString(), error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }));
  return brain;
}
export async function readPulse(): Promise<Pulse | null> {
  const v = await Promise.race([getRedisConnection().get(KEY), new Promise<null>((r) => setTimeout(() => r(null), 3000))]).catch(() => null);
  try { return v ? (JSON.parse(v) as Pulse) : null; } catch { return null; }
}
