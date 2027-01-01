import { prisma } from "@/lib/db/client";
import { telegramCall, telegramToken } from "@/lib/connect/telegram";

/**
 * Telegram incoming messages. Every minute the worker asks each connected bot
 * for new messages (getUpdates, so no webhook is needed) and keeps the ones
 * from groups and private chats. The bot sees every message in groups where it
 * is an admin, and direct messages from anyone who starts it.
 */

export type TgUser = { id: number; first_name?: string; last_name?: string; username?: string; is_bot?: boolean };
export type TgMessage = { new_chat_members?: TgUser[]; message_id: number; date: number; text?: string; caption?: string; chat: { id: number; title?: string; type: string; first_name?: string; last_name?: string; username?: string }; from?: TgUser; reply_to_message?: { message_id: number } };
export type TgUpdate = { update_id: number; callback_query?: { id: string; from: TgUser; data?: string; message?: TgMessage }; message?: TgMessage; edited_message?: TgMessage; channel_post?: TgMessage };

/** The parts of an update worth keeping (exported for tests). */
export function fromUpdate(u: TgUpdate): { chatId: string; chatTitle: string; chatType: string; messageId: number; replyTo: number | null; fromName: string; fromUsername: string; text: string; at: Date } | null {
  const m = u.message ?? u.edited_message;
  if (!m || m.from?.is_bot) return null;
  const text = (m.text ?? m.caption ?? "").trim() || "[photo, sticker, voice note or file]";
  const name = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ");
  const chatTitle = m.chat.title ?? [m.chat.first_name, m.chat.last_name].filter(Boolean).join(" ") ?? "";
  return { chatId: String(m.chat.id), chatTitle, chatType: m.chat.type, messageId: m.message_id, replyTo: m.reply_to_message?.message_id ?? null, fromName: name || m.from?.username || "Someone", fromUsername: m.from?.username ?? "", text: text.slice(0, 4096), at: new Date(m.date * 1000) };
}

/* The worker asks often (every few seconds when an automation is on), so what
   rarely changes is kept in memory and the database is written only when there
   is something new, or once a minute. */
type Bot = { token: string; id: string; workspaceId: string; connectionIds: string[] };
let bots: { at: number; list: Bot[] } = { at: 0, list: [] };
const offsets = new Map<string, { next: number; savedAt: number }>();
let polling = false;

async function botList(): Promise<Bot[]> {
  if (Date.now() - bots.at < 60_000) return bots.list;
  const conns = await prisma.socialConnection.findMany({ where: { platform: "telegram" }, select: { id: true, workspaceId: true } });
  // One bot can be connected to several chats: ask each bot once.
  const byToken = new Map<string, Bot>();
  for (const c of conns) {
    const token = await telegramToken(c.id).catch(() => null);
    if (!token) continue;
    const known = byToken.get(token);
    if (known) known.connectionIds.push(c.id);
    else byToken.set(token, { token, id: c.id, workspaceId: c.workspaceId, connectionIds: [c.id] });
  }
  bots = { at: Date.now(), list: [...byToken.values()] };
  return bots.list;
}

export async function pollTelegram(onUpdate?: (bot: Bot, u: TgUpdate) => Promise<void>): Promise<number> {
  if (polling) return 0;
  polling = true;
  let saved = 0;
  try {
    for (const bot of await botList()) {
      const known = offsets.get(bot.id);
      let next = known?.next;
      if (next === undefined) {
        const [off] = await prisma.$queryRaw<{ next_update: bigint }[]>`SELECT next_update FROM growth.telegram_offsets WHERE connection_id=${bot.id}`;
        next = Number(off?.next_update ?? 0);
      }
      try {
        const updates = await telegramCall<TgUpdate[]>(bot.token, "getUpdates", { offset: next, timeout: 0, limit: 100, allowed_updates: ["message", "edited_message", "callback_query"] });
        for (const u of updates) {
          const m = fromUpdate(u);
          if (m) saved += await prisma.$executeRaw`INSERT INTO growth.telegram_messages(workspace_id,connection_id,chat_id,chat_title,chat_type,message_id,reply_to,from_name,from_username,text,direction,sent_at)
            VALUES(${bot.workspaceId},${bot.id},${m.chatId},${m.chatTitle},${m.chatType},${m.messageId},${m.replyTo},${m.fromName},${m.fromUsername},${m.text},'in',${m.at})
            ON CONFLICT (connection_id, chat_id, message_id) DO UPDATE SET text=EXCLUDED.text`;
          if (onUpdate) await onUpdate(bot, u).catch((e) => console.error("[Telegram automations]", e instanceof Error ? e.message : e));
        }
        if (updates.length) next = Math.max(...updates.map((u) => u.update_id)) + 1;
        if (updates.length || !known || Date.now() - known.savedAt > 60_000) {
          await prisma.$executeRaw`INSERT INTO growth.telegram_offsets(connection_id,next_update,last_error,checked_at) VALUES(${bot.id},${next},'',now())
            ON CONFLICT (connection_id) DO UPDATE SET next_update=EXCLUDED.next_update, last_error='', checked_at=now()`;
          offsets.set(bot.id, { next, savedAt: Date.now() });
        }
      } catch (e) {
        // A bot with a webhook set elsewhere cannot be polled; say so on the page.
        const msg = e instanceof Error ? e.message.slice(0, 300) : "Telegram check failed";
        if (!known || Date.now() - known.savedAt > 60_000) {
          await prisma.$executeRaw`INSERT INTO growth.telegram_offsets(connection_id,last_error,checked_at) VALUES(${bot.id},${msg},now())
            ON CONFLICT (connection_id) DO UPDATE SET last_error=EXCLUDED.last_error, checked_at=now()`.catch(() => 0);
          offsets.set(bot.id, { next, savedAt: Date.now() });
        }
      }
    }
  } finally { polling = false; }
  return saved;
}

/** Reply in the chat, as a reply to their message, and keep a copy. */
export async function replyTelegram(workspaceId: string, messageRowId: number, text: string) {
  const [m] = await prisma.$queryRaw<{ connection_id: string; chat_id: string; chat_title: string; chat_type: string; message_id: bigint }[]>`
    SELECT connection_id, chat_id, chat_title, chat_type, message_id FROM growth.telegram_messages WHERE id=${messageRowId} AND workspace_id=${workspaceId}`;
  if (!m) throw new Error("That message is no longer available.");
  const token = await telegramToken(m.connection_id);
  const sent = await telegramCall<{ message_id: number; date: number }>(token, "sendMessage", { chat_id: Number(m.chat_id), text: text.slice(0, 4096), reply_parameters: { message_id: Number(m.message_id), allow_sending_without_reply: true } });
  await prisma.$executeRaw`INSERT INTO growth.telegram_messages(workspace_id,connection_id,chat_id,chat_title,chat_type,message_id,reply_to,from_name,text,direction,sent_at)
    VALUES(${workspaceId},${m.connection_id},${m.chat_id},${m.chat_title},${m.chat_type},${sent.message_id},${Number(m.message_id)},'Blizsocials',${text.slice(0, 4096)},'out',now())
    ON CONFLICT DO NOTHING`;
}
