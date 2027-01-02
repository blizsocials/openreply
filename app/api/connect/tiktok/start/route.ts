import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { createConnectState } from "@/lib/connect/state";
import { tiktokAuthUrl } from "@/lib/connect/tiktok";
import { FREE_ACCOUNTS, zernio, zernioKey } from "@/lib/connect/zernio-tiktok";
import { getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";

// Opened by a client from their connect link (?link=TOKEN), or by staff from
// the Clients page.
export async function GET(request: NextRequest) {
  const base = getBaseUrl();
  const linkToken = request.nextUrl.searchParams.get("link");
  let workspaceId: string | null = null;
  if (linkToken) {
    const link = await prisma.connectLink.findUnique({ where: { token: linkToken } });
    if (!link || link.expiresAt < new Date()) return NextResponse.redirect(`${base}/connect/${linkToken}?error=expired`);
    workspaceId = link.workspaceId;
  } else {
    const ctx = await getCurrentWorkspaceContext();
    if (!ctx) return NextResponse.redirect(`${base}/login`);
    workspaceId = ctx.workspaceId;
  }
  if (!workspaceId) return NextResponse.redirect(`${base}/login`);
  const key = await zernioKey(workspaceId);
  if (key) {
    const back = (v: string) => NextResponse.redirect(linkToken ? `${base}/connect/${linkToken}?tiktok=${v}` : `${base}/clients?tiktok=${v}`);
    const used = await prisma.socialConnection.count({ where: { workspaceId, platform: "tiktok", externalId: { startsWith: "zernio:" } } });
    // Past the free places every account costs money each month. That is a decision, not a click.
    if (used >= FREE_ACCOUNTS && request.nextUrl.searchParams.get("again") !== "1") return back("full");
    try {
      const { data: profiles } = await zernio<{ data: { id: string; isDefault?: boolean }[] }>(key, "/profiles?limit=100");
      const profileId = (profiles.find((p) => p.isDefault) ?? profiles[0])?.id;
      const redirectUrl = `${base}/api/connect/tiktok/zernio?state=${encodeURIComponent(createConnectState(workspaceId, linkToken ?? undefined))}`;
      // Every permission: posting, results, comments, messages and ads (Diana, 2 January 2027).
      const c = await zernio<{ authUrl?: string; accountIds?: string[] }>(key, "/connections", { platform: "tiktok", ...(profileId ? { profileId } : {}), redirectUrl }, randomUUID());
      // Nothing to approve: the account was already there and only had to be switched on.
      if (!c.authUrl && c.accountIds?.[0]) return NextResponse.redirect(`${redirectUrl}&accountId=${encodeURIComponent(c.accountIds[0])}`);
      if (!c.authUrl?.startsWith("https://")) return back("failed");
      return NextResponse.redirect(c.authUrl);
    } catch (e) {
      return back(`failed&reason=${encodeURIComponent((e instanceof Error ? e.message : "Unknown error").slice(0, 150))}`);
    }
  }
  if (!process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) {
    if (linkToken) return NextResponse.redirect(`${base}/connect/${linkToken}?tiktok=not_configured`);
    return NextResponse.redirect(`${base}/clients?tiktok=not_configured`);
  }
  const state = createConnectState(workspaceId, linkToken ?? undefined);
  return NextResponse.redirect(tiktokAuthUrl(`${base}/api/connect/tiktok/callback`, state));
}
