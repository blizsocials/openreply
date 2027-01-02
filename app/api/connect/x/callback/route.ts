import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { readConnectState } from "@/lib/connect/state";
import { exchangeXCode, getXUser } from "@/lib/connect/x";
import { getBaseUrl } from "@/lib/env";
import { encryptToken } from "@/lib/meta/oauth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const base = getBaseUrl(), q = request.nextUrl.searchParams, raw = q.get("state");
  const state = readConnectState(raw);
  const back = (v: string) => NextResponse.redirect(state?.l ? `${base}/connect/${state.l}?x=${v}` : `${base}/clients?x=${v}`);
  if (!state || !raw) return back("invalid");
  if (q.get("error")) return back("denied");
  const code = q.get("code");
  if (!code) return back("invalid");
  try {
    const link = state.l ? await prisma.connectLink.findUnique({ where: { token: state.l } }) : null;
    if (state.l && (!link || link.workspaceId !== state.w || link.expiresAt < new Date())) return back("invalid");
    const t = await exchangeXCode(code, `${base}/api/connect/x/callback`, raw);
    const user = await getXUser(t.access_token);
    const data = {
      name: user.name || user.username, handle: user.username, avatarUrl: user.profile_image_url ?? null,
      accessToken: encryptToken(t.access_token), ...(t.refresh_token ? { refreshToken: encryptToken(t.refresh_token) } : {}), expiresAt: new Date(Date.now() + t.expires_in * 1000),
      ...(link ? { clientName: link.clientName, ...(link.instagramAccountId ? { instagramAccountId: link.instagramAccountId } : {}) } : {}),
    };
    await prisma.socialConnection.upsert({
      where: { workspaceId_platform_externalId: { workspaceId: state.w, platform: "x", externalId: user.id } },
      update: data,
      create: { ...data, workspaceId: state.w, platform: "x", externalId: user.id, clientName: link?.clientName || user.name },
    });
    return back("connected");
  } catch (e) {
    const why = e instanceof Error ? e.message : "Unknown error";
    console.error("[X connect]", why);
    return back(`failed&reason=${encodeURIComponent(why.slice(0, 150))}`);
  }
}
