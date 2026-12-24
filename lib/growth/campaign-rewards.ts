import { config } from "@/app/api/rewards/[...path]/campaign-rules";
import { prisma } from "@/lib/db/client";
import type { RewardsSetup } from "./campaigns";

/**
 * "Set up in Rewards": turns a campaign's Rewards setup into a draft Rewards
 * page for the same client, using the Rewards builder's own rules, so staff
 * only check the design and publish. Nothing goes public from here.
 */

/** The Rewards builder's input for a campaign's setup (exported for tests). */
export function rewardsInput(setup: RewardsSetup, brandName: string): Record<string, unknown> {
  return {
    type: setup.type,
    title: setup.title,
    copy: setup.copy,
    days: setup.days,
    ...(setup.reward ? { reward: setup.reward } : {}),
    ...(setup.question ? { question: setup.question } : {}),
    ...(setup.options ? { options: setup.options } : {}),
    ...(setup.answers ? { answers: setup.answers } : {}),
    ...(setup.fields ? { fields: setup.fields } : {}),
    collect: setup.collect ?? ["name", "phone"],
    brandName: brandName.slice(0, 60),
  };
}

/** Checks a setup against the Rewards builder rules; returns its config or null. */
export function rewardsConfig(setup: RewardsSetup, brandName: string) {
  return config(rewardsInput(setup, brandName));
}

/**
 * Creates the draft. Uses the Rewards client linked to this Instagram account,
 * creating one if needed; both steps only work for people allowed to manage
 * Rewards in this workspace.
 */
export async function createRewardsDraft(ws: string, userId: string, acc: { id: string; username: string; name: string | null }, setup: RewardsSetup): Promise<string> {
  const brand = acc.name || acc.username;
  const rules = rewardsConfig(setup, brand);
  if (!rules) throw new Error("This campaign's Rewards setup is not complete enough to build. Set it up in Rewards by hand.");
  const [allowed] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT rewards.can_manage(${ws},${userId}) AS ok`;
  if (!allowed?.ok) throw new Error("Only the Rewards owner account can create Rewards pages during the trial. Sign in as blizsocials@gmail.com.");
  let [client] = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM rewards.clients WHERE workspace_id=${ws} AND instagram_account_id=${acc.id} ORDER BY name LIMIT 1`;
  if (!client) {
    [client] = await prisma.$queryRaw<{ id: string }[]>`INSERT INTO rewards.clients(workspace_id,name,instagram_account_id) VALUES(${ws},${brand.slice(0, 160)},${acc.id}) RETURNING id`;
  }
  const [made] = await prisma.$queryRaw<{ campaign_id: string }[]>`
    WITH campaign AS (
      INSERT INTO rewards.campaigns(workspace_id,client_id,title) VALUES(${ws},${client.id}::uuid,${rules.title}) RETURNING id
    ) INSERT INTO rewards.revisions(campaign_id,revision,customer_page) SELECT id,1,${JSON.stringify(rules)}::jsonb FROM campaign RETURNING campaign_id`;
  return made.campaign_id;
}
