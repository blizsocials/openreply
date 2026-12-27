import { NextResponse } from "next/server";
import { DRIVE_STATE, driveAuthUrl } from "@/lib/connect/gdrive";
import { createConnectState } from "@/lib/connect/state";
import { getBaseUrl } from "@/lib/env";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";

// Opens Google's approval page for the agency's video storage. It returns
// through the YouTube callback, the one Google address already registered.
export async function GET() {
  const base = getBaseUrl();
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.redirect(`${base}/login`);
  if (!canManageWorkspace(ctx.role)) return NextResponse.redirect(`${base}/settings?drive=not_allowed`);
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return NextResponse.redirect(`${base}/settings?drive=not_configured`);
  return NextResponse.redirect(driveAuthUrl(`${base}/api/connect/youtube/callback`, createConnectState(ctx.workspaceId, DRIVE_STATE)));
}
