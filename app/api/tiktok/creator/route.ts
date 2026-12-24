import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { tiktokCreatorInfo } from "@/lib/connect/tiktok";

export const dynamic = "force-dynamic";

// GET ?connectionId=… → the TikTok creator's current posting options, fetched fresh
// every time the Post to TikTok form is shown.
export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const id = request.nextUrl.searchParams.get("connectionId") ?? "";
  const conn = await prisma.socialConnection.findFirst({ where: { id, workspaceId, platform: "tiktok" }, select: { id: true } });
  if (!conn) return NextResponse.json({ success: false, error: "TikTok account not found" }, { status: 404 });
  try {
    return NextResponse.json({ success: true, data: await tiktokCreatorInfo(conn.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const msg = err instanceof Error ? err.message.replace(/^TikTok: /, "") : "TikTok did not answer";
    return NextResponse.json({ success: false, error: `This TikTok account cannot post right now (${msg}). Please try again later.` }, { status: 409 });
  }
}
