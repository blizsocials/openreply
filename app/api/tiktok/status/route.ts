import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { tiktokPublishStatus } from "@/lib/connect/tiktok";

export const dynamic = "force-dynamic";

// GET ?postId=… → where TikTok is with each TikTok upload of that post.
export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const post = await prisma.scheduledPost.findFirst({ where: { id: request.nextUrl.searchParams.get("postId") ?? "", workspaceId } });
  if (!post) return NextResponse.json({ success: false, error: "Post not found" }, { status: 404 });
  const ids = (post.externalPostIds ?? {}) as Record<string, string>;
  const conns = await prisma.socialConnection.findMany({ where: { id: { in: Object.keys(ids) }, workspaceId, platform: "tiktok" }, select: { id: true, name: true } });
  const out: Array<{ name: string; status: string; reason: string | null }> = [];
  for (const c of conns) {
    try {
      out.push({ name: c.name, ...(await tiktokPublishStatus(c.id, ids[c.id])) });
    } catch (err) {
      out.push({ name: c.name, status: "UNKNOWN", reason: err instanceof Error ? err.message : null });
    }
  }
  return NextResponse.json({ success: true, data: out }, { headers: { "Cache-Control": "no-store" } });
}
