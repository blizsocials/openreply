import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { readConnectState } from "@/lib/connect/state";
import { exchangeThreadsCode, getThreadsProfile } from "@/lib/connect/threads";
import { encryptToken } from "@/lib/meta/oauth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const base = getBaseUrl();
  const state = readConnectState(request.nextUrl.searchParams.get("state"));
  const back = (q: string) => NextResponse.redirect(state?.l ? `${base}/connect/${state.l}?${q}` : `${base}/clients?${q}`);
  if (!state) return NextResponse.redirect(`${base}/clients?threads=invalid`);
  if (request.nextUrl.searchParams.get("error")) return back("threads=denied");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return back("threads=invalid");
  try {
    let clientName = "";
    let instagramAccountId: string | null = null;
    if (state.l) {
      const link = await prisma.connectLink.findUnique({ where: { token: state.l } });
      if (!link || link.workspaceId !== state.w || link.expiresAt < new Date()) return back("threads=invalid");
      clientName = link.clientName;
      instagramAccountId = link.instagramAccountId;
    }
    const t = await exchangeThreadsCode(code.replace(/#_$/, ""), `${base}/api/connect/threads/callback`);
    const me = await getThreadsProfile(t.token);
    const name = me.name || me.username;
    const data = {
      name,
      handle: me.username,
      avatarUrl: me.threads_profile_picture_url ?? null,
      accessToken: encryptToken(t.token),
      refreshToken: null,
      expiresAt: new Date(Date.now() + t.expiresIn * 1000),
      ...(clientName ? { clientName } : {}),
      ...(instagramAccountId ? { instagramAccountId } : {}),
    };
    await prisma.socialConnection.upsert({
      where: { workspaceId_platform_externalId: { workspaceId: state.w, platform: "threads", externalId: me.id } },
      update: data,
      create: { ...data, workspaceId: state.w, platform: "threads", externalId: me.id, clientName: clientName || name },
    });
    return back("threads=connected");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[Threads connect]", message);
    return back(`threads=failed&reason=${encodeURIComponent(message.slice(0, 150))}`);
  }
}

