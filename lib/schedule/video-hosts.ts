/** Our own Cloudflare Pages project for series videos (free, files up to 25 MB each). */
const MEDIA_HOSTS = ["bliz-studio-reels.pages.dev"];

/** True when a video link points at storage we own: the tool's uploads or our media project. */
export function isOwnVideoUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  return url.hostname.endsWith(".blob.vercel-storage.com") || MEDIA_HOSTS.includes(url.hostname);
}
