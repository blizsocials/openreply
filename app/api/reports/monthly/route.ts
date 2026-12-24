import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { listAdAccounts } from "@/lib/meta/ads";
import { clientMonth, clientMonthText, previousMonth } from "@/lib/reports/client-monthly";
import { approveReport, monthEnded, reportApproval, unapproveReport } from "@/lib/reports/approvals";

export const maxDuration = 60;

/** GET: clients with their linked ad account; with ?accountId=&month= also that client's monthly report. */
export async function GET(req: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const accountId = req.nextUrl.searchParams.get("accountId");
  const month = /^\d{4}-\d{2}$/.test(req.nextUrl.searchParams.get("month") ?? "") ? req.nextUrl.searchParams.get("month")! : previousMonth();
  const [accounts, adAccounts] = await Promise.all([
    prisma.instagramAccount.findMany({ where: { workspaceId }, select: { id: true, username: true, adAccountId: true }, orderBy: { username: "asc" } }),
    listAdAccounts(workspaceId).catch(() => []),
  ]);
  let report = null;
  let approval = null;
  if (accountId && accounts.some((a) => a.id === accountId)) {
    const r = await clientMonth(accountId, month);
    report = { ...r, text: clientMonthText(r) };
    approval = await reportApproval(accountId, month);
  }
  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { reportEmails: true } });
  return NextResponse.json({ success: true, data: { month, monthEnded: monthEnded(month), approval, reportEmails: ws?.reportEmails ?? "", accounts, adAccounts: adAccounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency })), report } });
}

/** POST {accountId, adAccountId|null}: link a client to the ad account whose spend is theirs. */
export async function POST(req: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { accountId?: string; adAccountId?: string | null; reportEmails?: string; action?: string; month?: string; summary?: string; by?: string };
  if (b.action === "approve" || b.action === "unapprove") {
    const acct = await prisma.instagramAccount.findFirst({ where: { id: String(b.accountId ?? ""), workspaceId }, select: { id: true } });
    const month = String(b.month ?? "");
    if (!acct || !/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ success: false, error: "Choose a client and month" }, { status: 400 });
    if (b.action === "unapprove") {
      await unapproveReport(acct.id, month);
      return NextResponse.json({ success: true, data: { approval: null } });
    }
    if (!monthEnded(month)) return NextResponse.json({ success: false, error: "This month has not ended yet. Approve it once the month is over." }, { status: 400 });
    const summary = String(b.summary ?? "").trim();
    if (summary.length < 40) return NextResponse.json({ success: false, error: "Write the summary for the client first (a few sentences)." }, { status: 400 });
    const by = String(b.by ?? "").trim();
    if (!by) return NextResponse.json({ success: false, error: "Add your name, so the team knows who approved it." }, { status: 400 });
    await approveReport(workspaceId, acct.id, month, summary, by);
    return NextResponse.json({ success: true, data: { approval: await reportApproval(acct.id, month) } });
  }
  if (typeof b.reportEmails === "string") {
    const list = b.reportEmails.split(",").map((s) => s.trim().toLowerCase()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)).slice(0, 10).join(", ");
    await prisma.workspace.update({ where: { id: workspaceId }, data: { reportEmails: list } });
    return NextResponse.json({ success: true, data: { reportEmails: list } });
  }
  const acct = await prisma.instagramAccount.findFirst({ where: { id: String(b.accountId ?? ""), workspaceId } });
  if (!acct) return NextResponse.json({ success: false, error: "Choose a client" }, { status: 400 });
  const ad = b.adAccountId && /^act_\d+$/.test(b.adAccountId) ? b.adAccountId : null;
  await prisma.instagramAccount.update({ where: { id: acct.id }, data: { adAccountId: ad } });
  return NextResponse.json({ success: true, data: { adAccountId: ad } });
}
