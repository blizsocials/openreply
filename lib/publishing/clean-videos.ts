import { del, list } from "@vercel/blob";
import { deleteDriveVideo, listDriveVideos } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { readDriveVideoUrl } from "@/lib/schedule/drive-link";

/** Diana's rule (2 January 2027): a video leaves our storage 48 hours after its post went up. */
export const KEEP_HOURS = 48;
const keepMs = KEEP_HOURS * 3_600_000;

/** True when every post using this video has posted at least KEEP_HOURS ago and none will post it again. */
export function canDelete(posts: { status: string; publishedAt: Date | null; repeatEveryDays: number | null }[], now = new Date()): boolean {
  if (!posts.length) return false;
  const cutoff = now.getTime() - keepMs;
  return posts.every((p) => p.status === "PUBLISHED" && !p.repeatEveryDays && !!p.publishedAt && p.publishedAt.getTime() < cutoff);
}

/**
 * Frees video storage: Instagram and the other platforms keep their own copy
 * once a post is live, so our stored copy is deleted KEEP_HOURS after the last
 * post that uses it, in Google Drive
 * and the older storage alike. The post, caption and results stay; only the
 * file goes.
 */
export async function cleanPublishedVideos(limit = 200): Promise<{ deleted: number; checked: number }> {
  const candidates = await prisma.scheduledPost.findMany({
    where: { status: "PUBLISHED", OR: [{ videoUrl: { contains: "blob.vercel-storage.com" } }, { videoUrl: { contains: "/api/video/" } }], publishedAt: { lt: new Date(Date.now() - keepMs) } },
    select: { videoUrl: true },
    orderBy: { publishedAt: "desc" }, // the newest first, so a long history never crowds out what is due now
    distinct: ["videoUrl"],
    take: limit,
  });
  const urls = candidates.map((c) => c.videoUrl).filter((u): u is string => !!u);
  const gone: string[] = [];
  for (const url of urls) {
    const uses = await prisma.scheduledPost.findMany({ where: { videoUrl: url }, select: { status: true, publishedAt: true, repeatEveryDays: true } });
    if (canDelete(uses)) gone.push(url);
  }
  const blobs: string[] = [], failed: string[] = [];
  for (const url of gone) {
    const own = readDriveVideoUrl(url);
    if (own) await deleteDriveVideo(own.connectionId, own.fileId).catch((e) => failed.push(e instanceof Error ? e.message : "failed"));
    else blobs.push(url);
  }
  if (failed.length) console.warn("[Clean videos]", failed.length, failed[0]);
  for (let i = 0; i < blobs.length; i += 50) {
    await del(blobs.slice(i, i + 50)).catch(() => undefined);
  }
  return { deleted: gone.length, checked: urls.length };
}

const VIDEO = /\.(mp4|mov|m4v|webm)$/i;
export type Stored = { name: string; size: number; at: string; used: string[] };

/** The older storage (Vercel), file by file, with the posts that still name each one. */
export async function oldStore(): Promise<(Stored & { url: string })[]> {
  const files: { url: string; pathname: string; size: number; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do { const p = await list({ cursor, limit: 1000 }); files.push(...p.blobs); cursor = p.hasMore ? p.cursor : undefined; } while (cursor);
  const posts = await prisma.scheduledPost.findMany({ where: { videoUrl: { contains: "blob.vercel-storage.com" } }, select: { videoUrl: true, status: true } });
  return files.map((f) => ({ url: f.url, name: f.pathname, size: f.size, at: f.uploadedAt.toISOString(), used: posts.filter((p) => p.videoUrl === f.url).map((p) => p.status) }));
}

/** Empties the older storage of videos. One that a post is still waiting to send is always kept, and so is anything that is not a video. */
export const canClear = (f: Stored) => VIDEO.test(f.name) && !f.used.some((s) => s !== "PUBLISHED" && s !== "DRAFT");
export async function clearOldStore(): Promise<{ deleted: number; bytes: number; kept: string[] }> {
  const all = await oldStore(), go = all.filter(canClear);
  for (let i = 0; i < go.length; i += 50) await del(go.slice(i, i + 50).map((f) => f.url));
  return { deleted: go.length, bytes: go.reduce((n, f) => n + f.size, 0), kept: all.filter((f) => !canClear(f)).map((f) => f.name) };
}

/** Every video the tool keeps in Google Drive, and the posts that name it. Reads only. */
export async function driveStore(connectionId: string): Promise<Stored[]> {
  const posts = await prisma.scheduledPost.findMany({ where: { videoUrl: { contains: "/api/video/" } }, select: { videoUrl: true, status: true } });
  const by = new Map<string, string[]>();
  for (const p of posts) { const id = readDriveVideoUrl(p.videoUrl!)?.fileId; if (id) by.set(id, [...(by.get(id) ?? []), p.status]); }
  return (await listDriveVideos(connectionId)).map((f) => ({ name: f.name, size: Number(f.size ?? 0), at: f.createdTime, used: by.get(f.id) ?? [] }));
}
