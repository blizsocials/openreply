import { createHmac, timingSafeEqual } from "crypto";
import { getBaseUrl, getEncryptionKeyHex } from "@/lib/env";

/**
 * The tool's own link for a video kept in Google Drive:
 *   <base>/api/video/<connectionId>/<driveFileId>/<signature>.mp4
 * The file itself stays private in Drive. The signature is the only key, so
 * nobody can guess a link or change one to reach another file.
 */

const ID = /^[A-Za-z0-9_-]{8,128}$/;

function sign(connectionId: string, fileId: string) {
  return createHmac("sha256", getEncryptionKeyHex()).update(`video:${connectionId}:${fileId}`).digest("hex").slice(0, 40);
}

export function validVideoSignature(connectionId: string, fileId: string, sig: string): boolean {
  if (!ID.test(connectionId) || !ID.test(fileId)) return false;
  const expected = Buffer.from(sign(connectionId, fileId));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function driveVideoUrl(connectionId: string, fileId: string): string {
  return `${getBaseUrl().replace(/\/$/, "")}/api/video/${connectionId}/${fileId}/${sign(connectionId, fileId)}.mp4`;
}

/** Reads one of our Drive links; null for any other link or a wrong signature. */
export function readDriveVideoUrl(value: string): { connectionId: string; fileId: string } | null {
  let url: URL;
  try {
    url = new URL(value);
    if (url.origin !== new URL(getBaseUrl()).origin) return null;
  } catch {
    return null;
  }
  const m = url.pathname.match(/^\/api\/video\/([^/]+)\/([^/]+)\/([a-f0-9]{40})\.mp4$/);
  if (!m || !validVideoSignature(m[1], m[2], m[3])) return null;
  return { connectionId: m[1], fileId: m[2] };
}
