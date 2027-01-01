import { prisma } from "@/lib/db/client";
import { decryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials Telegram connection. Telegram needs no app review: a client (or
 * we) creates a bot with @BotFather, adds it as an admin of their channel or
 * group, and we post and count members through the Bot API.
 */

const API = "https://api.telegram.org";

type TgResponse<T> = { ok: boolean; result?: T; description?: string };

export async function telegramCall<T>(token: string, method: string, params: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as TgResponse<T>;
  if (!res.ok || !data.ok || data.result === undefined) throw new Error(`Telegram: ${data.description ?? res.status}`);
  return data.result;
}

export type TelegramBot = { id: number; username?: string; first_name?: string };
export type TelegramChat = { id: number; title?: string; username?: string; type: string };

/** Check a bot token and a channel or group the bot has been added to. */
export async function verifyTelegram(token: string, chat: string) {
  const bot = await telegramCall<TelegramBot>(token, "getMe");
  const target = chat.trim().replace(/^https?:\/\/t\.me\//i, "@");
  const info = await telegramCall<TelegramChat>(token, "getChat", { chat_id: /^-?\d+$/.test(target) ? Number(target) : target.startsWith("@") ? target : `@${target}` });
  const me = await telegramCall<{ status: string; can_post_messages?: boolean }>(token, "getChatMember", { chat_id: info.id, user_id: bot.id });
  const canPost = info.type === "private" || me.status === "creator" || me.status === "administrator" ? info.type === "channel" ? me.can_post_messages !== false : true : me.status === "member";
  return { bot, chat: info, canPost };
}

export async function telegramMembers(token: string, chatId: string): Promise<number> {
  return telegramCall<number>(token, "getChatMemberCount", { chat_id: Number(chatId) });
}

export async function telegramToken(connectionId: string): Promise<string> {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || c.platform !== "telegram") throw new Error("Telegram channel is no longer connected");
  return decryptToken(c.accessToken);
}

/** Post words, or words with one or more images, to the channel or group. Returns the message id. */
export async function telegramPublish(token: string, chatId: string, text: string, imageUrls: string[] = [], beforePublic: (ref?: string) => Promise<void> = async () => {}): Promise<string> {
  const chat_id = Number(chatId);
  await beforePublic();
  if (imageUrls.length === 0) {
    const m = await telegramCall<{ message_id: number }>(token, "sendMessage", { chat_id, text: text.slice(0, 4096), disable_web_page_preview: false });
    return String(m.message_id);
  }
  const caption = text.slice(0, 1024);
  if (imageUrls.length === 1) {
    const m = await telegramCall<{ message_id: number }>(token, "sendPhoto", { chat_id, photo: imageUrls[0], caption });
    return String(m.message_id);
  }
  const media = imageUrls.slice(0, 10).map((u, i) => ({ type: "photo", media: u, ...(i === 0 ? { caption } : {}) }));
  const m = await telegramCall<Array<{ message_id: number }>>(token, "sendMediaGroup", { chat_id, media });
  return String(m[0]?.message_id ?? "");
}
