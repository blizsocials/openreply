import { del } from "@vercel/blob";
import { deleteDriveVideo } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { readDriveVideoUrl } from "@/lib/schedule/drive-link";

/** One day, so a post that went out wrong can still be sent again. */
const KEEP_DAYS = 1;

/** True when every post using this video has posted at least KEEP_DAYS ago and none will post it again. */
export function canDelete(posts: { status: string; publishedAt: Date | null; repeatEveryDays: number | null }[], now = new Date()): boolean {
  if (!posts.length) return false;
  const cutoff = now.getTime() - KEEP_DAYS * 86_400_000;
  return posts.every((p) => p.status === "PUBLISHED" && !p.repeatEveryDays && !!p.publishedAt && p.publishedAt.getTime() < cutoff);
}

/**
 * Frees video storage: Instagram and the other platforms keep their own copy
 * once a post is live, so our stored copy is deleted KEEP_DAYS after the last
 * post that uses it, in Google Drive
 * and the older storage alike. The post, caption and results stay; only the
 * file goes.
 */
export async function cleanPublishedVideos(limit = 200): Promise<{ deleted: number; checked: number }> {
  const candidates = await prisma.scheduledPost.findMany({
    where: { status: "PUBLISHED", OR: [{ videoUrl: { contains: "blob.vercel-storage.com" } }, { videoUrl: { contains: "/api/video/" } }], publishedAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } },
    select: { videoUrl: true },
    distinct: ["videoUrl"],
    take: limit,
  });
  const urls = candidates.map((c) => c.videoUrl).filter((u): u is string => !!u);
  const gone: string[] = [];
  for (const url of urls) {
    const uses = await prisma.scheduledPost.findMany({ where: { videoUrl: url }, select: { status: true, publishedAt: true, repeatEveryDays: true } });
    if (canDelete(uses)) gone.push(url);
  }
  const blobs: string[] = [];
  for (const url of gone) {
    const own = readDriveVideoUrl(url);
    if (own) await deleteDriveVideo(own.connectionId, own.fileId).catch(() => undefined);
    else blobs.push(url);
  }
  for (let i = 0; i < blobs.length; i += 50) {
    await del(blobs.slice(i, i + 50)).catch(() => undefined);
  }
  return { deleted: gone.length, checked: urls.length };
}
