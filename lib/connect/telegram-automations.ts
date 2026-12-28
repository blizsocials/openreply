import { prisma } from "@/lib/db/client";
import { replyTelegram } from "@/lib/connect/telegram-inbox";

type Incoming = { id: bigint; workspace_id: string; connection_id: string; chat_id: string; message_id: bigint; text: string };
type Rule = { id: string; keyword: string; reply_text: string };

/** A keyword or phrase must stand on its own, not occur inside another word. */
export function telegramKeywordMatches(message: string, keyword: string): boolean {
  const phrase = keyword.trim().replace(/\s+/g, " ");
  if (!phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "iu").test(message);
}

/** Run after polling. Rules only see private messages received after activation.
 * The unique delivery claim prevents concurrent workers from replying twice.
 * A failed or interrupted claim is held for review, not retried blindly.
 */
export async function processTelegramAutomations(): Promise<number> {
  const messages = await prisma.$queryRaw<Incoming[]>`
    SELECT m.id, m.workspace_id, m.connection_id, m.chat_id, m.message_id, m.text
    FROM growth.telegram_messages m
    WHERE m.direction='in' AND m.chat_type='private' AND m.text <> '[photo, sticker, voice note or file]'
      AND m.sent_at > now() - interval '24 hours'
      AND EXISTS (SELECT 1 FROM growth.telegram_automation_rules r
        WHERE r.workspace_id=m.workspace_id AND r.connection_id=m.connection_id AND r.active=true AND m.sent_at >= r.activated_at)
      AND NOT EXISTS (SELECT 1 FROM growth.telegram_automation_deliveries d
        WHERE d.connection_id=m.connection_id AND d.chat_id=m.chat_id AND d.message_id=m.message_id)
      AND NOT EXISTS (SELECT 1 FROM growth.telegram_messages reply
        WHERE reply.connection_id=m.connection_id AND reply.chat_id=m.chat_id
          AND reply.direction='out' AND reply.reply_to=m.message_id)
    ORDER BY m.sent_at ASC LIMIT 100`;
  let sent = 0;
  for (const message of messages) {
    const rules = await prisma.$queryRaw<Rule[]>`
      SELECT r.id, r.keyword, r.reply_text FROM growth.telegram_automation_rules r
      JOIN growth.telegram_messages m ON m.id=${message.id}
      WHERE r.workspace_id=${message.workspace_id} AND r.connection_id=${message.connection_id}
        AND r.active=true AND m.sent_at >= r.activated_at
      ORDER BY r.created_at ASC LIMIT 50`;
    const rule = rules.find((r) => telegramKeywordMatches(message.text, r.keyword));
    if (!rule) continue;
    const claimed = await prisma.$executeRaw`
      INSERT INTO growth.telegram_automation_deliveries (workspace_id,rule_id,connection_id,chat_id,message_id,status)
      VALUES (${message.workspace_id},${rule.id},${message.connection_id},${message.chat_id},${message.message_id},'processing')
      ON CONFLICT (connection_id,chat_id,message_id) DO NOTHING`;
    if (!claimed) continue;
    try {
      await replyTelegram(message.workspace_id, Number(message.id), rule.reply_text);
      await prisma.$executeRaw`UPDATE growth.telegram_automation_deliveries SET status='sent', completed_at=now() WHERE connection_id=${message.connection_id} AND chat_id=${message.chat_id} AND message_id=${message.message_id}`;
      sent++;
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 300) : "Delivery failed";
      await prisma.$executeRaw`UPDATE growth.telegram_automation_deliveries SET status='failed', error=${detail}, completed_at=now() WHERE connection_id=${message.connection_id} AND chat_id=${message.chat_id} AND message_id=${message.message_id}`;
    }
  }
  return sent;
}
