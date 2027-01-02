import { sendLeadToAcademy } from "@/lib/academy/intake";
import { prisma } from "@/lib/db/client";
import { createInstagramContext } from "@/lib/instagram/provider";
import { getConversations, getConversationMessages } from "@/lib/instagram/read-inbox";
import { sendDirectMessage } from "@/lib/instagram/send-messages";
import { upsertContact } from "@/lib/growth/contacts";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";
import { onceADay } from "@/lib/growth/once";
import { holdingReply, MERCY_PAGE, mercyDecide, type ChatLine } from "./brain";
import type { InstagramMessage } from "@/lib/meta/client";
import type { FollowUpStep } from "./playbook";

/*
 * Mercy, the DM sales agent. Every 30 seconds the worker reads the account's 50
 * most recent conversations in one request and answers any whose newest
 * message is from the customer and has not been answered yet.
 *
 * Instagram rules respected: replies only inside the 24 hour window after the
 * customer's last message; a human can always take over. When a team member
 * is replying, Mercy steps back, and only carries on if they leave the
 * customer waiting ten minutes. Instagram's own instant replies do not count
 * as an answer. A reply that fails is kept with its reason, tried again, and
 * after three minutes the customer gets a holding line and the team an email.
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
const TEAM_FIRST_MS = 10 * 60_000; // the sales manual: nobody waits more than ten minutes
const HOLD_AFTER_MS = 3 * 60_000; // after this long without an answer, a true holding line goes out
const INSTANT_MS = 8_000; // Instagram's own instant replies land within seconds of the customer
const NO_WORDS = "[sent a photo, video, sticker or voice note]";
/** Pages of ours that are not connected here, so Mercy never sells to them. */
const OUR_PAGES = ["blizstudio.create"];
const HOUR = 3600_000;
const NUDGE_AFTER_MS = 20 * HOUR; // the manual says 24 hours; Instagram closes the window at 24
const DAY3_AFTER_MS = 3 * DAY;
const DAY7_AFTER_MS = 6 * DAY + 12 * HOUR; // drafted a little early so it can go out on day 7
const LOOP_STAGES = ["qualifying", "warm", "hot", "call_offered", "link_sent"];

type Msg = InstagramMessage;
const time = (m: Msg) => Date.parse(m.created_time ?? "") || 0;
/** Messages of ours already looked at, so an answered chat is read once and not every round. */
const looked = new Set<string>();

/** Did Instagram send this by itself? Ours, not Mercy's, and within seconds of the customer's message. `msgs` oldest first. */
function instant(msgs: Msg[], i: number, me: string, mine: string[]): boolean {
  const m = msgs[i], prev = msgs[i - 1];
  return m.from?.id === me && !mine.includes(m.id) && !!prev && prev.from?.id !== me && time(m) - time(prev) <= INSTANT_MS;
}
/** When a teammate last wrote, leaving out Mercy and Instagram's instant replies. 0 when nobody has. */
export function lastHumanAt(msgs: Msg[], me: string, mine: string[]): number {
  return msgs.reduce((t, m, i) => (m.from?.id === me && !mine.includes(m.id) && !instant(msgs, i, me, mine) ? Math.max(t, time(m)) : t), 0);
}
/** The customer's newest message, when nobody has truly answered it. `held` is one Mercy only sent a holding line for. */
export function stillOpen(msgs: Msg[], me: string, mine: string[], held: string | null): Msg | null {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.from?.id !== me) return m;
    if (instant(msgs, i, me, mine)) continue;
    if (held && mine.includes(m.id) && msgs.slice(0, i).reverse().find((x) => x.from?.id !== me)?.id === held) continue;
    return null;
  }
  return null;
}
/** A reply that failed, or was cut off by a restart, is tried again: every round at first, then every ten minutes. */
export function canRetry(t: { status: string; createdAt: Date }, askAt: number, now: number): boolean {
  const since = now - t.createdAt.getTime();
  if (t.status === "PENDING") return since > 3 * 60_000;
  return t.status === "FAILED" && since > (now - askAt < 10 * 60_000 ? 25_000 : 10 * 60_000);
}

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
  if (account.username.toLowerCase() !== MERCY_PAGE) { stat.errors.push("Mercy only answers for Blizsocials"); return stat; }
  const context = await createInstagramContext(account);
  const convos = await getConversations({ context, igUserId: account.instagramId });
  const me = account.instagramId;

  const own = new Set((await prisma.instagramAccount.findMany({ where: { workspaceId: agent.workspaceId }, select: { username: true } })).map((a) => a.username.toLowerCase()).concat(OUR_PAGES));

  for (const c of convos) {
    const last = c.messages?.data?.[0];
    if (!last?.id || !last.from?.id) continue;
    const lastAt = Date.parse(last.created_time ?? c.updated_time ?? "") || 0;
    if (now - lastAt > 7 * DAY) continue; // too old even for the follow-up loop
    const other = c.participants?.data?.find((p) => p.id !== me);
    if (!other?.id || own.has((other.username ?? "").toLowerCase())) continue; // our own pages talking to each other
    stat.checked++;

    let thread = await prisma.dmAgentThread.findUnique({ where: { conversationId: c.id } });
    if (!thread) {
      thread = await prisma.dmAgentThread.create({ data: { workspaceId: agent.workspaceId, instagramAccountId: account.id, conversationId: c.id, userId: other.id, username: other.username ?? null } });
    }

    let inbound = last.from.id !== me, ask = last, askAt = lastAt;
    let due: ReturnType<typeof followUpDue> = null;
    let msgs: Msg[] | null = null;
    const read = async () => (msgs ??= (await getConversationMessages({ context, conversationId: c.id })).slice().sort((a, b) => time(a) - time(b)));
    if (!inbound && now - lastAt < DAY) {
      // Ours is the newest, but that only counts as an answer if a person or Mercy really answered.
      // Instagram's own instant reply, or Mercy's holding line, does not.
      const held = await prisma.dmAgentTurn.findFirst({ where: { conversationId: c.id, status: "FAILED", kind: "reply", createdAt: { gt: new Date(now - DAY) } }, orderBy: { createdAt: "desc" } });
      if (held || (!thread.aiMessageIds.includes(last.id) && !looked.has(last.id))) {
        looked.add(last.id);
        const open = stillOpen(await read(), me, thread.aiMessageIds, held?.inboundMessageId ?? null);
        if (open) { inbound = true; ask = open; askAt = time(open); }
      }
    }
    if (inbound) {
      if (now - askAt > DAY - 5 * 60_000) continue; // outside Instagram's reply window
      if (now - askAt < SETTLE_MS) continue; // they may still be typing
    } else {
      // Our message is the newest: a step of the follow-up loop may be due.
      due = followUpDue(thread, now);
      if (!due) continue;
      // Mercy sends the in-window nudge only after her own message; a teammate's message means they are handling it.
      if (due.auto && !thread.aiMessageIds.includes(last.id)) continue;
    }
    const key = inbound ? ask.id : `fu${due!.level}:${thread.lastInboundAt?.getTime()}`;
    const before = await prisma.dmAgentTurn.findUnique({ where: { inboundMessageId: key } });
    if (before && !canRetry(before, askAt, now)) continue;

    // Read the thread (one request) and see whether a teammate is in the conversation.
    const all = await read();
    const human = lastHumanAt(all, me, thread.aiMessageIds);
    // A teammate who is talking goes first. When they leave a customer waiting ten minutes, Mercy carries on.
    if (inbound && human && now - human < HUMAN_PAUSE_MS && now - askAt < TEAM_FIRST_MS) { stat.skipped++; continue; }
    if (!inbound && human && now - human < HUMAN_PAUSE_MS) { stat.skipped++; continue; }
    const lines: ChatLine[] = all.filter((m) => m.message).map((m) => ({ from: m.from?.id === me ? "us" : "them", text: m.message ?? "", at: m.created_time }));
    const wordless = inbound && !ask.message;
    // A shared post or a picture with no words, inside a chat Mercy is not part of, is nothing to answer.
    if (wordless && !lines.some((l) => l.from === "them")) { await prisma.dmAgentTurn.upsert({ where: { inboundMessageId: key }, create: { workspaceId: agent.workspaceId, instagramAccountId: account.id, conversationId: c.id, inboundMessageId: key, inbound: NO_WORDS, status: "SKIPPED", kind: "reply" }, update: { status: "SKIPPED" } }); stat.skipped++; continue; }
    if (wordless) lines.push({ from: "them", text: NO_WORDS });
    const kind = inbound ? "reply" : due!.auto ? "follow_up" : `follow_up_${due!.step}`;
    const said = inbound ? ask.message || NO_WORDS : "";
    // Claim this message first so two workers can never answer it twice.
    try {
      if (before) { const won = await prisma.dmAgentTurn.updateMany({ where: { id: before.id, status: before.status, createdAt: before.createdAt }, data: { status: "PENDING", createdAt: new Date(now) } }); if (!won.count) continue; }
      else await prisma.dmAgentTurn.create({ data: { workspaceId: agent.workspaceId, instagramAccountId: account.id, conversationId: c.id, inboundMessageId: key, inbound: said, status: "PENDING", kind, createdAt: new Date(now) } });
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
      await prisma.dmAgentTurn.update({ where: { inboundMessageId: key }, data: { reply: d.reply, status, stage: d.stage, error: null, latencyMs: Date.now() - askAt, sentAt: sentId ? new Date() : null } });
      await prisma.dmAgentThread.update({
        where: { id: thread.id },
        data: {
          // A follow-up never moves the stage; only their replies do.
          stage: !inbound ? thread.stage : d.handoff ? "handoff" : d.stage,
          summary: (inbound && d.summary) || thread.summary,
          personName: d.personName ?? thread.personName,
          // A reply from them restarts the follow-up loop.
          ...(inbound ? { lastInboundAt: new Date(askAt), followUps: 0, pausedUntil: null } : { followUps: due!.level }),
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
      } else if (d.stage === "booked" && thread.stage !== "booked") {
        // The booking page sends no reminders, and a DM cannot start itself the next day. A person has to.
        await alertTeam(agent, account.username, other.username ?? thread.username ?? "someone", "They say they have booked. Check the booking and their answers, then remind them the day before and one hour before", `They wrote: "${said.slice(0, 200)}". ${d.summary}`, c.id).catch(() => null);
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
      // Kept, with the reason, so the next round tries again and the team can see it.
      await prisma.dmAgentTurn.update({ where: { inboundMessageId: key }, data: { status: "FAILED", error: msg.slice(0, 300) } }).catch(() => null);
      if (inbound && now - askAt > HOLD_AFTER_MS) await hold(agent, account.username, { context, igId: account.instagramId, userId: other.id, who: other.username ?? thread.username ?? "someone", conversationId: c.id, thread, lines, said, key, why: msg }).catch((x) => stat.errors.push(`holding line: ${x instanceof Error ? x.message : x}`));
    }
  }
  stat.ms = Date.now() - t0;
  return stat;
}

/** The AI has kept a customer waiting: say something true once, and tell the team straight away. */
async function hold(agent: Agent, account: string, o: { context: Awaited<ReturnType<typeof createInstagramContext>>; igId: string; userId: string; who: string; conversationId: string; thread: { id: string; aiMessageIds: string[] }; lines: ChatLine[]; said: string; key: string; why: string }) {
  await onceADay(`mercy-stuck:${o.key}`, () => alertTeam(agent, account, o.who, "I could not answer this one, please take it", `They wrote: "${o.said.slice(0, 300)}". What went wrong: ${o.why}`, o.conversationId));
  // Once in a conversation, and only while nobody from our side has spoken in it.
  if (agent.mode !== "live" || o.thread.aiMessageIds.length || o.lines.some((l) => l.from === "us")) return;
  const text = holdingReply(agent.name, o.said);
  if (!text) return;
  const r = await sendDirectMessage({ context: o.context, instagramAccountId: o.igId, userId: o.userId, message: text });
  if (r?.message_id) await prisma.dmAgentThread.update({ where: { id: o.thread.id }, data: { lastReplyAt: new Date(), aiMessageIds: { push: r.message_id } } });
}

async function alertTeam(agent: Agent, account: string, who: string, reason: string, summary: string, conversationId: string) {
  await prisma.inboxThreadState.upsert({
    where: { workspaceId_key: { workspaceId: agent.workspaceId, key: `ig:${conversationId}` } },
    create: { workspaceId: agent.workspaceId, key: `ig:${conversationId}`, priority: true, followUp: true, note: `${agent.name}: ${reason}. ${summary}`.slice(0, 500) },
    update: { priority: true, followUp: true, note: `${agent.name}: ${reason}. ${summary}`.slice(0, 500) },
  });
  const listed = agent.handoffEmails.split(",").map((s) => s.trim()).filter(Boolean);
  const to = listed.length ? listed : await workspaceEmails(agent.workspaceId);
  await sendEmail(to, `${agent.handoffName}: Instagram lead @${who} on @${account}`, `${agent.name} handed this conversation to ${agent.handoffName}.\n\nWhy: ${reason}\nSummary: ${summary}\n\nOpen the Inbox at https://automations.blizsocials.com/inbox to continue.`);
}
