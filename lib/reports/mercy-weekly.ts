import { prisma } from "@/lib/db/client";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";

export type MercyWeek = {
  account: string;
  from: Date;
  to: Date;
  repliesSent: number;
  followUpsSent: number;
  drafts: number;
  failed: number;
  conversations: number;
  medianSeconds: number | null;
  slowestSeconds: number | null;
  underFiveMinutes: number;
  timed: number;
  handedToLoveth: number;
  callsBooked: number;
  handoffName: string;
};

/** Mercy's numbers for one Instagram account over [from, to). Reply speed is customer message to reply sent. */
export async function mercyWeek(agent: { workspaceId: string; instagramAccountId: string; handoffName: string }, from: Date, to: Date): Promise<MercyWeek> {
  const where = { workspaceId: agent.workspaceId, instagramAccountId: agent.instagramAccountId, createdAt: { gte: from, lt: to } };
  const [turns, account, booked] = await Promise.all([
    prisma.dmAgentTurn.findMany({ where, select: { status: true, kind: true, latencyMs: true, conversationId: true } }),
    prisma.instagramAccount.findUnique({ where: { id: agent.instagramAccountId }, select: { username: true } }),
    prisma.dmAgentThread.count({ where: { instagramAccountId: agent.instagramAccountId, stage: "booked", updatedAt: { gte: from, lt: to } } }),
  ]);
  const sent = turns.filter((t) => t.status === "SENT" || t.status === "HANDOFF");
  const replies = sent.filter((t) => t.kind !== "follow_up");
  const times = replies.map((t) => t.latencyMs).filter((v): v is number => typeof v === "number" && v >= 0).sort((a, b) => a - b);
  const median = times.length ? times[Math.floor((times.length - 1) / 2)] : null;
  return {
    account: account?.username ?? "",
    from,
    to,
    repliesSent: replies.length,
    followUpsSent: sent.length - replies.length,
    drafts: turns.filter((t) => t.status === "DRAFT").length,
    failed: turns.filter((t) => t.status === "FAILED").length,
    conversations: new Set(turns.map((t) => t.conversationId)).size,
    medianSeconds: median == null ? null : Math.round(median / 1000),
    slowestSeconds: times.length ? Math.round(times[times.length - 1] / 1000) : null,
    underFiveMinutes: times.filter((v) => v <= 5 * 60_000).length,
    timed: times.length,
    handedToLoveth: new Set(turns.filter((t) => t.status === "HANDOFF").map((t) => t.conversationId)).size,
    callsBooked: booked,
    handoffName: agent.handoffName,
  };
}

const secs = (s: number | null) => (s == null ? "no replies yet" : s < 90 ? `${s} seconds` : `${Math.round(s / 6) / 10} minutes`);

export function mercyWeekText(w: MercyWeek) {
  const pct = w.timed ? Math.round((w.underFiveMinutes / w.timed) * 100) : null;
  const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
  return [
    `Mercy on @${w.account}, ${day(w.from)} to ${day(new Date(w.to.getTime() - 1))}`,
    ``,
    `Replies sent: ${w.repliesSent} across ${w.conversations} conversations, plus ${w.followUpsSent} follow-ups.`,
    `Reply speed: half went out within ${secs(w.medianSeconds)}, and the slowest took ${secs(w.slowestSeconds)}.`,
    `Under 5 minutes: ${w.underFiveMinutes} of ${w.timed}${pct == null ? "" : ` (${pct}%)`}.`,
    `Leads handed to ${w.handoffName}: ${w.handedToLoveth}.`,
    `Calls booked: ${w.callsBooked}. This counts chats Mercy marked as booked or ready to pay; confirm against the Calendly bookings.`,
    w.failed ? `Replies that failed to send: ${w.failed}. These are retried the next minute; check the Replies tab if this number grows.` : ``,
    w.drafts ? `Drafts waiting for approval: ${w.drafts}.` : ``,
    ``,
    `Full detail: https://automations.blizsocials.com/mercy`,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
}

/** Email last week's Mercy numbers (Monday to Monday, Lagos time) for every enabled agent. */
export async function sendMercyWeeklyReports(now = new Date()) {
  const lagos = new Date(now.getTime() + 60 * 60_000);
  const daysSinceMonday = (lagos.getUTCDay() + 6) % 7;
  const to = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate() - daysSinceMonday) - 60 * 60_000);
  const from = new Date(to.getTime() - 7 * 86_400_000);
  const agents = await prisma.dmAgent.findMany({ where: { enabled: true } });
  let sent = 0;
  for (const a of agents) {
    const w = await mercyWeek(a, from, to);
    const extra = a.handoffEmails.split(",").map((s) => s.trim()).filter(Boolean);
    const to_ = [...new Set([...(await workspaceEmails(a.workspaceId)), ...extra])];
    await sendEmail(to_, `Mercy weekly report: @${w.account}`, mercyWeekText(w));
    sent += 1;
  }
  return sent;
}
