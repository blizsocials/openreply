import { readDriveVideoUrl } from "@/lib/schedule/drive-link";

/** True when a video link points at storage we own: the tool's older uploads or our signed Google Drive links. */
export function isOwnVideoUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "https:" && url.hostname.endsWith(".blob.vercel-storage.com")) return true;
  return readDriveVideoUrl(value) !== null;
}
