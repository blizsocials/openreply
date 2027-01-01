import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { linkedinAccessToken, linkedinComments, linkedinReply } from "@/lib/connect/linkedin";
import { replyTelegram } from "@/lib/connect/telegram-inbox";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Inbox, LinkedIn and Telegram: comments on the Page posts we published in the
 * last 30 days (read live from LinkedIn), and Telegram messages the worker
 * collected. Replies go out as the Page or the bot.
 */
export async function GET() {
  return withWorkspace(async (ws) => {
    const [liConns, tgConns] = await Promise.all([
      prisma.socialConnection.findMany({ where: { workspaceId: ws, platform: "linkedin" }, select: { id: true, name: true, externalId: true, instagramAccountId: true } }),
      prisma.socialConnection.findMany({ where: { workspaceId: ws, platform: "telegram" }, select: { id: true, name: true, instagramAccountId: true } }),
    ]);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const published = liConns.length
      ? await prisma.scheduledPost.findMany({ where: { workspaceId: ws, status: "PUBLISHED", publishedAt: { gte: since } }, orderBy: { publishedAt: "desc" }, take: 60, select: { id: true, caption: true, publishedAt: true, externalPostIds: true } })
      : [];
    const linkedin = [];
    for (const c of liConns) {
      const posts = published.map((p) => ({ p, urn: ((p.externalPostIds ?? {}) as Record<string, string>)[c.id] })).filter((x) => typeof x.urn === "string" && x.urn.startsWith("urn:li:")).slice(0, 10);
      let error: string | null = null;
      const withComments = [];
      try {
        const token = await linkedinAccessToken(c.id);
        for (const { p, urn } of posts) {
          const comments = await linkedinComments(token, c.externalId, urn).catch((e) => { error = e instanceof Error ? e.message : "LinkedIn comments failed"; return []; });
          withComments.push({ postId: p.id, urn, caption: p.caption.slice(0, 160), publishedAt: p.publishedAt, comments });
        }
      } catch (e) { error = e instanceof Error ? e.message : "LinkedIn is not reachable"; }
      linkedin.push({ connectionId: c.id, page: c.name, client: c.instagramAccountId, posts: withComments, error });
    }
    const messages = tgConns.length
      ? await prisma.$queryRaw<{ id: bigint; connection_id: string; chat_id: string; chat_title: string; chat_type: string; message_id: bigint; reply_to: bigint | null; from_name: string; from_username: string; text: string; direction: string; sent_at: Date }[]>`
          SELECT id, connection_id, chat_id, chat_title, chat_type, message_id, reply_to, from_name, from_username, text, direction, sent_at FROM growth.telegram_messages
          WHERE workspace_id=${ws} AND sent_at > now() - interval '30 days' ORDER BY sent_at DESC LIMIT 200`
      : [];
    const status = tgConns.length
      ? await prisma.$queryRaw<{ connection_id: string; last_error: string; checked_at: Date }[]>`SELECT connection_id, last_error, checked_at FROM growth.telegram_offsets WHERE connection_id = ANY(${tgConns.map((c) => c.id)})`
      : [];
    return ok({
      linkedin,
      telegram: {
        connections: tgConns.map((c) => ({ id: c.id, name: c.name, client: c.instagramAccountId, error: status.find((s) => s.connection_id === c.id)?.last_error || null, checkedAt: status.find((s) => s.connection_id === c.id)?.checked_at ?? null })),
        messages: messages.map((m) => ({ ...m, id: Number(m.id), message_id: Number(m.message_id), reply_to: m.reply_to == null ? null : Number(m.reply_to) })),
      },
    });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const text = String(b?.text ?? "").trim();
    if (!text) return bad("Write the reply first.");
    if (b?.action === "linkedin") {
      const conn = await prisma.socialConnection.findFirst({ where: { id: String(b.connectionId ?? ""), workspaceId: ws, platform: "linkedin" } });
      const postUrn = String(b.postUrn ?? "");
      const parent = b.parent ? String(b.parent) : null;
      if (!conn || !/^urn:li:(share|ugcPost|activity):\d+$/.test(postUrn) || (parent && !/^urn:li:comment:\(urn:li:[a-zA-Z]+:\d+,\d+\)$/.test(parent))) return bad("Choose a comment to reply to.");
      await linkedinReply(await linkedinAccessToken(conn.id), conn.externalId, postUrn, text, parent);
      return ok({ sent: true });
    }
    if (b?.action === "telegram") {
      const id = Number(b.id);
      if (!Number.isSafeInteger(id) || id <= 0) return bad("Choose a message to reply to.");
      await replyTelegram(ws, id, text);
      return ok({ sent: true });
    }
    return bad("Unknown action");
  });
}
