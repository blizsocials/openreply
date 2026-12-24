import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { decideProposal } from "@/lib/meta/ad-rules";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Ads rules: GET rules and suggested pauses for an ad account; POST adds, switches or removes a rule, or answers a suggestion. */
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const account = req.nextUrl.searchParams.get("account") ?? "";
    if (!/^act_\d+$/.test(account)) return bad("Choose an ad account");
    const [rules, proposals] = await Promise.all([
      prisma.$queryRaw`SELECT id, kind, threshold::float8 AS threshold, window_days, min_spend::float8 AS min_spend, enabled, created_at FROM growth.ad_rules WHERE workspace_id=${ws} AND account_id=${account} ORDER BY created_at`,
      prisma.$queryRaw`SELECT id, rule_id, adset_id, adset_name, reason, spend::float8 AS spend, results::float8 AS results, status, note, created_at, decided_at FROM growth.ad_rule_proposals
        WHERE workspace_id=${ws} AND account_id=${account} AND (status='waiting' OR created_at > now() - interval '14 days') ORDER BY (status='waiting') DESC, created_at DESC LIMIT 60`,
    ]);
    return ok({ rules, proposals });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) return bad("Expected JSON");
    const action = String(b.action ?? "");
    if (action === "answer") {
      const id = String(b.id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id) || (b.answer !== "pause" && b.answer !== "keep")) return bad("Choose a suggestion");
      return ok(await decideProposal(ws, id, b.answer));
    }
    if (action === "add") {
      const account = String(b.account ?? "");
      const kind = b.kind === "spend_no_results" ? "spend_no_results" : b.kind === "cost_per_result" ? "cost_per_result" : null;
      const threshold = Number(b.threshold), days = Math.round(Number(b.windowDays ?? 3)), minSpend = Math.max(0, Number(b.minSpend ?? 0) || 0);
      if (!/^act_\d+$/.test(account) || !kind || !(threshold > 0) || !(days >= 1 && days <= 30)) return bad("Fill in the rule: account, type, a limit above 0 and 1 to 30 days.");
      const [n] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM growth.ad_rules WHERE workspace_id=${ws} AND account_id=${account}`;
      if ((n?.n ?? 0) >= 10) return bad("Up to 10 rules per ad account.");
      await prisma.$executeRaw`INSERT INTO growth.ad_rules(workspace_id,account_id,kind,threshold,window_days,min_spend) VALUES(${ws},${account},${kind},${threshold},${days},${minSpend})`;
      return ok({ added: true });
    }
    const id = String(b.id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return bad("Choose a rule");
    if (action === "toggle") {
      await prisma.$executeRaw`UPDATE growth.ad_rules SET enabled = NOT enabled WHERE id=${id}::uuid AND workspace_id=${ws}`;
      return ok({ toggled: true });
    }
    if (action === "remove") {
      await prisma.$executeRaw`DELETE FROM growth.ad_rules WHERE id=${id}::uuid AND workspace_id=${ws}`;
      return ok({ removed: true });
    }
    return bad("Unknown action");
  });
}
