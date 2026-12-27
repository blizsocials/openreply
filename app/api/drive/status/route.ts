import { NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { deliveryReady } from "@/lib/publishing/video-delivery";
import { driveConnection, driveSpace } from "@/lib/connect/gdrive";

export const runtime = "nodejs";

export async function GET() {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const c = await driveConnection(workspaceId);
  if (!c) return NextResponse.json({ success: true, data: { connected: false } });
  try {
    return NextResponse.json({ success: true, data: { connected: true, email: c.name, ...(await Promise.all([driveSpace(c.id), deliveryReady()]).then(([space, cloudflare]) => ({ space, cloudflare }))) } });
  } catch (e) {
    return NextResponse.json({ success: true, data: { connected: true, email: c.name, error: e instanceof Error ? e.message : "Google Drive did not answer" } });
  }
}
