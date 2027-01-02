import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { readConnectState } from "@/lib/connect/state";
import { zernioAccount, zernioExternalId, zernioKey } from "@/lib/connect/zernio-tiktok";
import { getBaseUrl } from "@/lib/env";
import { encryptToken } from "@/lib/meta/oauth";

export const runtime = "nodejs";

// Where Zernio sends the person back after they approve on TikTok.
export async function GET(request: NextRequest) {
  const base = getBaseUrl(), q = request.nextUrl.searchParams;
  const state = readConnectState(q.get("state"));
  const back = (v: string) => NextResponse.redirect(state?.l ? `${base}/connect/${state.l}?${v}` : `${base}/clients?${v}`);
  if (!state) return back("tiktok=invalid");
  if (q.get("error")) return back(/denied|cancel/i.test(q.get("error")!) ? "tiktok=denied" : `tiktok=failed&reason=${encodeURIComponent((q.get("error_message") ?? q.get("error")!).slice(0, 150))}`);
  const accountId = q.get("accountId");
  if (!accountId) return back("tiktok=invalid");
  try {
    const key = await zernioKey(state.w);
    if (!key) return back("tiktok=not_configured");
    const account = await zernioAccount(key, accountId); // also proves the account is ours
    if (account.platform !== "tiktok" || !account.id) return back("tiktok=invalid");
    const link = state.l ? await prisma.connectLink.findUnique({ where: { token: state.l } }) : null;
    if (state.l && (!link || link.workspaceId !== state.w || link.expiresAt < new Date())) return back("tiktok=invalid");
    const name = account.displayName || account.username || "TikTok account";
    const externalId = zernioExternalId(account.id);
    const data = {
      name, handle: account.username ?? null, avatarUrl: account.profilePicture ?? null,
      accessToken: encryptToken("zernio"), refreshToken: null, expiresAt: null,
      ...(link ? { clientName: link.clientName, ...(link.instagramAccountId ? { instagramAccountId: link.instagramAccountId } : {}) } : {}),
    };
    const same = await prisma.socialConnection.findFirst({ where: { workspaceId: state.w, platform: "tiktok", externalId } });
    // The client's older direct connection could only post privately. It becomes this
    // one, keeping its id, so posts already planned for it go out the new way.
    const older = same ?? (await prisma.socialConnection.findFirst({
      where: { workspaceId: state.w, platform: "tiktok", NOT: { externalId: { startsWith: "zernio:" } }, ...(link?.instagramAccountId ? { instagramAccountId: link.instagramAccountId } : { name: { equals: name, mode: "insensitive" as const } }) },
    }));
    if (older) await prisma.socialConnection.update({ where: { id: older.id }, data: { ...data, externalId } });
    else await prisma.socialConnection.create({ data: { ...data, workspaceId: state.w, platform: "tiktok", externalId, clientName: link?.clientName || name } });
    return back("tiktok=connected");
  } catch (e) {
    const why = e instanceof Error ? e.message : "Unknown error";
    console.error("[TikTok through Zernio]", why);
    return back(`tiktok=failed&reason=${encodeURIComponent(why.slice(0, 150))}`);
  }
}
