import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { encryptToken } from "@/lib/meta/oauth";
import { verifyTelegram } from "@/lib/connect/telegram";
import { getCurrentWorkspaceContext, canManageWorkspace } from "@/lib/workspace-access";

export const runtime = "nodejs";
export const maxDuration = 30;

const schema = z.object({
  token: z.string().trim().min(20).max(200),
  chat: z.string().trim().min(2).max(120),
  clientName: z.string().trim().min(1).max(80),
  instagramAccountId: z.string().optional().nullable(),
});

/** Connect a Telegram channel or group through a bot made with @BotFather. The token is stored encrypted. */
export async function POST(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) return NextResponse.json({ success: false, error: "Only owners and admins can connect channels" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Add the bot token, the channel and the client name" }, { status: 400 });
  const { token, chat, clientName, instagramAccountId } = parsed.data;
  if (instagramAccountId) {
    const own = await prisma.instagramAccount.findFirst({ where: { id: instagramAccountId, workspaceId: ctx.workspaceId }, select: { id: true } });
    if (!own) return NextResponse.json({ success: false, error: "Client account not found" }, { status: 404 });
  }
  try {
    const v = await verifyTelegram(token, chat);
    if (!v.canPost) {
      return NextResponse.json({ success: false, error: "The bot is not an admin of that channel yet. Add it as an admin with permission to post, then try again." }, { status: 400 });
    }
    const data = {
      name: v.chat.title ?? chat,
      handle: v.chat.username ? `@${v.chat.username}` : null,
      accessToken: encryptToken(token),
      clientName,
      instagramAccountId: instagramAccountId || null,
    };
    await prisma.socialConnection.upsert({
      where: { workspaceId_platform_externalId: { workspaceId: ctx.workspaceId, platform: "telegram", externalId: String(v.chat.id) } },
      update: data,
      create: { ...data, workspaceId: ctx.workspaceId, platform: "telegram", externalId: String(v.chat.id) },
    });
    return NextResponse.json({ success: true, data: { name: data.name, handle: data.handle, bot: v.bot.username } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "Could not connect Telegram" }, { status: 400 });
  }
}
