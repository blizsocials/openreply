import { reportRecipients } from "@/lib/reports/client-monthly";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { createClientReportToken } from "@/lib/dashboard/client-link";
import { renderEmail } from "@/lib/growth/email-render";
import { APP_URL } from "@/lib/growth/email";
import { sendEmail } from "@/lib/notify/email";

/**
 * Blizsocials client portal: one private link per client with their numbers,
 * posts waiting for approval, new leads and monthly reports, plus a weekly
 * summary email.
 */

export const newPortalToken = () => randomBytes(18).toString("base64url");

const D = 86400000;
const monthKey = (d: Date) => d.toISOString().slice(0, 7);

export async function portalData(token: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link || !link.enabled) return null;
  const acct = await prisma.instagramAccount.findUnique({ where: { id: link.instagramAccountId }, select: { id: true, username: true, name: true, workspaceId: true } });
  if (!acct) return null;
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * D);
  const [followersNow, followersThen, reach30, reachPrev, posts, approvals, leads30, recentLeads, dms30, emailCamps] = await Promise.all([
    prisma.followerSnapshot.findFirst({ where: { instagramAccountId: acct.id }, orderBy: { date: "desc" } }),
    prisma.followerSnapshot.findFirst({ where: { instagramAccountId: acct.id, date: { lte: since30 } }, orderBy: { date: "desc" } }),
    prisma.accountDailyReach.aggregate({ where: { instagramAccountId: acct.id, date: { gte: since30 } }, _sum: { reach: true } }),
    prisma.accountDailyReach.aggregate({ where: { instagramAccountId: acct.id, date: { gte: new Date(now.getTime() - 60 * D), lt: since30 } }, _sum: { reach: true } }),
    prisma.scheduledPost.findMany({ where: { instagramAccountId: acct.id, OR: [{ status: "SCHEDULED", scheduledAt: { gte: new Date(now.getTime() - 3600000) } }, { status: "PUBLISHED", publishedAt: { gte: new Date(now.getTime() - 14 * D) } }] }, orderBy: { scheduledAt: "asc" }, take: 60 }),
    prisma.postApproval.findMany({ where: { workspaceId: acct.workspaceId } }),
    prisma.contact.count({ where: { workspaceId: acct.workspaceId, instagramAccountId: acct.id, createdAt: { gte: since30 } } }),
    prisma.contact.findMany({ where: { workspaceId: acct.workspaceId, instagramAccountId: acct.id }, orderBy: { createdAt: "desc" }, take: 12, select: { name: true, instagramUsername: true, source: true, createdAt: true, email: true, phone: true } }),
    prisma.dmLog.count({ where: { instagramAccountId: acct.id, status: "SENT", createdAt: { gte: since30 } } }),
    prisma.emailCampaign.findMany({ where: { instagramAccountId: acct.id, sent: { gt: 0 } }, orderBy: { createdAt: "desc" }, take: 6, select: { name: true, subject: true, sent: true, opens: true, clicks: true, sentAt: true } }),
  ]);
  const byPost = new Map(approvals.map((a) => [a.scheduledPostId, a]));
  const rewards = await prisma.$queryRaw<{ title: string; status: string; entries: number; leads: number; won: number; redeemed: number; revenue: number }[]>`
    SELECT c.title, CASE WHEN p.campaign_id IS NULL THEN 'not live yet' ELSE 'live' END AS status,
      count(e.id) FILTER (WHERE e.state<>'advocate' AND e.dedupe_key NOT LIKE 'reward:%')::int AS entries,
      count(e.id) FILTER (WHERE e.dedupe_key NOT LIKE 'reward:%' AND (e.phone IS NOT NULL OR e.email NOT LIKE 'tel:%'))::int AS leads,
      count(e.id) FILTER (WHERE e.state IN ('issued','redeemed'))::int AS won,
      count(e.id) FILTER (WHERE e.state='redeemed')::int AS redeemed,
      coalesce(sum(e.purchase_total) FILTER (WHERE e.state IN ('redeemed','confirmed','counted')),0)::float8 AS revenue
    FROM rewards.campaigns c JOIN rewards.clients cl ON cl.id=c.client_id
    LEFT JOIN rewards.publications p ON p.campaign_id=c.id
    LEFT JOIN rewards.entries e ON e.campaign_id=c.id AND e.created_at>=${since30}
    WHERE cl.instagram_account_id=${acct.id} AND c.title !~ '^QA( |$)'
    GROUP BY c.id, c.title, p.campaign_id ORDER BY entries DESC LIMIT 6`.catch(() => []);
  const [plan] = await prisma.$queryRaw<{ id: string; week_of: Date; posts: { day: string; date: string; format: string; hook: string; caption: string; visual: string }[]; client_status: string | null; client_note: string | null }[]>`
    SELECT id, week_of, posts, client_status, client_note FROM growth.plans WHERE instagram_account_id=${acct.id} AND week_of >= (now() AT TIME ZONE 'Africa/Lagos')::date - 6
    ORDER BY created_at DESC LIMIT 1`.catch(() => []);
  const months = [0, 1, 2].map((i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    return { month: monthKey(d), label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }), url: `/client-report/${createClientReportToken(acct.id, monthKey(d)).token}` };
  });
  return {
    link: { clientName: link.clientName, weeklyEmailTo: link.weeklyEmailTo },
    account: { username: acct.username, name: acct.name },
    numbers: {
      followers: followersNow?.followersCount ?? null,
      followerGrowth: followersNow && followersThen ? followersNow.followersCount - followersThen.followersCount : null,
      reach30: reach30._sum.reach ?? null,
      reachPrev: reachPrev._sum.reach ?? null,
      leads30, dms30,
    },
    posts: posts.map((p) => {
      const a = byPost.get(p.id);
      return { id: p.id, caption: p.caption, when: p.scheduledAt, status: p.status, kind: p.mediaKind, media: p.mediaAssetIds.slice(0, 4).map((m) => `/api/media/${m}`), videoUrl: p.videoUrl, permalink: p.permalink, platforms: p.platforms, approval: a ? { status: a.status, note: a.note, decidedAt: a.decidedAt } : null };
    }),
    leads: recentLeads.map((l) => ({ name: l.name || (l.instagramUsername ? `@${l.instagramUsername}` : "New contact"), source: l.source, at: l.createdAt, hasEmail: !!l.email, hasPhone: !!l.phone })),
    email: emailCamps,
    rewards,
    plan: plan ?? null,
    months,
  };
}
export type PortalData = NonNullable<Awaited<ReturnType<typeof portalData>>>;

export async function decidePost(token: string, postId: string, status: "APPROVED" | "CHANGES", note: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  const post = await prisma.scheduledPost.findFirst({ where: { id: postId, instagramAccountId: link.instagramAccountId } });
  if (!post) throw new Error("Post not found");
  await prisma.postApproval.upsert({
    where: { scheduledPostId: postId },
    update: { status, note: note.slice(0, 2000), decidedAt: new Date() },
    create: { workspaceId: link.workspaceId, scheduledPostId: postId, status, note: note.slice(0, 2000), decidedAt: new Date() },
  });
  await prisma.operationalEvent.create({
    data: { workspaceId: link.workspaceId, source: "SYSTEM", level: status === "APPROVED" ? "INFO" : "WARNING", message: `${link.clientName} ${status === "APPROVED" ? "approved" : "asked for changes on"} the post for ${post.scheduledAt.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}${note ? `: "${note.slice(0, 140)}"` : ""}`, payload: { kind: "portal_approval", postId } },
  });
}

/** Monday 9 AM Lagos: email each client their week. */
export async function sendWeeklyPortalEmails() {
  const lagos = new Date(Date.now() + 3600000);
  if (lagos.getUTCDay() !== 1 || lagos.getUTCHours() !== 9) return 0;
  const links = await prisma.portalLink.findMany({ where: { enabled: true, weeklyEmailTo: { not: null }, OR: [{ lastWeeklyAt: null }, { lastWeeklyAt: { lt: new Date(Date.now() - 6 * D) } }] } });
  let n = 0;
  for (const l of links) {
    const d = await portalData(l.token);
    if (!d || !l.weeklyEmailTo) continue;
    const pending = d.posts.filter((p) => p.status === "SCHEDULED" && !p.approval).length;
    const fmt = (v: number | null) => (v == null ? "n/a" : v.toLocaleString("en-NG"));
    const { html, text } = renderEmail({
      fromName: "Blizsocials",
      preheader: `Your week on @${d.account.username}`,
      blocks: [
        { type: "heading", text: `Your week on @${d.account.username}` },
        { type: "text", text: `**Followers:** ${fmt(d.numbers.followers)}${d.numbers.followerGrowth != null ? ` (${d.numbers.followerGrowth >= 0 ? "+" : ""}${fmt(d.numbers.followerGrowth)} in 30 days)` : ""}\n**Organic reach, last 30 days:** ${fmt(d.numbers.reach30)}\n**New contacts, last 30 days:** ${fmt(d.numbers.leads30)}\n**Automated DMs sent, last 30 days:** ${fmt(d.numbers.dms30)}` },
        ...(pending ? [{ type: "text" as const, text: `**${pending} upcoming post${pending === 1 ? " is" : "s are"} waiting for your approval.**` }] : []),
        { type: "button", label: "Open your portal", url: `${APP_URL}/portal/${l.token}` },
        { type: "divider" },
        { type: "text", text: "\"Seest thou a man diligent in his business? he shall stand before kings; he shall not stand before mean men.\" Proverbs 22:29" },
      ],
    });
    await sendEmail(l.weeklyEmailTo.split(",").map((e) => e.trim()).filter(Boolean), `Your week on @${d.account.username}`, text, html).catch((e) => console.warn("[Portal] weekly email failed", e));
    await prisma.portalLink.update({ where: { id: l.id }, data: { lastWeeklyAt: new Date() } });
    n++;
  }
  return n;
}

export async function decidePlan(token: string, planId: string, status: "approved" | "changes", note: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  if (status === "changes" && !note.trim()) throw new Error("Tell us what to change.");
  const done = await prisma.$executeRaw`UPDATE growth.plans SET client_status=${status}, client_note=${note.trim().slice(0, 2000) || null}, decided_at=now()
    WHERE id=${planId}::uuid AND instagram_account_id=${link.instagramAccountId}`;
  if (!done) throw new Error("This plan is no longer available.");
  const to = await reportRecipients(link.workspaceId);
  await sendEmail(to as string[], `${link.clientName}: ${status === "approved" ? "approved next week's content plan" : "asked for changes to next week's plan"}`, `${link.clientName} ${status === "approved" ? "approved" : "asked for changes to"} next week's content plan in their portal.${note ? `\n\nTheir note: ${note}` : ""}\n\nOpen Growth Studio: https://automations.blizsocials.com/growth-studio`).catch(() => undefined);
}

const REQUESTS: Record<string, string> = { rewards: "a new rewards campaign", content: "a post or content change", ads: "an ad campaign", other: "something else" };
export async function clientRequest(token: string, kind: string, message: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  const text = message.trim().slice(0, 2000);
  if (!REQUESTS[kind] || text.length < 5) throw new Error("Tell us a little about what you need.");
  const to = await reportRecipients(link.workspaceId);
  await sendEmail(to as string[], `Client request from ${link.clientName}: ${REQUESTS[kind]}`, `${link.clientName} asked for ${REQUESTS[kind]} from their portal:\n\n${text}\n\nReply to them within one working day.`);
}
