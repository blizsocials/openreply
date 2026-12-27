import { createCipheriv, createHmac, randomBytes } from "crypto";
import { driveAccessToken } from "@/lib/connect/gdrive";
import { getEncryptionKeyHex } from "@/lib/env";
import { readDriveVideoUrl } from "@/lib/schedule/drive-link";

/**
 * Hands a post's video to Instagram and Facebook through our Cloudflare
 * Worker (cloudflare/video-delivery/worker.js), which has no bandwidth charge,
 * instead of through the web app. If Cloudflare does not answer, the tool's
 * own link is used, so a post never fails because of it.
 */

const HOST = process.env.VIDEO_DELIVERY_URL ?? "https://video-delivery.blizsocials.workers.dev";
const LIFE_MS = 40 * 60_000;

/** The Worker's one secret. Made from the tool's own key, so there is nothing else to store. */
export function deliveryKeyHex(): string {
  return createHmac("sha256", getEncryptionKeyHex()).update("video-delivery:v1").digest("hex");
}

export function sealTicket(ticket: { f: string; t: string; x: number }): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(deliveryKeyHex(), "hex"), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(ticket), "utf8"), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64url");
}

/** True when the Worker answers and holds the right key: it can read a good ticket (here, one that has ended). */
export async function deliveryReady(host = HOST): Promise<boolean> {
  const res = await fetch(`${host.replace(/\/$/, "")}/v/${sealTicket({ f: "ready-check", t: "", x: 0 })}.mp4`, { signal: AbortSignal.timeout(8_000) }).catch(() => null);
  return res?.status === 410;
}

export async function deliveryUrl(videoUrl: string, host = HOST): Promise<string> {
  const own = readDriveVideoUrl(videoUrl);
  if (!own || !host) return videoUrl;
  try {
    const token = await driveAccessToken(own.connectionId, LIFE_MS + 5 * 60_000);
    const url = `${host.replace(/\/$/, "")}/v/${sealTicket({ f: own.fileId, t: token, x: Date.now() + LIFE_MS })}.mp4`;
    const check = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(15_000) });
    return check.ok ? url : videoUrl;
  } catch {
    return videoUrl;
  }
}
