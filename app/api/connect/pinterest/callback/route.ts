import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { readConnectState } from "@/lib/connect/state";
import { exchangePinterestCode, getPinterestUser } from "@/lib/connect/pinterest";
import { encryptToken } from "@/lib/meta/oauth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const base = getBaseUrl();
  const state = readConnectState(request.nextUrl.searchParams.get("state"));
  const back = (q: string) => NextResponse.redirect(state?.l ? `${base}/connect/${state.l}?${q}` : `${base}/clients?${q}`);
  if (!state) return NextResponse.redirect(`${base}/clients?pinterest=invalid`);
  if (request.nextUrl.searchParams.get("error")) return back("pinterest=denied");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return back("pinterest=invalid");
  try {
    let clientName = "";
    let instagramAccountId: string | null = null;
    if (state.l) {
      const link = await prisma.connectLink.findUnique({ where: { token: state.l } });
      if (!link || link.workspaceId !== state.w) return back("pinterest=invalid");
      clientName = link.clientName;
      instagramAccountId = link.instagramAccountId;
    }
    const t = await exchangePinterestCode(code, `${base}/api/connect/pinterest/callback`);
    const user = await getPinterestUser(t.access_token);
    if (!user.username) return back("pinterest=failed&reason=no_account");
    const name = user.business_name || user.username;
    const data = {
      name,
      handle: user.username,
      avatarUrl: user.profile_image ?? null,
      accessToken: encryptToken(t.access_token),
      refreshToken: t.refresh_token ? encryptToken(t.refresh_token) : null,
      expiresAt: new Date(Date.now() + t.expires_in * 1000),
      ...(clientName ? { clientName } : {}),
      ...(instagramAccountId ? { instagramAccountId } : {}),
    };
    await prisma.socialConnection.upsert({
      where: { workspaceId_platform_externalId: { workspaceId: state.w, platform: "pinterest", externalId: user.username } },
      update: data,
      create: { ...data, workspaceId: state.w, platform: "pinterest", externalId: user.username, clientName: clientName || name },
    });
    return back("pinterest=connected");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[Pinterest connect]", message);
    return back(`pinterest=failed&reason=${encodeURIComponent(message.slice(0, 150))}`);
  }
}
