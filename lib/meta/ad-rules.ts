import { prisma } from "@/lib/db/client";
import { alertOnce, all, results, setStatus, tokenFor } from "@/lib/meta/ads-tools";

/**
 * Ads rules: each rule watches one ad account's live ad sets and, when an ad
 * set breaks it, proposes a pause. A person approves every pause in Ads,
 * Rules. Nothing is paused automatically. Paid only.
 */

export type RuleKind = "cost_per_result" | "spend_no_results";
export type AdRule = { id: string; workspace_id: string; account_id: string; kind: RuleKind; threshold: number; window_days: number; min_spend: number; enabled: boolean };
export type AdSetNumbers = { spend: number; results: number };

/** Why this ad set breaks the rule, in plain words, or null when it does not. */
export function breaksRule(rule: Pick<AdRule, "kind" | "threshold" | "window_days" | "min_spend">, n: AdSetNumbers, money: (v: number) => string = (v) => v.toFixed(0)): string | null {
  const days = rule.window_days === 1 ? "today" : `in the last ${rule.window_days} days`;
  if (n.spend <= 0 || n.spend < rule.min_spend) return null;
  if (rule.kind === "spend_no_results") {
    return n.results === 0 && n.spend >= rule.threshold ? `Spent ${money(n.spend)} ${days} with no results (your limit is ${money(rule.threshold)}).` : null;
  }
  if (n.results === 0) {
    // No result yet, but it has already spent more than one result is allowed to cost.
    return n.spend > rule.threshold ? `Spent ${money(n.spend)} ${days} without a single result, more than your ${money(rule.threshold)} limit per result.` : null;
  }
  const cpr = n.spend / n.results;
  return cpr > rule.threshold ? `Cost per result is ${money(cpr)} ${days} (${n.results} results for ${money(n.spend)}), above your ${money(rule.threshold)} limit.` : null;
}

const lagosDate = (t: number) => new Date(t + 3600_000).toISOString().slice(0, 10);

/** Hourly: check every enabled rule and raise proposals for the team. */
export async function evaluateAdRules(now = Date.now()): Promise<number> {
  // Proposals older than 2 days are stale: the numbers have moved on.
  await prisma.$executeRaw`UPDATE growth.ad_rule_proposals SET status='expired', decided_at=now() WHERE status='waiting' AND created_at < now() - interval '48 hours'`.catch(() => 0);
  const rules = await prisma.$queryRaw<AdRule[]>`SELECT id, workspace_id, account_id, kind, threshold::float8 AS threshold, window_days, min_spend::float8 AS min_spend, enabled FROM growth.ad_rules WHERE enabled`.catch(() => [] as AdRule[]);
  let raised = 0;
  const tokens = new Map<string, string | null>();
  for (const rule of rules) {
    try {
      if (!tokens.has(rule.workspace_id)) tokens.set(rule.workspace_id, await tokenFor(rule.workspace_id).catch(() => null));
      const token = tokens.get(rule.workspace_id);
      if (!token) continue;
      const live = await all<{ id: string; name: string }>(token, `${rule.account_id}/adsets`, { fields: "id,name", effective_status: JSON.stringify(["ACTIVE"]) }, 500);
      if (!live.length) continue;
      const rows = await all<{ adset_id: string; adset_name: string; spend?: string; actions?: { action_type: string; value: string }[] }>(token, `${rule.account_id}/insights`, {
        level: "adset", fields: "adset_id,adset_name,spend,actions",
        time_range: JSON.stringify({ since: lagosDate(now - (rule.window_days - 1) * 86_400_000), until: lagosDate(now) }),
      }, 1000);
      const liveIds = new Set(live.map((a) => a.id));
      for (const r of rows) {
        if (!liveIds.has(r.adset_id)) continue;
        const reason = breaksRule(rule, { spend: Number(r.spend ?? 0), results: results(r.actions) });
        if (!reason) continue;
        // Respect a recent "keep it running".
        const [kept] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM growth.ad_rule_proposals WHERE rule_id=${rule.id}::uuid AND adset_id=${r.adset_id} AND status='kept' AND decided_at > now() - interval '3 days'`;
        if (kept?.n) continue;
        const made = await prisma.$executeRaw`INSERT INTO growth.ad_rule_proposals(workspace_id,rule_id,account_id,adset_id,adset_name,reason,spend,results)
          VALUES(${rule.workspace_id},${rule.id}::uuid,${rule.account_id},${r.adset_id},${(r.adset_name ?? "").slice(0, 200)},${reason},${Number(r.spend ?? 0)},${results(r.actions)})
          ON CONFLICT (rule_id, adset_id) WHERE status = 'waiting' DO NOTHING`;
        if (made) {
          raised++;
          await alertOnce(rule.workspace_id, `rule:${rule.id}:${r.adset_id}`, "WARNING", `Pause suggested for ${r.adset_name}: ${reason} Approve or keep it in Ads, Rules.`, { accountId: rule.account_id, adsetId: r.adset_id }).catch(() => false);
        }
      }
    } catch (e) {
      console.warn("[Ad rules]", rule.account_id, e instanceof Error ? e.message : e);
    }
  }
  return raised;
}

/** The team's answer to a proposal. Pausing calls Meta; a failure is recorded, never hidden. */
export async function decideProposal(workspaceId: string, id: string, answer: "pause" | "keep"): Promise<{ status: string; note: string }> {
  const [p] = await prisma.$queryRaw<{ id: string; adset_id: string; status: string }[]>`SELECT id, adset_id, status FROM growth.ad_rule_proposals WHERE id=${id}::uuid AND workspace_id=${workspaceId}`;
  if (!p) throw new Error("That suggestion is no longer available.");
  if (p.status !== "waiting") throw new Error("Someone has already answered this one.");
  let status = answer === "pause" ? "paused" : "kept", note = "";
  if (answer === "pause") {
    try { await setStatus(workspaceId, p.adset_id, "PAUSED"); }
    catch (e) { status = "failed"; note = e instanceof Error ? e.message.slice(0, 300) : "Meta did not accept the pause"; }
  }
  await prisma.$executeRaw`UPDATE growth.ad_rule_proposals SET status=${status}, note=${note}, decided_at=now() WHERE id=${p.id}::uuid`;
  return { status, note };
}
