import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { replyTiktokComment, sendTiktokMessage, tiktokChat, tiktokInbox } from "@/lib/connect/zernio-inbox";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ours = (ws: string, id?: string) => prisma.socialConnection.findMany({ where: { workspaceId: ws, platform: "tiktok", externalId: { startsWith: "zernio:" }, ...(id === undefined ? {} : { id }) }, select: { id: true, name: true, instagramAccountId: true } });

/** Every TikTok account's comments and chats, or one chat's messages with ?c=connection&chat=id. */
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const chat = req.nextUrl.searchParams.get("chat");
    if (chat) {
      const [c] = await ours(ws, req.nextUrl.searchParams.get("c") ?? "");
      return c ? ok(await tiktokChat(c.id, chat)) : bad("Chat not found", 404);
    }
    return ok(await Promise.all((await ours(ws)).map(async (c) => ({ connectionId: c.id, page: c.name, client: c.instagramAccountId, ...(await tiktokInbox(c.id)) }))));
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const text = String(b?.text ?? "").trim(), [c] = await ours(ws, String(b?.connectionId ?? ""));
    if (!text) return bad("Write the reply first.");
    if (!c) return bad("TikTok account not found", 404);
    if (b?.chat) await sendTiktokMessage(c.id, String(b.chat), text);
    else if (b?.comment) await replyTiktokComment(c.id, String(b.comment), text);
    else return bad("Choose who to reply to.");
    return ok({ sent: true });
  });
}
