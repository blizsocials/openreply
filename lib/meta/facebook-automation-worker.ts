import { prisma } from "@/lib/db/client";
import { decryptToken } from "@/lib/meta/oauth";
import { decodeFacebookLoginToken } from "@/lib/meta/facebook-login";
import { sendFacebookCommentPrivateReply, sendMessengerReply } from "@/lib/meta/facebook-inbox";
import { matchKeywords } from "@/lib/utils/keyword-matcher";

type Incoming = { id: bigint; workspace_id: string; page_id: string; kind: string; post_id: string | null; event_id: string; sender_id: string; message_text: string; created_at: Date };
type Rule = { id: string; instagram_account_id: string; post_id: string | null; keyword: string; reply_text: string };

/** Process Page events after webhook receipt. No automatic retry follows a
 * failed or uncertain send: Meta may have delivered it before a timeout. */
export async function processFacebookAutomations(): Promise<number> {
  if (process.env.FACEBOOK_AUTOMATIONS_ENABLED !== "true") return 0;
  const events = await prisma.$queryRaw<Incoming[]>`
    SELECT e.id,e.workspace_id,e.page_id,e.kind,e.post_id,e.event_id,e.sender_id,e.message_text,e.created_at
    FROM growth.facebook_automation_events e
    WHERE e.created_at > now() - interval '24 hours' AND e.processed_at IS NULL
      AND EXISTS (SELECT 1 FROM growth.facebook_automation_rules r WHERE r.workspace_id=e.workspace_id AND r.page_id=e.page_id AND r.kind=e.kind AND (r.post_id IS NULL OR r.post_id=e.post_id) AND r.active=true AND e.created_at >= r.activated_at)
      AND NOT EXISTS (SELECT 1 FROM growth.facebook_automation_deliveries d WHERE d.event_id=e.id)
    ORDER BY e.created_at ASC LIMIT 50`;
  let sent = 0;
  for (const event of events) {
    const rules = await prisma.$queryRaw<Rule[]>`
      SELECT r.id,r.instagram_account_id,r.post_id,r.keyword,r.reply_text
      FROM growth.facebook_automation_rules r
      WHERE r.workspace_id=${event.workspace_id} AND r.page_id=${event.page_id} AND r.kind=${event.kind}
        AND r.active=true AND ${event.created_at} >= r.activated_at
        AND (r.post_id IS NULL OR r.post_id=${event.post_id})
      ORDER BY r.created_at ASC LIMIT 50`;
    const rule = rules.find((r) => (!r.post_id || r.post_id === event.post_id) && matchKeywords(event.message_text, [r.keyword]).matched);
    if (!rule) {
      await prisma.$executeRaw`UPDATE growth.facebook_automation_events SET processed_at=now() WHERE id=${event.id} AND processed_at IS NULL`;
      continue;
    }
    const claimed = await prisma.$executeRaw`
      INSERT INTO growth.facebook_automation_deliveries (workspace_id,rule_id,event_id,status)
      VALUES (${event.workspace_id},${rule.id},${event.id},'processing')
      ON CONFLICT (event_id) DO NOTHING`;
    if (!claimed) continue;
    await prisma.$executeRaw`UPDATE growth.facebook_automation_events SET processed_at=now() WHERE id=${event.id} AND processed_at IS NULL`;
    try {
      const account = await prisma.instagramAccount.findFirst({ where: { id: rule.instagram_account_id, workspaceId: event.workspace_id, provider: "META" }, select: { accessToken: true } });
      if (!account) throw new Error("Page connection is missing");
      const composite = decryptToken(account.accessToken);
      if (decodeFacebookLoginToken(composite)?.page !== event.page_id) throw new Error("Page connection changed; refresh the rule");
      if (event.kind === "comment") await sendFacebookCommentPrivateReply(composite, event.event_id, rule.reply_text);
      else await sendMessengerReply(composite, event.sender_id, rule.reply_text);
      await prisma.$executeRaw`UPDATE growth.facebook_automation_deliveries SET status='sent', completed_at=now() WHERE event_id=${event.id}`;
      sent++;
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 300) : "Delivery failed";
      await prisma.$executeRaw`UPDATE growth.facebook_automation_deliveries SET status='failed', error=${detail}, completed_at=now() WHERE event_id=${event.id}`;
    }
  }
  return sent;
}
