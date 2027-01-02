import { put } from "@vercel/blob";
import { driveConnection, driveFile, startDriveUpload } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { createInstagramContext } from "@/lib/instagram/context";
import { instagramGraphBase } from "@/lib/meta/client";
import { metaFetch } from "@/lib/meta/facebook-login";
import { driveVideoUrl } from "@/lib/schedule/drive-link";

/**
 * Brings a live Instagram post's picture or video back into the tool. Our own
 * copy of a video is deleted 48 hours after it posts, but Instagram keeps one.
 */

type Child = { media_type: string; media_url?: string };
type Media = { id: string; caption?: string; media_type: string; media_url?: string; thumbnail_url?: string; children?: { data: Child[] } };
export type Brought = { caption: string; mediaKind: "IMAGE" | "REEL"; mediaAssetIds: string[]; videoUrl: string | null; coverAssetId: string | null };

const MAX_VIDEO = 150 * 1024 * 1024;

async function bytes(url: string, max: number, what: string): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!r.ok) throw new Error(`Instagram did not hand over the ${what}. Try again.`);
  if (Number(r.headers.get("content-length") ?? 0) > max) throw new Error(`That ${what} is too large to bring back. Add it by hand.`);
  return Buffer.from(await r.arrayBuffer());
}

async function picture(workspaceId: string, url: string): Promise<string> {
  const data = await bytes(url, 4 * 1024 * 1024, "picture");
  if (data[0] !== 0xff || data[1] !== 0xd8) throw new Error("Instagram sent this picture in a format we cannot post. Add it by hand.");
  return (await prisma.mediaAsset.create({ data: { workspaceId, mimeType: "image/jpeg", size: data.length, data: new Uint8Array(data) }, select: { id: true } })).id;
}

async function video(workspaceId: string, url: string, client: string, mediaId: string): Promise<string> {
  const data = await bytes(url, MAX_VIDEO, "video"), name = `again-${mediaId}.mp4`;
  const drive = await driveConnection(workspaceId);
  if (!drive) return (await put(`videos/${name}`, data, { access: "public", contentType: "video/mp4", addRandomSuffix: true })).url;
  const { fileId, uploadUrl } = await startDriveUpload(drive.id, { name, type: "video/mp4", size: data.length, client }, new URL(getBaseUrl()).origin);
  const sent = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: new Uint8Array(data) });
  if (!sent.ok || (await driveFile(drive.id, fileId))?.size !== data.length) throw new Error("The video did not reach Google Drive whole. Try again.");
  return driveVideoUrl(drive.id, fileId);
}

export async function bringBack(workspaceId: string, accountId: string, mediaId: string): Promise<Brought> {
  if (!/^\d{5,30}$/.test(mediaId)) throw new Error("Post not found");
  const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId } });
  if (!account) throw new Error("Client not found");
  const context = await createInstagramContext(account);
  if (context.provider !== "META") throw new Error("This client's Instagram connection cannot hand its posts back. Add the picture or video by hand.");
  const url = new URL(`${instagramGraphBase()}/${mediaId}`);
  url.searchParams.set("fields", "id,caption,media_type,media_url,thumbnail_url,children{media_type,media_url}");
  url.searchParams.set("access_token", context.accessToken);
  // metaFetch, not fetch: most clients are signed in through Facebook, which needs a different address.
  const r = await metaFetch(url.toString(), { signal: AbortSignal.timeout(25_000) });
  const m = (await r.json().catch(() => ({}))) as Media & { error?: { message?: string; code?: number } };
  if (!r.ok) console.warn("[Bring back]", m.error?.code, m.error?.message);
  if (!r.ok) throw new Error(m.error?.code === 190 ? "This client is signed out of Instagram. Reconnect them in Clients." : "Instagram could not find that post.");
  const caption = m.caption ?? "";
  if (m.media_type === "VIDEO") {
    if (!m.media_url) throw new Error("Instagram will not hand this video back, usually because of the music on it. Add the original by hand.");
    const [videoUrl, coverAssetId] = await Promise.all([video(workspaceId, m.media_url, account.username, m.id), m.thumbnail_url ? picture(workspaceId, m.thumbnail_url).catch(() => null) : null]);
    return { caption, mediaKind: "REEL", mediaAssetIds: [], videoUrl, coverAssetId };
  }
  const parts = m.media_type === "CAROUSEL_ALBUM" ? m.children?.data ?? [] : [m];
  if (parts.some((p) => p.media_type === "VIDEO")) throw new Error("This carousel has a video in it, which cannot be posted from here. Make it again by hand.");
  if (!parts.length || parts.some((p) => !p.media_url)) throw new Error("Instagram will not hand these pictures back. Add them by hand.");
  const mediaAssetIds: string[] = [];
  for (const p of parts.slice(0, 10)) mediaAssetIds.push(await picture(workspaceId, p.media_url!));
  return { caption, mediaKind: "IMAGE", mediaAssetIds, videoUrl: null, coverAssetId: null };
}
