import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The website and the always-on worker run on two different hosts, and some
 * keys live only on the website. Until 2 January 2027 that meant every AI job
 * in the worker failed in silence, Mercy included. Now the worker asks the
 * website to do those few things. Each request is signed with the encryption
 * key both already share, and is good for five minutes.
 */
export type WebJob = "ai" | "watch" | "email" | "academy" | "clean";

const sign = (at: string, body: string) => createHmac("sha256", `web:${process.env.ENCRYPTION_KEY ?? ""}`).update(`${at}.${body}`).digest("hex");
/** True only in the worker, and only where there is a website to ask. */
export const canAskWeb = () => process.env.BLIZ_WORKER === "1" && !!process.env.ENCRYPTION_KEY && /^https:\/\//.test(process.env.NEXTAUTH_URL ?? "");

export async function askWeb<T>(job: WebJob, data: unknown, timeoutMs = 58_000): Promise<T> {
  const body = JSON.stringify({ job, data }), at = String(Date.now());
  const r = await fetch(`${process.env.NEXTAUTH_URL!.replace(/\/$/, "")}/api/internal/worker`, { method: "POST", headers: { "Content-Type": "application/json", "x-bliz-at": at, "x-bliz-sign": sign(at, body) }, body, signal: AbortSignal.timeout(timeoutMs) });
  const p = (await r.json().catch(() => null)) as { success?: boolean; data?: T; error?: string } | null;
  if (!p?.success) throw new Error(p?.error ?? `The website did not answer (${r.status}).`);
  return p.data as T;
}
export function fromWorker(at: string | null, given: string | null, body: string, now = Date.now()): boolean {
  if (!process.env.ENCRYPTION_KEY || !at || !given || !(Math.abs(now - Number(at)) < 300_000)) return false;
  const a = Buffer.from(sign(at, body)), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
