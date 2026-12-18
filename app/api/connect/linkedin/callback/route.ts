import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { readConnectState } from "@/lib/connect/state";
import { exchangeLinkedinCode, linkedinAdminPages } from "@/lib/connect/linkedin";
import { encryptToken } from "@/lib/meta/oauth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const base = getBaseUrl();
  const state = readConnectState(request.nextUrl.searchParams.get("state"));
  const back = (q: string) => NextResponse.redirect(state?.l ? `${base}/connect/${state.l}?${q}` : `${base}/clients?${q}`);
  if (!state) return NextResponse.redirect(`${base}/clients?linkedin=invalid`);
  if (request.nextUrl.searchParams.get("error")) return back("linkedin=denied");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return back("linkedin=invalid");
  try {
    let clientName = "";
    let instagramAccountId: string | null = null;
    if (state.l) {
      const link = await prisma.connectLink.findUnique({ where: { token: state.l } });
      if (!link || link.workspaceId !== state.w) return back("linkedin=invalid");
      clientName = link.clientName;
      instagramAccountId = link.instagramAccountId;
    }
    const t = await exchangeLinkedinCode(code, `${base}/api/connect/linkedin/callback`);
    const pages = await linkedinAdminPages(t.access_token);
    if (!pages.length) return back("linkedin=failed&reason=no_admin_page");
    for (const p of pages) {
      const data = {
        name: p.name,
        handle: p.vanity ?? p.id,
        avatarUrl: null,
        accessToken: encryptToken(t.access_token),
        refreshToken: t.refresh_token ? encryptToken(t.refresh_token) : null,
        expiresAt: new Date(Date.now() + t.expires_in * 1000),
        ...(clientName ? { clientName } : {}),
        ...(instagramAccountId ? { instagramAccountId } : {}),
      };
      await prisma.socialConnection.upsert({
        where: { workspaceId_platform_externalId: { workspaceId: state.w, platform: "linkedin", externalId: p.id } },
        update: data,
        create: { ...data, workspaceId: state.w, platform: "linkedin", externalId: p.id, clientName: clientName || p.name },
      });
    }
    return back("linkedin=connected");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[LinkedIn connect]", message);
    return back(`linkedin=failed&reason=${encodeURIComponent(message.slice(0, 150))}`);
  }
}
