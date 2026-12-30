import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Rule = { id: string; connection_id: string; name: string; keyword: string; reply_text: string; active: boolean; activated_at: Date | null; created_at: Date };
type DeliveryCount = { rule_id: string; status: string; count: bigint };
type Delivery = { status: string; error: string; created_at: Date; completed_at: Date | null };
const ruleSchema = z.object({ connectionId: z.string().min(1), name: z.string().trim().min(1).max(80), keyword: z.string().trim().min(2).max(80), replyText: z.string().trim().min(1).max(4096) });
const toggleSchema = z.object({ id: z.string().min(1), active: z.boolean() });

export async function GET(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const ruleId = request.nextUrl.searchParams.get("ruleId");
  if (ruleId) {
    const deliveries = await prisma.$queryRaw<Delivery[]>`
      SELECT d.status, d.error, d.created_at, d.completed_at
      FROM growth.telegram_automation_deliveries d
      JOIN growth.telegram_automation_rules r ON r.id=d.rule_id AND r.workspace_id=${ctx.workspaceId}
      WHERE d.workspace_id=${ctx.workspaceId} AND d.rule_id=${ruleId}
      ORDER BY d.created_at DESC LIMIT 20`;
    return NextResponse.json({ success: true, data: deliveries.map((d) => ({ status: d.status, error: d.error, createdAt: d.created_at, completedAt: d.completed_at })) });
  }
  const [rules, counts] = await Promise.all([
    prisma.$queryRaw<Rule[]>`SELECT id, connection_id, name, keyword, reply_text, active, activated_at, created_at FROM growth.telegram_automation_rules WHERE workspace_id=${ctx.workspaceId} ORDER BY created_at DESC LIMIT 100`,
    prisma.$queryRaw<DeliveryCount[]>`SELECT rule_id, status, count(*) AS count FROM growth.telegram_automation_deliveries WHERE workspace_id=${ctx.workspaceId} GROUP BY rule_id, status`,
  ]);
  return NextResponse.json({ success: true, data: rules.map((r) => ({ id: r.id, connectionId: r.connection_id, name: r.name, keyword: r.keyword, replyText: r.reply_text, active: r.active, activatedAt: r.activated_at, createdAt: r.created_at, sent: Number(counts.find((c) => c.rule_id === r.id && c.status === "sent")?.count ?? 0), failed: Number(counts.find((c) => c.rule_id === r.id && c.status === "failed")?.count ?? 0) })) });
}

export async function POST(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) return NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 });
  const parsed = ruleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Choose a bot and enter a name, keyword and reply." }, { status: 400 });
  const { connectionId, name, keyword, replyText } = parsed.data;
  const connection = await prisma.socialConnection.findFirst({ where: { id: connectionId, workspaceId: ctx.workspaceId, platform: "telegram" }, select: { id: true } });
  if (!connection) return NextResponse.json({ success: false, error: "That Telegram bot is not connected to this workspace." }, { status: 400 });
  const id = randomUUID();
  await prisma.$executeRaw`INSERT INTO growth.telegram_automation_rules (id, workspace_id, connection_id, name, keyword, reply_text) VALUES (${id}, ${ctx.workspaceId}, ${connectionId}, ${name}, ${keyword}, ${replyText})`;
  return NextResponse.json({ success: true, data: { id, active: false } }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) return NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 });
  const parsed = toggleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Choose a rule and its status." }, { status: 400 });
  const count = await prisma.$executeRaw`UPDATE growth.telegram_automation_rules SET active=${parsed.data.active}, activated_at=CASE WHEN ${parsed.data.active} THEN now() ELSE NULL END, updated_at=now() WHERE id=${parsed.data.id} AND workspace_id=${ctx.workspaceId}`;
  if (!count) return NextResponse.json({ success: false, error: "Rule not found." }, { status: 404 });
  return NextResponse.json({ success: true });
}

