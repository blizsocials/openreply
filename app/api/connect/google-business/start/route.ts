import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { createConnectState } from "@/lib/connect/state";
import { googleBusinessAuthUrl } from "@/lib/connect/google-business";
import { getBaseUrl } from "@/lib/env";
import { getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const base = getBaseUrl();
  const linkToken = request.nextUrl.searchParams.get("link");
  let workspaceId: string;
  if (linkToken) {
    const link = await prisma.connectLink.findUnique({ where: { token: linkToken } });
    if (!link || link.expiresAt < new Date()) return NextResponse.redirect(`${base}/connect/${linkToken}?error=expired`);
    workspaceId = link.workspaceId;
  } else {
    const context = await getCurrentWorkspaceContext();
    if (!context) return NextResponse.redirect(`${base}/login`);
    workspaceId = context.workspaceId;
  }
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.redirect(linkToken ? `${base}/connect/${linkToken}?google_business=not_configured` : `${base}/clients?google_business=not_configured`);
  }
  return NextResponse.redirect(googleBusinessAuthUrl(`${base}/api/connect/google-business/callback`, createConnectState(workspaceId, linkToken ?? undefined)));
}
