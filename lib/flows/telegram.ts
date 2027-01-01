import { prisma } from "@/lib/db/client";
import { telegramCall, telegramToken } from "@/lib/connect/telegram";
import { pollTelegram, type TgUpdate } from "@/lib/connect/telegram-inbox";
import type { Out } from "@/lib/flows/decide";
import { runEvent } from "@/lib/flows/run";
import { liveFlows, type LiveFlow } from "@/lib/flows/store";

type Bot = { token: string; id: string; workspaceId: string; connectionIds: string[] };
let live: { at: number; flows: LiveFlow[] } = { at: 0, flows: [] };
async function liveTelegram() {
  if (Date.now() - live.at > 30_000) live = { at: Date.now(), flows: await liveFlows("telegram") };
  return live.flows;
}

/** The message in Telegram's own shape: buttons under the text, files as files. */
export async function sendTelegramAuto(token: string, bot: { id: string; workspaceId: string }, chatId: number, out: Out) {
  const rows = [
    ...(out.link ? [[{ text: out.link.label, url: out.link.url }]] : []),
    ...(out.buttons ?? []).map((b) => [{ text: b.label, callback_data: b.id.slice(0, 60) }]),
  ];
  const sent = await telegramCall<{ message_id: number }>(token, "sendMessage", { chat_id: chatId, text: out.text.slice(0, 4096), ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}) });
  await prisma.$executeRaw`INSERT INTO growth.telegram_messages(workspace_id,connection_id,chat_id,chat_type,message_id,from_name,text,direction,sent_at)
    VALUES(${bot.workspaceId},${bot.id},${String(chatId)},'private',${sent.message_id},'Automation',${out.text.slice(0, 4096)},'out',now()) ON CONFLICT DO NOTHING`;
  if (out.file) await telegramCall(token, "sendDocument", { chat_id: chatId, document: out.file.url });
}

async function onUpdate(bot: Bot, u: TgUpdate) {
  const flows = (await liveTelegram()).filter((f) => bot.connectionIds.includes(f.targetId));
  const q = u.callback_query;
  if (q) await telegramCall(bot.token, "answerCallbackQuery", { callback_query_id: q.id }).catch(() => null); // stops the button spinning
  if (!flows.length) return;
  const m = q?.message ?? u.message;
  const from = q?.from ?? u.message?.from;
  if (!m || !from || from.is_bot) return;
  const name = from.first_name ?? from.username ?? "";

  const joined = u.message?.new_chat_members?.filter((x) => !x.is_bot) ?? [];
  for (const j of joined) {
    await runEvent("telegram", "", { id: `join:${m.chat.id}:${j.id}:${m.message_id}`, kind: "join", text: "", person: `${m.chat.id}:${j.id}`, name: j.first_name, at: new Date(m.date * 1000) }, { privateAllowed: true, sendPrivate: (out) => sendTelegramAuto(bot.token, bot, m.chat.id, out) }, flows.filter((f) => f.config.trigger.kind === "join"));
  }
  if (joined.length || m.chat.type !== "private") return;

  const person = String(from.id);
  if (q?.data === "remind_yes" || q?.data === "remind_no" || /^\/stop\b/i.test(u.message?.text ?? "")) {
    const yes = q?.data === "remind_yes";
    await prisma.$executeRaw`UPDATE growth.auto_sessions SET reminder=${yes} WHERE person=${person} AND flow_id = ANY(${flows.map((f) => f.id)})`;
    await sendTelegramAuto(bot.token, bot, m.chat.id, { text: yes ? "Done. Send /stop any time and the reminders end." : "No problem, no reminders." });
    return;
  }
  const text = (q ? "" : u.message?.text ?? "").trim();
  if (!q && !text) return;
  const start = /^\/start\b/i.test(text);
  const chosen = q?.data ?? null;
  const label = chosen ? flows.flatMap((f) => f.config.message.buttons).find((b) => b.id === chosen)?.label ?? "" : text;
  const answered = await runEvent("telegram", "", { id: q ? `tap:${q.id}` : `msg:${m.chat.id}:${m.message_id}`, kind: start ? "start" : "message", text: label, person, name, buttonId: chosen, at: q ? new Date() : new Date(m.date * 1000) }, {
    privateAllowed: true,
    personTalking: async () => {
      const [r] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM growth.telegram_messages WHERE connection_id=${bot.id} AND chat_id=${String(m.chat.id)} AND direction='out' AND from_name='Blizsocials' AND sent_at > now() - interval '12 hours'`;
      return !start && (r?.n ?? 0) > 0;
    },
    sendPrivate: (out) => sendTelegramAuto(bot.token, bot, m.chat.id, out),
  }, flows.filter((f) => f.config.trigger.kind !== "join"));
  // Offer the weekly reminder once, right after the first answer.
  if (answered && start) {
    const f = flows.find((x) => x.config.trigger.kind === "start" && x.config.reminder.on && x.config.reminder.text);
    if (f) await sendTelegramAuto(bot.token, bot, m.chat.id, { text: "Would you like a short reminder from us every week?", buttons: [{ id: "remind_yes", label: "Yes, remind me" }, { id: "remind_no", label: "No, thank you" }] });
  }
}

/** Every few seconds, only while an automation is on. */
export async function telegramFast() {
  if ((await liveTelegram()).length) await pollTelegram(onUpdate);
}
/** Once a minute for the inbox, and as a safety net for automations. */
export const telegramMinute = () => pollTelegram(onUpdate);

export async function sendTelegramTo(connectionId: string, person: string, out: Out) {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId }, select: { id: true, workspaceId: true } });
  if (!c) throw new Error("Telegram bot is no longer connected");
  await sendTelegramAuto(await telegramToken(connectionId), c, Number(person), out);
}
