import { NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { driveConnection, driveSpace } from "@/lib/connect/gdrive";

export const runtime = "nodejs";

export async function GET() {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const c = await driveConnection(workspaceId);
  if (!c) return NextResponse.json({ success: true, data: { connected: false } });
  try {
    return NextResponse.json({ success: true, data: { connected: true, email: c.name, space: await driveSpace(c.id) } });
  } catch (e) {
    return NextResponse.json({ success: true, data: { connected: true, email: c.name, error: e instanceof Error ? e.message : "Google Drive did not answer" } });
  }
}
