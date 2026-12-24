import { sendLeadToAcademy } from "@/lib/academy/intake";
import { prisma } from "@/lib/db/client";
import { createInstagramContext } from "@/lib/instagram/provider";
import { getConversations, getConversationMessages } from "@/lib/instagram/read-inbox";
import { sendDirectMessage } from "@/lib/instagram/send-messages";
import { upsertContact } from "@/lib/growth/contacts";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";
import { mercyDecide, type ChatLine } from "./brain";
import type { FollowUpStep } from "./playbook";

/*
 * Mercy, the DM sales agent. Every minute the worker reads the account's 50
 * most recent conversations in one request and answers any whose newest
 * message is from the customer and has not been answered yet.
 *
 * Instagram rules respected: replies only inside the 24 hour window after the
 * customer's last message; a human can always take over. When a team member
 * replies in a thread, Mercy steps back from that thread for 12 hours.
 *
 * The follow-up loop (sales manual): when a lead goes quiet, Mercy sends one
 * kind nudge while Instagram still allows it (about 20 hours after their last
 * message). After that the API may not send, so the day 3 value touch and the
 * day 7 close are written as drafts for the team to send from the Instagram
 * app. Any reply from them starts the loop again.
 */

const DAY = 24 * 3600_000;
const SETTLE_MS = 20_000; // let a customer finish a burst of messages before answering
const HUMAN_PAUSE_MS = 12 * 3600_000;
const HOUR = 3600_000;
const NUDGE_AFTER_MS = 20 * HOUR; // the manual says 24 hours; Instagram closes the window at 24
const DAY3_AFTER_MS = 3 * DAY;
const DAY7_AFTER_MS = 6 * DAY + 12 * HOUR; // drafted a little early so it can go out on day 7
const LOOP_STAGES = ["qualifying", "warm", "hot", "call_offered", "link_sent"];

/** Which follow-up (if any) is due for a quiet thread. Exported for tests. */
export function followUpDue(t: { stage: string; followUps: number; lastInboundAt: Date | null }, now: number): { step: FollowUpStep; auto: boolean; level: number } | null {
  if (!t.lastInboundAt || !LOOP_STAGES.includes(t.stage)) return null;
  const quiet = now - t.lastInboundAt.getTime();
  if (t.followUps < 1 && quiet >= NUDGE_AFTER_MS && quiet < DAY - HOUR) return { step: t.stage === "link_sent" ? "never_booked" : "nudge", auto: true, level: 1 };
  if (t.followUps < 2 && quiet >= DAY3_AFTER_MS && quiet < DAY7_AFTER_MS) return { step: "day3", auto: false, level: 2 };
  if (t.followUps < 3 && quiet >= DAY7_AFTER_MS && quiet < 7 * DAY) return { step: "day7", auto: false, level: 3 };
  return null;
}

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
    if (now - lastAt > 7 * DAY) continue; // too old even for the follow-up loop
    const other = c.participants?.data?.find((p) => p.id !== me);
    if (!other?.id) continue;
    stat.checked++;

    let thread = await prisma.dmAgentThread.findUnique({ where: { conversationId: c.id } });
    if (!thread) {
      thread = await prisma.dmAgentThread.create({ data: { workspaceId: agent.workspaceId, instagramAccountId: account.id, conversationId: c.id, userId: other.id, username: other.username ?? null } });
    }
    if (thread.pausedUntil && thread.pausedUntil.getTime() > now) { stat.skipped++; continue; }

    const inbound = last.from.id !== me;
    let due: ReturnType<typeof followUpDue> = null;
    if (inbound) {
      if (now - lastAt > DAY) continue; // outside Instagram's reply window
      if (now - lastAt < SETTLE_MS) continue; // they may still be typing
      if (await prisma.dmAgentTurn.findUnique({ where: { inboundMessageId: last.id } })) continue;
    } else {
      // Our message is the newest: a step of the follow-up loop may be due.
      due = followUpDue(thread, now);
      if (!due) continue;
      // Mercy sends the in-window nudge only after her own message; a teammate's message means they are handling it.
      if (due.auto && !thread.aiMessageIds.includes(last.id)) continue;
      if (await prisma.dmAgentTurn.findUnique({ where: { inboundMessageId: `fu${due.level}:${thread.lastInboundAt?.getTime()}` } })) continue;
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
    const key = inbound ? last.id : `fu${due!.level}:${thread.lastInboundAt?.getTime()}`;
    const kind = inbound ? "reply" : due!.auto ? "follow_up" : `follow_up_${due!.step}`;
    // Claim this message first so two workers can never answer it twice.
    try {
      await prisma.dmAgentTurn.create({ data: { workspaceId: agent.workspaceId, instagramAccountId: account.id, conversationId: c.id, inboundMessageId: key, inbound: inbound ? lines.filter((l) => l.from === "them").slice(-1)[0]?.text ?? "" : "", status: "PENDING", kind } });
    } catch { continue; }

    try {
      const d = await mercyDecide(
        { name: agent.name, handoffName: agent.handoffName, bookingUrl: agent.bookingUrl, extraKnowledge: agent.extraKnowledge },
        lines,
        { username: other.username ?? thread.username, knownName: thread.personName, summary: thread.summary, followUp: due?.step ?? null }
      );
      // Day 3 and day 7 follow-ups are outside Instagram's window: always a draft for the team.
      const canSend = inbound || due!.auto;
      let status = d.reply ? (agent.mode === "live" && canSend ? "SENT" : "DRAFT") : "SKIPPED";
      let sentId: string | null = null;
      if (d.reply && agent.mode === "live" && canSend) {
        const r = await sendDirectMessage({ context, instagramAccountId: account.instagramId, userId: other.id, message: d.reply });
        sentId = r?.message_id ?? null;
      }
      if (d.handoff && status === "SENT") status = "HANDOFF";
      await prisma.dmAgentTurn.update({ where: { inboundMessageId: key }, data: { reply: d.reply, status, stage: d.stage, latencyMs: Date.now() - Math.max(lastAt, 0), sentAt: sentId ? new Date() : null } });
      await prisma.dmAgentThread.update({
        where: { id: thread.id },
        data: {
          // A follow-up never moves the stage; only their replies do.
          stage: !inbound ? thread.stage : d.handoff ? "handoff" : d.stage,
          summary: (inbound && d.summary) || thread.summary,
          personName: d.personName ?? thread.personName,
          // A reply from them restarts the follow-up loop.
          ...(inbound ? { lastInboundAt: new Date(lastAt), followUps: 0 } : { followUps: due!.level }),
          ...(sentId ? { lastReplyAt: new Date(), aiMessageIds: { push: sentId } } : {}),
        },
      });
      if (sentId) { if (inbound) stat.answered++; else stat.followUps++; }
      else if (status === "DRAFT") stat.drafted++;
      if (status === "DRAFT" && !canSend) {
        const label = due!.step === "day3" ? "day 3 value touch" : "day 7 close";
        await prisma.inboxThreadState.upsert({
          where: { workspaceId_key: { workspaceId: agent.workspaceId, key: `ig:${c.id}` } },
          create: { workspaceId: agent.workspaceId, key: `ig:${c.id}`, followUp: true, note: `${agent.name} wrote the ${label}. Copy it from Automations, Mercy, Replies and send it from the Instagram app.` },
          update: { followUp: true, note: `${agent.name} wrote the ${label}. Copy it from Automations, Mercy, Replies and send it from the Instagram app.` },
        }).catch(() => null);
      }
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
