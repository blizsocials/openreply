import { NextResponse } from "next/server";
import { deliveryKeyHex } from "@/lib/publishing/video-delivery";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";

// The secret the Cloudflare video delivery Worker needs, for an owner or
// admin to paste there once.
export async function GET() {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx || !canManageWorkspace(ctx.role)) return NextResponse.json({ success: false, error: "Only an owner or admin can do this" }, { status: 403 });
  return NextResponse.json({ success: true, data: { key: deliveryKeyHex() } }, { headers: { "Cache-Control": "no-store" } });
}
