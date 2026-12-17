import { prisma } from "@/lib/db/client";
import { sendEmail } from "@/lib/notify/email";
import { mercyWeek, mercyWeekText } from "@/lib/reports/mercy-weekly";
import { coachMercy, coachingText } from "@/lib/mercy/coach";
import { clientReport, clientMonthText, reportRecipients } from "@/lib/reports/client-monthly";

/**
 * Friday reports, sent at 12 noon Lagos time to the people who talk to clients
 * (Faith, and Loveth as operations), so client reports can go out by 5pm.
 * Covers the last full Friday to Thursday week.
 */
export function lastFridayWeek(now = new Date()) {
  const lagos = new Date(now.getTime() + 60 * 60_000);
  const back = ((lagos.getUTCDay() - 4) + 7) % 7 || 0; // days since Thursday (Friday gives 1)
  const thu = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate() - (back === 0 ? 7 : back)));
  const fri = new Date(thu.getTime() - 6 * 86_400_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { since: iso(fri), until: iso(thu), start: new Date(fri.getTime() - 60 * 60_000), end: new Date(thu.getTime() + 86_400_000 - 60 * 60_000) };
}


export async function sendFridayReports(now = new Date()) {
  const w = lastFridayWeek(now);
  const accounts = await prisma.instagramAccount.findMany({ select: { id: true, workspaceId: true, username: true }, orderBy: { username: "asc" } });
  const agents = await prisma.dmAgent.findMany({ where: { enabled: true } });
  const wsIds = [...new Set(accounts.map((a) => a.workspaceId))];
  let sent = 0;
  for (const ws of wsIds) {
    const parts: string[] = [];
    for (const a of agents.filter((x) => x.workspaceId === ws)) {
      parts.push(mercyWeekText(await mercyWeek(a, w.start, w.end)));
      const c = await coachMercy(ws, a.instagramAccountId).catch(() => null);
      const acct = accounts.find((x) => x.id === a.instagramAccountId);
      if (c && c.lessons.length) parts.push(coachingText(acct?.username ?? "client", c));
    }
    for (const a of accounts.filter((x) => x.workspaceId === ws)) {
      try { parts.push(clientMonthText(await clientReport(a.id, w.since, w.until))); }
      catch (e) { parts.push(`@${a.username}: report failed (${e instanceof Error ? e.message : "error"})`); }
    }
    const to = await reportRecipients(ws);
    await sendEmail(to, `Friday reports: ${w.since} to ${w.until}`, `Client reports are due by 5pm today. Check each one before it goes to the client.\nAny client, any dates: https://automations.blizsocials.com/reports/monthly\n\n${parts.join("\n\n--------------------\n\n")}`);
    sent += 1;
  }
  return sent;
}
