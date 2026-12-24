import { prisma } from "@/lib/db/client";
import { sendEmail } from "@/lib/notify/email";
import { reportRecipients } from "@/lib/reports/client-monthly";

/**
 * Morning brief, 8am Lagos: one email per workspace saying what needs the team
 * today, so nobody has to open every screen to find the problems.
 */
export async function morningBrief(workspaceId: string) {
  const day = new Date(Date.now() - 86_400_000);
  const lagosToday = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
  const accounts = await prisma.instagramAccount.findMany({ where: { workspaceId }, select: { id: true, username: true } });
  const name = new Map(accounts.map((a) => [a.id, a.username]));
  const failed = await prisma.scheduledPost.findMany({ where: { workspaceId, status: "FAILED", updatedAt: { gte: day } }, select: { instagramAccountId: true, errorMessage: true } });
  const today = await prisma.scheduledPost.count({ where: { workspaceId, status: "SCHEDULED", scheduledAt: { gte: new Date(`${lagosToday}T00:00:00+01:00`), lt: new Date(`${lagosToday}T23:59:59+01:00`) } } });
  const approvals = await prisma.postApproval.count({ where: { workspaceId, status: "PENDING" } });
  const contacts = await prisma.contact.count({ where: { workspaceId, createdAt: { gte: day } } });
  const rewards = await prisma.$queryRaw<{ title: string; waiting: number; entries: number; in_review_hours: number | null; sold_out: boolean }[]>`
    SELECT c.title,
      (SELECT count(*) FROM rewards.entries e WHERE e.campaign_id=c.id AND e.state IN ('pending','registered'))::int AS waiting,
      (SELECT count(*) FROM rewards.entries e WHERE e.campaign_id=c.id AND e.created_at>=${day} AND e.dedupe_key NOT LIKE 'reward:%' AND e.state<>'advocate')::int AS entries,
      (SELECT extract(epoch FROM now()-r.review_expires_at+interval '48 hours')/3600 FROM rewards.revisions r WHERE r.campaign_id=c.id AND r.state='in_review' ORDER BY r.revision DESC LIMIT 1)::int AS in_review_hours,
      EXISTS(SELECT 1 FROM rewards.publications p JOIN rewards.revisions r ON r.campaign_id=p.campaign_id AND r.revision=p.revision
        WHERE p.campaign_id=c.id AND jsonb_array_length(coalesce(r.customer_page->'stock','[]'))>0
        AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.customer_page->'stock') WITH ORDINALITY s(v,i)
          WHERE s.v='null'::jsonb OR (s.v)::text::int > (SELECT count(*) FROM rewards.entries e WHERE e.campaign_id=c.id AND e.state IN ('issued','redeemed') AND e.reward=r.customer_page->'options'->>(i::int-1))))) AS sold_out
    FROM rewards.campaigns c WHERE c.workspace_id=${workspaceId} AND c.title !~ '^QA( |$)'`.catch(() => []);
  const lines: string[] = [];
  const todo: string[] = [];
  for (const r of rewards) {
    if (r.waiting) todo.push(`Rewards, ${r.title}: ${r.waiting} waiting for you (stamps, purchases, referred sales or check-ins). Open Rewards, Up next.`);
    if (r.sold_out) todo.push(`Rewards, ${r.title}: every prize is gone. New customers are being turned away, so add stock or end the campaign.`);
    if (r.in_review_hours && r.in_review_hours >= 24) todo.push(`Rewards, ${r.title}: the client has not approved it for ${r.in_review_hours} hours. Chase them.`);
  }
  if (failed.length) todo.push(`${failed.length} post${failed.length > 1 ? "s" : ""} failed to publish in the last day (${[...new Set(failed.map((f) => (f.instagramAccountId && name.get(f.instagramAccountId) ? "@" + name.get(f.instagramAccountId) : "a client")))].join(", ")}). Open Schedule and fix them.`);
  if (approvals) todo.push(`${approvals} post${approvals > 1 ? "s are" : " is"} waiting for client approval in the portal.`);
  lines.push(todo.length ? "NEEDS YOU TODAY" : "Nothing needs you this morning. Everything is running.");
  todo.forEach((t, i) => lines.push(`${i + 1}. ${t}`));
  lines.push("", "OVERNIGHT", `${contacts} new contact${contacts === 1 ? "" : "s"} captured across all clients.`, `${today} post${today === 1 ? "" : "s"} scheduled to go out today.`);
  const active = rewards.filter((r) => r.entries);
  if (active.length) lines.push(...active.map((r) => `Rewards, ${r.title}: ${r.entries} new entr${r.entries === 1 ? "y" : "ies"}.`));
  lines.push("", "Open Automations: https://automations.blizsocials.com/dashboard");
  return { needs: todo.length, text: lines.join("\n") };
}

export async function sendMorningBriefs() {
  const workspaces = await prisma.instagramAccount.findMany({ distinct: ["workspaceId"], select: { workspaceId: true } });
  let sent = 0;
  for (const { workspaceId } of workspaces) {
    const brief = await morningBrief(workspaceId);
    const to = (await reportRecipients(workspaceId)) as string[];
    if (!to.length) continue;
    const date = new Date().toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
    await sendEmail(to, `${brief.needs ? `${brief.needs} thing${brief.needs > 1 ? "s" : ""} need you` : "All clear"} · Morning brief, ${date}`, brief.text);
    sent += 1;
  }
  return sent;
}
