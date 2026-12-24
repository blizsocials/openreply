import { createHmac, timingSafeEqual } from "crypto";
import { getBaseUrl, getEncryptionKeyHex } from "@/lib/env";

/**
 * Platform app secrets (Google, LinkedIn, Pinterest, TikTok, Threads) live only
 * on the web app. When the worker meets an expired token and does not hold the
 * secret it needs, it asks the web app to refresh the token, signing the request
 * with the token encryption key both sides already share.
 */

export function hasEnv(...names: string[]) {
  return names.every((n) => !!process.env[n]);
}

function sign(connectionId: string, ts: string) {
  return createHmac("sha256", getEncryptionKeyHex()).update(`refresh:${connectionId}:${ts}`).digest("hex");
}

export async function refreshOnWeb(connectionId: string): Promise<void> {
  const ts = String(Date.now());
  const res = await fetch(`${getBaseUrl()}/api/internal/refresh-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ connectionId, ts, sig: sign(connectionId, ts) }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `The token could not be refreshed (${res.status})`);
  }
}

export function verifyRefreshRequest(connectionId: string, ts: string, sig: string): boolean {
  const age = Date.now() - Number(ts);
  if (!Number.isFinite(age) || age < -60_000 || age > 5 * 60_000) return false;
  const expected = Buffer.from(sign(connectionId, ts));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
