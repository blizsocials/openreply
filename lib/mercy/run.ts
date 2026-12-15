import { sendLeadToAcademy } from "@/lib/academy/intake";
import { prisma } from "@/lib/db/client";
import { createInstagramContext } from "@/lib/instagram/provider";
import { getConversations, getConversationMessages } from "@/lib/instagram/read-inbox";
import { sendDirectMessage } from "@/lib/instagram/send-messages";
import { upsertContact } from "@/lib/growth/contacts";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";
import { mercyDecide, type ChatLine } from "./brain";

/*
 * Mercy, the DM sales agent. Every minute the worker reads the account's 50
 * most recent conversations in one request and answers any whose newest
 * message is from the customer and has not been answered yet.
 *
 * Instagram rules respected: replies only inside the 24 hour window after the
 * customer's last message; a human can always take over. When a team member
 * replies in a thread, Mercy steps back from that thread for 12 hours.
 */

const DAY = 24 * 3600_000;
const SETTLE_MS = 20_000; // let a customer finish a burst of messages before answering
const HUMAN_PAUSE_MS = 12 * 3600_000;
const FOLLOW_UP_AFTER_MS = 4 * 3600_000;

export type MercyTickStat = { account: string; checked: number; answered: number; drafted: number; followUps: number; handoffs: number; skipped: number; errors: string[]; ms: number };

export async function runMercy(now = Date.now()): Promise<MercyTickStat[]> {
  const agents = await prisma.dmAgent.findMany({ where: { enabled: true } });
  const out: MercyTickStat[] = [];
  for (const agent of agents) out.push(await runAgent(agent, now).catch((e) => ({ account: agent.instagramAccountId, checked: 0, answered: 0, drafted: 0, followUps: 0, handoffs: 0, skipped: 0, errors: [e instanceof Error ? e.message : String(e)], ms: 0 })));
  return out;
}

type Agent = Awaited<ReturnType<typeof prisma.dmAgent.findMany>>[number];

async function runAgent(agent: Agent, now: number): Promise<MercyTickStat> {
  const t0 = Date.now();
  const stat: MercyTickStat = { account: agent.instagramAccountId, checked: 0, answered: 0, drafted: 0, followUps: 0, handoffs: 0, skipped: 0, errors: [], ms: 0 };
  const account = await prisma.instagramAccount.findUnique({ where: { id: agent.instagramAccountId } });
  if (!account) { stat.errors.push("Account not connected"); return stat; }
  stat.account = account.username;
  const context = await createInstagramContext(account);
  const convos = await getConversations({ context, igUserId: account.instagramId });
  const me = account.instagramId;

  for (const c of convos) {
    const last = c.messages?.data?.[0];
    if (!last?.id || !last.from?.id) continue;
    const lastAt = Date.parse(last.created_time ?? c.updated_time ?? "") || 0;
    if (now - lastAt > DAY) continue; // outside Instagram's reply window
    const other = c.participants?.data?.find((p) => p.id !== me);
    if (!other?.id) continue;
    stat.checked++;

    let thread = await prisma.dmAgentThread.findUnique({ where: { conversationId: c.id } });
    if (!thread) {
      thread = await prisma.dmAgentThread.create({ data: { workspaceId: agent.workspaceId, instagramAccountId: account.id, conversationId: c.id, userId: other.id, username: other.username ?? null } });
    }
    if (thread.pausedUntil && thread.pausedUntil.getTime() > now) { stat.skipped++; continue; }

    const inbound = last.from.id !== me;
    if (inbound) {
      if (now - lastAt < SETTLE_MS) continue; // they may still be typing
      if (await prisma.dmAgentTurn.findUnique({ where: { inboundMessageId: last.id } })) continue;
    } else {
      // Our message is the newest: only a single follow-up can be due.
      if (!thread.aiMessageIds.includes(last.id)) continue; // a person on the team wrote it
      if (thread.followUps > 0 || !thread.lastInboundAt || !["qualifying", "warm", "hot"].includes(thread.stage)) continue;
      if (now - lastAt < FOLLOW_UP_AFTER_MS || now - thread.lastInboundAt.getTime() > DAY - 3600_000) continue;
      if (await prisma.dmAgentTurn.findUnique({ where: { inboundMessageId: `fu:${last.id}` } })) continue;
    }

    // Read the thread (one request) and look for a teammate's reply since we last spoke.
    const msgs = (await getConversationMessages({ context, conversationId: c.id })).slice().sort((a, b) => (Date.parse(a.created_time ?? "") || 0) - (Date.parse(b.created_time ?? "") || 0));
    const humanAt = msgs.filter((m) => m.from?.id === me && !thread!.aiMessageIds.includes(m.id)).map((m) => Date.parse(m.created_time ?? "") || 0);
    const lastHuman = humanAt.length ? Math.max(...humanAt) : 0;
    if (lastHuman && now - lastHuman < HUMAN_PAUSE_MS && lastHuman > thread.createdAt.getTime() - 60_000) {
      await prisma.dmAgentThread.update({ where: { id: thread.id }, data: { pausedUntil: new Date(lastHuman + HUMAN_PAUSE_MS) } });
      stat.skipped++;
      continue;
    }
    const lines: ChatLine[] = msgs.filter((m) => m.message).map((m) => ({ from: m.from?.id === me ? "us" : "them", text: m.message ?? "", at: m.created_time }));
    if (inbound && !lines.length) lines.push({ from: "them", text: "[sent a photo, video, sticker or voice note]" });
    const key = inbound ? last.id : `fu:${last.id}`;
    // Claim this message first so two workers can never answer it twice.
    try {
      await prisma.dmAgentTurn.create({ data: { workspaceId: agent.workspaceId, instagramAccountId: account.id, conversationId: c.id, inboundMessageId: key, inbound: inbound ? lines.filter((l) => l.from === "them").slice(-1)[0]?.text ?? "" : "", status: "PENDING", kind: inbound ? "reply" : "follow_up" } });
    } catch { continue; }

    try {
      const d = await mercyDecide(
        { name: agent.name, handoffName: agent.handoffName, bookingUrl: agent.bookingUrl, extraKnowledge: agent.extraKnowledge },
        lines,
        { username: other.username ?? thread.username, knownName: thread.personName, summary: thread.summary, followUp: !inbound }
      );
      let status = d.reply ? (agent.mode === "live" ? "SENT" : "DRAFT") : "SKIPPED";
      let sentId: string | null = null;
      if (d.reply && agent.mode === "live") {
        const r = await sendDirectMessage({ context, instagramAccountId: account.instagramId, userId: other.id, message: d.reply });
        sentId = r?.message_id ?? null;
      }
      if (d.handoff && status === "SENT") status = "HANDOFF";
      await prisma.dmAgentTurn.update({ where: { inboundMessageId: key }, data: { reply: d.reply, status, stage: d.stage, latencyMs: Date.now() - Math.max(lastAt, 0), sentAt: sentId ? new Date() : null } });
      await prisma.dmAgentThread.update({
        where: { id: thread.id },
        data: {
          stage: d.handoff ? "handoff" : d.stage,
          summary: d.summary || thread.summary,
          personName: d.personName ?? thread.personName,
          ...(inbound ? { lastInboundAt: new Date(lastAt) } : { followUps: { increment: 1 } }),
          ...(sentId ? { lastReplyAt: new Date(), aiMessageIds: { push: sentId } } : {}),
        },
      });
      if (sentId) { if (inbound) stat.answered++; else stat.followUps++; }
      else if (status === "DRAFT") stat.drafted++;
      if (d.stage !== "not_a_lead") {
        await upsertContact({
          workspaceId: agent.workspaceId, instagramAccountId: account.id, instagramId: other.id, instagramUsername: other.username ?? thread.username ?? null,
          name: d.personName, email: d.email, phone: d.phone, source: "instagram_dm", tags: ["mercy", d.stage],
          activity: { kind: "dm_agent", summary: d.summary || `Mercy replied (${d.stage})` },
        }).catch(() => null);
      }
      if (d.handoff && thread.stage !== "handoff") {
        stat.handoffs++;
        await alertTeam(agent, account.username, other.username ?? thread.username ?? "someone", d.handoffReason, d.summary, c.id).catch(() => null);
      }
      // Every Instagram DM lead goes to the Academy Client Relations tracker once it is a real lead.
      if (d.handoff || d.phone || d.email || ["warm", "hot", "booked"].includes(d.stage)) {
        const handle = other.username ?? thread.username ?? null;
        await sendLeadToAcademy({
          channel: "instagram",
          name: d.personName ?? thread.personName ?? (handle ? `@${handle}` : null),
          phone: d.phone, email: d.email, handle, company: d.business,
          message: [d.summary, d.handoffReason ? `Handed over: ${d.handoffReason}` : "", handle ? `Instagram: @${handle}` : ""].filter(Boolean).join(". "),
          source: `Instagram DM @${account.username} (Mercy)`,
          ref: `ig:${c.id}`,
        }).catch(() => false);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      stat.errors.push(msg);
      // Remove the claim so the next minute tries this message again.
      await prisma.dmAgentTurn.delete({ where: { inboundMessageId: key } }).catch(() => null);
    }
  }
  stat.ms = Date.now() - t0;
  return stat;
}

async function alertTeam(agent: Agent, account: string, who: string, reason: string, summary: string, conversationId: string) {
  await prisma.inboxThreadState.upsert({
    where: { workspaceId_key: { workspaceId: agent.workspaceId, key: `ig:${conversationId}` } },
    create: { workspaceId: agent.workspaceId, key: `ig:${conversationId}`, priority: true, followUp: true, note: `${agent.name}: ${reason}. ${summary}`.slice(0, 500) },
    update: { priority: true, followUp: true, note: `${agent.name}: ${reason}. ${summary}`.slice(0, 500) },
  });
  const listed = agent.handoffEmails.split(",").map((s) => s.trim()).filter(Boolean);
  const to = listed.length ? listed : await workspaceEmails(agent.workspaceId);
  await sendEmail(to, `${agent.handoffName}: hot Instagram lead @${who} on @${account}`, `${agent.name} handed this conversation to ${agent.handoffName}.\n\nWhy: ${reason}\nSummary: ${summary}\n\nOpen the Inbox at https://automations.blizsocials.com/inbox to continue.`);
}
