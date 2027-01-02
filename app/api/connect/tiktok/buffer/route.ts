import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { bufferExternalId, bufferTiktoks } from "@/lib/connect/buffer-tiktok";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const dynamic = "force-dynamic";
const saved = (ws: string) => prisma.socialConnection.findMany({ where: { workspaceId: ws, platform: "tiktok", externalId: { startsWith: "buffer:" } }, select: { id: true, name: true, accessToken: true, instagramAccountId: true } });

export async function GET() {
  return withWorkspace(async (ws) => ok((await saved(ws)).map((c) => ({ name: c.name, placed: !!c.instagramAccountId }))));
}

/** Brings in every TikTok account connected inside Buffer. With no key sent, the one already saved is used again. */
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const ctx = await getCurrentWorkspaceContext();
    if (!ctx || !canManageWorkspace(ctx.role)) return bad("Only an owner or admin can do this", 403);
    const b = (await req.json().catch(() => null)) as { apiKey?: string } | null, old = await saved(ws);
    const key = b?.apiKey?.trim() || (old[0] ? decryptToken(old[0].accessToken) : "");
    if (key.length < 10) return bad("Paste the whole key from Buffer");
    let list;
    try { list = await bufferTiktoks(key); } catch { return bad("Buffer did not accept that key. Copy it again and make sure nothing is missing"); }
    if (!list.length) return bad("The key works, but no TikTok account is connected inside Buffer yet. Connect one there, then press the button again");
    for (const c of list) {
      const name = c.displayName || c.name, externalId = bufferExternalId(c.id);
      const data = { name, handle: c.name, avatarUrl: c.avatar || null, accessToken: encryptToken(key), refreshToken: null, expiresAt: null };
      await prisma.socialConnection.upsert({ where: { workspaceId_platform_externalId: { workspaceId: ws, platform: "tiktok", externalId } }, update: data, create: { ...data, workspaceId: ws, platform: "tiktok", externalId, clientName: name } });
    }
    await prisma.socialConnection.updateMany({ where: { id: { in: old.map((o) => o.id) } }, data: { accessToken: encryptToken(key) } });
    return ok(list.map((c) => c.displayName || c.name));
  });
}
