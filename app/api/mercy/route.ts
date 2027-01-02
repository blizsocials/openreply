import { NextRequest, NextResponse } from "next/server";
export const maxDuration = 60;
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { readPulse } from "@/lib/mercy/pulse";
import { bookingLink, MERCY_PAGE } from "@/lib/mercy/brain";

/** Mercy settings, recent replies and measured response times for this workspace. */
export async function GET() {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const week = new Date(Date.now() - 7 * 24 * 3600_000);
  const [pulse, accounts, agents, turns, threads] = await Promise.all([
    readPulse(),
    prisma.instagramAccount.findMany({ where: { workspaceId, username: MERCY_PAGE }, select: { id: true, username: true }, orderBy: { username: "asc" } }),
    prisma.dmAgent.findMany({ where: { workspaceId } }),
    prisma.dmAgentTurn.findMany({ where: { workspaceId, createdAt: { gt: new Date(Date.now() - 30 * 24 * 3600_000) } }, orderBy: { createdAt: "desc" }, take: 500 }),
    prisma.dmAgentThread.findMany({ where: { workspaceId }, orderBy: { updatedAt: "desc" }, take: 150 }),
  ]);
  const recent = turns.filter((t) => t.createdAt >= week);
  const sent = recent.filter((t) => t.sentAt && t.latencyMs != null).map((t) => t.latencyMs as number).sort((a, b) => a - b);
  const pct = (p: number) => (sent.length ? sent[Math.min(sent.length - 1, Math.floor(sent.length * p))] : null);
  return NextResponse.json({
    success: true,
    data: {
      accounts, agents, turns, threads, pulse,
      stuck: turns.filter((t) => t.kind === "reply" && (t.status === "FAILED" || (t.status === "PENDING" && Date.now() - t.createdAt.getTime() > 5 * 60_000)) && Date.now() - t.createdAt.getTime() < 24 * 3600_000).map((t) => ({ id: t.id, inbound: t.inbound, error: t.error, who: threads.find((x) => x.conversationId === t.conversationId)?.username ?? null })),
      week: {
        replies: recent.filter((t) => t.status === "SENT" || t.status === "HANDOFF").length,
        drafts: recent.filter((t) => t.status === "DRAFT").length,
        handoffs: threads.filter((t) => t.stage === "handoff" && t.updatedAt >= week).length,
        conversations: new Set(recent.map((t) => t.conversationId)).size,
        medianSeconds: pct(0.5) != null ? Math.round((pct(0.5) as number) / 1000) : null,
        p95Seconds: pct(0.95) != null ? Math.round((pct(0.95) as number) / 1000) : null,
        under5min: sent.length ? Math.round((sent.filter((ms) => ms <= 300_000).length / sent.length) * 100) : null,
      },
    },
  });
}

export async function POST(req: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const accountId = String(b.instagramAccountId ?? "");
  const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId } });
  if (!account) return NextResponse.json({ success: false, error: "Choose an Instagram account" }, { status: 400 });
  if (account.username.toLowerCase() !== MERCY_PAGE) return NextResponse.json({ success: false, error: "Mercy only knows Blizsocials, so she can only answer on the Blizsocials page." }, { status: 400 });
  const data = {
    enabled: Boolean(b.enabled),
    mode: b.mode === "live" ? "live" : "draft",
    name: String(b.name ?? "Mercy").slice(0, 40) || "Mercy",
    handoffName: String(b.handoffName ?? "Loveth").slice(0, 40) || "Loveth",
    handoffEmails: String(b.handoffEmails ?? "").slice(0, 300),
    bookingUrl: bookingLink(/^https:\/\//.test(String(b.bookingUrl ?? "")) ? String(b.bookingUrl) : ""),
    extraKnowledge: String(b.extraKnowledge ?? "").slice(0, 4000),
  };
  const agent = await prisma.dmAgent.upsert({ where: { instagramAccountId: account.id }, create: { ...data, workspaceId, instagramAccountId: account.id }, update: data });
  return NextResponse.json({ success: true, data: agent });
}
