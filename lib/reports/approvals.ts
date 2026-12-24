import { prisma } from "@/lib/db/client";

/**
 * Approve-before-send for monthly client reports: a month's report shows in
 * the client's portal only after someone on the team has checked it and
 * approved it, with the summary they wrote for the client.
 */

export type ReportApproval = { month: string; summary: string; approved_by: string; approved_at: Date };

export async function reportApproval(instagramAccountId: string, month: string): Promise<ReportApproval | null> {
  const [row] = await prisma.$queryRaw<ReportApproval[]>`SELECT month, summary, approved_by, approved_at FROM growth.report_approvals WHERE instagram_account_id=${instagramAccountId} AND month=${month}`.catch(() => []);
  return row ?? null;
}

/** Approved months for a client, newest first. */
export async function approvedMonths(instagramAccountId: string, limit = 3): Promise<ReportApproval[]> {
  return prisma.$queryRaw<ReportApproval[]>`SELECT month, summary, approved_by, approved_at FROM growth.report_approvals WHERE instagram_account_id=${instagramAccountId} ORDER BY month DESC LIMIT ${limit}`.catch(() => []);
}

/** A month can be approved only once it has ended (Lagos time). */
export function monthEnded(month: string, now = new Date()): boolean {
  const lagos = new Date(now.getTime() + 3600_000);
  const current = `${lagos.getUTCFullYear()}-${String(lagos.getUTCMonth() + 1).padStart(2, "0")}`;
  return /^\d{4}-\d{2}$/.test(month) && month < current;
}

export async function approveReport(workspaceId: string, instagramAccountId: string, month: string, summary: string, by: string) {
  await prisma.$executeRaw`INSERT INTO growth.report_approvals(workspace_id,instagram_account_id,month,summary,approved_by,approved_at)
    VALUES(${workspaceId},${instagramAccountId},${month},${summary.replace(/[\u2013\u2014]/g, ",").slice(0, 4000)},${by.slice(0, 200)},now())
    ON CONFLICT (instagram_account_id, month) DO UPDATE SET summary=EXCLUDED.summary, approved_by=EXCLUDED.approved_by, approved_at=now()`;
}

export async function unapproveReport(instagramAccountId: string, month: string) {
  await prisma.$executeRaw`DELETE FROM growth.report_approvals WHERE instagram_account_id=${instagramAccountId} AND month=${month}`;
}
