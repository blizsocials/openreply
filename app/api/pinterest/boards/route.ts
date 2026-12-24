import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { pinterestAccessToken, pinterestBoards } from "@/lib/connect/pinterest";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// GET ?connectionId=… → the boards that Pinterest account can pin to, for the Schedule composer.
export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const id = request.nextUrl.searchParams.get("connectionId");
  const conn = id ? await prisma.socialConnection.findFirst({ where: { id, workspaceId, platform: "pinterest" }, select: { id: true } }) : null;
  if (!conn) return NextResponse.json({ success: false, error: "Pinterest account not found" }, { status: 404 });
  try {
    const boards = await pinterestBoards(await pinterestAccessToken(conn.id));
    return NextResponse.json({ success: true, data: boards }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "Pinterest did not answer" }, { status: 502 });
  }
}
