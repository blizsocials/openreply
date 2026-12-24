import { createHmac, timingSafeEqual } from "crypto";

/** Reads a Threads signed_request (uninstall and delete callbacks). Null when the signature is wrong. */
export function readThreadsSignedRequest(signed: string | null): { user_id: string } | null {
  const secret = process.env.THREADS_APP_SECRET;
  if (!signed || !secret) return null;
  const [sig, payload] = signed.split(".");
  if (!sig || !payload) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  const given = Buffer.from(sig.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { user_id?: string | number };
    return data.user_id ? { user_id: String(data.user_id) } : null;
  } catch {
    return null;
  }
}
