import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { aiReady } from "@/lib/growth/ai";
import { STRATEGIST_PICKS } from "@/lib/growth/campaign-picks";
import { CAMPAIGN_STATUSES, campaignPosts, monthLabel, nextMonthKey, suggestCampaigns, type Campaign } from "@/lib/growth/campaigns";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { getCurrentUserId } from "@/lib/auth";
import { createRewardsDraft } from "@/lib/growth/campaign-rewards";

export const dynamic = "force-dynamic";
// Three campaigns with twelve posts each take the AI a while.
export const maxDuration = 120;

/** Content studio, Campaigns: monthly campaign ideas per client, and turning one into the month's content plan. */

type Row = { id: string; month: Date; status: string; pick_key: string | null; campaign: Campaign; plan_id: string | null; created_at: Date };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const validMonth = (m: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m);

async function account(ws: string, id: string) {
  if (!id) return null;
  return prisma.instagramAccount.findFirst({ where: { id, workspaceId: ws }, select: { id: true, username: true, name: true } });
}

/** Strategist picks written for this account and month. */
function picksFor(acc: { username: string; name: string | null }, month: string) {
  return STRATEGIST_PICKS.filter((p) => p.month === month && (p.match.test(acc.username) || (acc.name ? p.match.test(acc.name) : false)));
}

export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const acc = await account(ws, req.nextUrl.searchParams.get("client") ?? "");
    const month = req.nextUrl.searchParams.get("month") ?? nextMonthKey();
    if (!validMonth(month)) return bad("Choose a month.");
    if (!acc) return ok({ month, label: monthLabel(month), picks: [], ideas: [], aiReady: aiReady() });
    const rows = await prisma.$queryRaw<Row[]>`SELECT id, month, status, pick_key, campaign, plan_id, created_at FROM growth.campaigns
      WHERE workspace_id=${ws} AND instagram_account_id=${acc.id} AND month=${`${month}-01`}::date AND NOT (status='dropped' AND campaign->>'name'='Could not generate')
      ORDER BY created_at DESC LIMIT 30`;
    const picks = picksFor(acc, month).map((p) => {
      const saved = rows.find((r) => r.pick_key === p.key);
      const campaign = saved?.campaign?.rewardsCampaignId ? { ...p.campaign, rewardsCampaignId: saved.campaign.rewardsCampaignId } : p.campaign;
      return { key: p.key, campaign, id: saved?.id ?? null, status: saved?.status ?? "suggested", plan_id: saved?.plan_id ?? null };
    });
    const ideas = rows.filter((r) => !r.pick_key).map((r) => ({ id: r.id, campaign: r.campaign, status: r.status, plan_id: r.plan_id, created_at: r.created_at }));
    return ok({ month, label: monthLabel(month), picks, ideas, aiReady: aiReady() });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("Expected JSON");
    const acc = await account(ws, text(body.client, 40));
    if (!acc) return bad("Choose a client first.");
    const action = text(body.action, 20);
    const month = text(body.month, 7) || nextMonthKey();
    if (!validMonth(month)) return bad("Choose a month.");

    if (action === "suggest") {
      if (!aiReady()) return bad("Add GEMINI_API_KEY in Vercel to use campaign ideas.", 503);
      const n = await suggestCampaigns(ws, acc, month, text(body.brief, 1000));
      return ok({ added: n });
    }

    // Find (or, for a strategist pick, save) the campaign the team picked.
    let row: Row | undefined;
    const key = text(body.key, 80);
    if (key) {
      const pick = picksFor(acc, month).find((p) => p.key === key);
      if (!pick) return bad("That campaign is not available for this client.");
      await prisma.$executeRaw`INSERT INTO growth.campaigns(workspace_id,instagram_account_id,month,status,pick_key,campaign)
        VALUES(${ws},${acc.id},${`${month}-01`}::date,'suggested',${key},${JSON.stringify(pick.campaign)}::jsonb)
        ON CONFLICT (workspace_id, instagram_account_id, pick_key) WHERE pick_key IS NOT NULL DO NOTHING`;
      [row] = await prisma.$queryRaw<Row[]>`SELECT id, month, status, pick_key, campaign, plan_id, created_at FROM growth.campaigns WHERE workspace_id=${ws} AND instagram_account_id=${acc.id} AND pick_key=${key}`;
    } else {
      const id = text(body.id, 40);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return bad("Choose a campaign.");
      [row] = await prisma.$queryRaw<Row[]>`SELECT id, month, status, pick_key, campaign, plan_id, created_at FROM growth.campaigns WHERE id=${id}::uuid AND workspace_id=${ws} AND instagram_account_id=${acc.id}`;
    }
    if (!row) return bad("That campaign is no longer available.");

    if (action === "plan") {
      if (row.plan_id) return bad("This campaign is already in Content plans.");
      const posts = campaignPosts(row.campaign);
      if (!posts.length) return bad("This campaign has no posts to plan.");
      const monthOf = row.month.toISOString().slice(0, 10);
      const brief = `${row.campaign.name}: ${row.campaign.bigIdea}`.slice(0, 2000);
      const [plan] = await prisma.$queryRaw<{ id: string }[]>`INSERT INTO growth.plans(workspace_id,instagram_account_id,week_of,brief,posts,period)
        VALUES(${ws},${acc.id},${monthOf}::date,${brief},${JSON.stringify(posts)}::jsonb,'month') RETURNING id`;
      await prisma.$executeRaw`UPDATE growth.campaigns SET status='chosen', plan_id=${plan.id}::uuid, updated_at=now() WHERE id=${row.id}::uuid`;
      return ok({ planId: plan.id, posts: posts.length });
    }

    if (action === "rewards") {
      if (!row.campaign.rewards) return bad("This campaign does not use a Rewards page.");
      if (row.campaign.rewardsCampaignId) return bad("The Rewards page for this campaign already exists. Open Rewards to finish it.");
      const userId = await getCurrentUserId();
      if (!userId) return bad("Unauthorized", 401);
      const rewardsId = await createRewardsDraft(ws, userId, acc, row.campaign.rewards);
      await prisma.$executeRaw`UPDATE growth.campaigns SET campaign = campaign || jsonb_build_object('rewardsCampaignId', ${rewardsId}::text), updated_at=now() WHERE id=${row.id}::uuid`;
      return ok({ rewardsCampaignId: rewardsId });
    }

    if (action === "status") {
      const status = text(body.status, 20);
      if (!(CAMPAIGN_STATUSES as readonly string[]).includes(status)) return bad("Unknown status.");
      await prisma.$executeRaw`UPDATE growth.campaigns SET status=${status}, updated_at=now() WHERE id=${row.id}::uuid`;
      return ok({ status });
    }
    return bad("Unknown action");
  });
}
