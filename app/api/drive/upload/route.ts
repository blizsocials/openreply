import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { driveConnection, driveFile, startDriveUpload } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { driveVideoUrl } from "@/lib/schedule/drive-link";

export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.enum(["video/mp4", "video/quicktime", "image/jpeg", "image/png", "image/webp"]),
  size: z.number().int().positive().max(300 * 1024 * 1024),
  instagramAccountId: z.string().max(64).optional().nullable(),
});

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

// Start an upload. { drive: false } means no Drive is connected and the
// browser should use the older storage.
export async function POST(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return fail("Unauthorized", 401);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Use an MP4 or MOV up to 300 MB", 400);
  const c = await driveConnection(workspaceId);
  if (!c) return NextResponse.json({ success: true, data: { drive: false } });
  const { name, type, size, instagramAccountId } = parsed.data;
  const account = instagramAccountId ? await prisma.instagramAccount.findFirst({ where: { id: instagramAccountId, workspaceId }, select: { username: true } }) : null;
  try {
    const started = await startDriveUpload(c.id, { name, type, size, client: account?.username ?? "Shared" }, new URL(getBaseUrl()).origin);
    return NextResponse.json({ success: true, data: { drive: true, connectionId: c.id, ...started } });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Google Drive did not answer", 502);
  }
}

// Check a finished upload really arrived whole, then hand back its link.
export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return fail("Unauthorized", 401);
  const q = request.nextUrl.searchParams;
  const fileId = q.get("file") ?? "";
  const c = await prisma.socialConnection.findFirst({ where: { id: q.get("connection") ?? "", workspaceId, platform: "gdrive" }, select: { id: true } });
  if (!c || !fileId) return fail("Upload not found", 404);
  try {
    const file = await driveFile(c.id, fileId);
    if (!file || file.size !== Number(q.get("size"))) return fail("The video did not arrive whole", 409);
    return NextResponse.json({ success: true, data: { url: driveVideoUrl(c.id, fileId) } });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Google Drive did not answer", 502);
  }
}
