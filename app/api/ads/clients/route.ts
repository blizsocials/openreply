import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { withMember } from "@/lib/flows/http";
import { bad, ok } from "@/lib/growth/http";
import { listAdAccounts } from "@/lib/meta/ads";
import { monthOf } from "@/lib/meta/create-ad";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
/** Every ad account this month: spend, results and how it sits against the agreed budget. */
export async function GET() {
  return withMember(async (c) => {
    const accounts = (await listAdAccounts(c.workspaceId)).slice(0, 60);
    const [months, budgets, rules] = await Promise.all([
      monthOf(c.workspaceId, accounts.map((a) => a.id)),
      prisma.$queryRaw<{ account_id: string; monthly: number }[]>`SELECT account_id, monthly::float8 AS monthly FROM growth.ad_budgets WHERE workspace_id=${c.workspaceId}`,
      prisma.$queryRaw<{ account_id: string; n: number }[]>`SELECT account_id, count(*)::int AS n FROM growth.ad_rule_proposals WHERE workspace_id=${c.workspaceId} AND status='waiting' GROUP BY account_id`,
    ]);
    const b = new Map(budgets.map((x) => [x.account_id, x.monthly])), w = new Map(rules.map((x) => [x.account_id, x.n])), m = new Map(months.map((x) => [x.id, x]));
    return ok(accounts.map((a) => ({ ...a, ...m.get(a.id)!, name: a.name, monthly: b.get(a.id) ?? null, waiting: w.get(a.id) ?? 0 })), { headers: { "Cache-Control": "private, max-age=120" } });
  });
}
export async function POST(req: NextRequest) {
  return withMember(async (c) => {
    const d = (await req.json().catch(() => null)) as { account?: unknown; monthly?: unknown } | null;
    const account = String(d?.account ?? ""), monthly = Number(d?.monthly);
    if (!/^act_\d+$/.test(account) || !Number.isFinite(monthly) || monthly < 0 || monthly > 1e10) return bad("Enter the monthly budget as a number");
    if (monthly === 0) await prisma.$executeRaw`DELETE FROM growth.ad_budgets WHERE workspace_id=${c.workspaceId} AND account_id=${account}`;
    else await prisma.$executeRaw`INSERT INTO growth.ad_budgets(workspace_id,account_id,monthly) VALUES(${c.workspaceId},${account},${monthly}) ON CONFLICT (workspace_id,account_id) DO UPDATE SET monthly=EXCLUDED.monthly, updated_at=now()`;
    return ok({ monthly });
  });
}
