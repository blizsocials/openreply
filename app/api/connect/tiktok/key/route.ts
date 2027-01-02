import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { zernio } from "@/lib/connect/zernio-tiktok";
import { encryptToken } from "@/lib/meta/oauth";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";
const no = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** Is there a key? Never sends the key itself back. */
export async function GET() {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return no("Unauthorized", 401);
  const saved = await prisma.zernioConnection.findUnique({ where: { workspaceId: ctx.workspaceId }, select: { updatedAt: true } });
  return NextResponse.json({ success: true, data: { ready: !!saved } });
}

export async function POST(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return no("Unauthorized", 401);
  if (!canManageWorkspace(ctx.role)) return no("Only an owner or admin can add the key", 403);
  const parsed = z.object({ apiKey: z.string().trim().min(10).max(512) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return no("Paste the whole key from Zernio", 400);
  const { apiKey } = parsed.data;
  try { await zernio(apiKey, "/profiles?limit=1"); } catch { return no("Zernio did not accept that key. Copy it again and make sure nothing is missing", 400); }
  await prisma.zernioConnection.upsert({
    where: { workspaceId: ctx.workspaceId },
    update: { apiKey: encryptToken(apiKey) },
    create: { workspaceId: ctx.workspaceId, apiKey: encryptToken(apiKey), webhookSecret: encryptToken(randomBytes(32).toString("hex")) },
  });
  return NextResponse.json({ success: true, data: { ready: true } });
}
