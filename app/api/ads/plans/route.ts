import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { withMember } from "@/lib/flows/http";
import { bad, ok } from "@/lib/growth/http";
import { checkPlan, NETWORKS, planSchema, type Network, type Plan } from "@/lib/ads/plan";
import { setStatus } from "@/lib/meta/ads-tools";
import { createMetaCampaign } from "@/lib/meta/create-ad";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Row = { id: string; network: Network; accountId: string; name: string; mode: "easy" | "detailed"; config: Plan; status: "draft" | "creating" | "created" | "on"; campaignId: string; updatedAt: Date };

const one = async (ws: string, id: string) => (await prisma.$queryRaw<Row[]>`SELECT id, network, account_id AS "accountId", name, mode, config, status, campaign_id AS "campaignId", updated_at AS "updatedAt" FROM growth.ad_plans WHERE workspace_id=${ws} AND id=${id}`)[0];

export async function GET(req: NextRequest) {
  return withMember(async (c) => {
    const id = req.nextUrl.searchParams.get("id");
    if (id) { const r = await one(c.workspaceId, id); return r ? ok({ ...r, config: planSchema.parse(r.config) }) : bad("That ad no longer exists.", 404); }
    return ok(await prisma.$queryRaw`SELECT id, network, account_id AS "accountId", name, status, campaign_id AS "campaignId", updated_at AS "updatedAt", (config->>'budget')::float8 AS budget, config->'versions'->0->>'mediaUrl' AS "mediaUrl", config->'versions'->0->>'kind' AS kind FROM growth.ad_plans WHERE workspace_id=${c.workspaceId} ORDER BY updated_at DESC LIMIT 100`);
  });
}

const save = z.object({ id: z.string().max(60).optional(), network: z.enum(NETWORKS), accountId: z.string().max(40).default(""), name: z.string().trim().min(1, "Give the ad a name").max(120), mode: z.enum(["easy", "detailed"]), config: planSchema, create: z.boolean().default(false) });
export async function POST(req: NextRequest) {
  return withMember(async (c) => {
    const p = save.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad(p.error.issues[0]?.message ?? "Check the details");
    const d = p.data, id = d.id ?? randomUUID();
    if (d.id) {
      // A build that was cut off halfway can be tried again.
      await prisma.$executeRaw`UPDATE growth.ad_plans SET status='draft' WHERE id=${d.id} AND workspace_id=${c.workspaceId} AND status='creating' AND updated_at < now() - interval '10 minutes'`;
      const before = await one(c.workspaceId, d.id);
      if (!before) return bad("That ad no longer exists.", 404);
      if (before.status !== "draft") return bad("This ad is already on Meta. Make a copy to change it.", 409);
      await prisma.$executeRaw`UPDATE growth.ad_plans SET network=${d.network}, account_id=${d.accountId}, name=${d.name}, mode=${d.mode}, config=${JSON.stringify(d.config)}::jsonb, updated_at=now() WHERE id=${id} AND workspace_id=${c.workspaceId} AND status='draft'`;
    } else await prisma.$executeRaw`INSERT INTO growth.ad_plans(id,workspace_id,network,account_id,name,mode,config) VALUES(${id},${c.workspaceId},${d.network},${d.accountId},${d.name},${d.mode},${JSON.stringify(d.config)}::jsonb)`;
    if (!d.create) return ok({ id, status: "draft" });
    if (d.network !== "meta") return Response.json({ success: false, saved: true, id, error: "Saved. This network is not connected for launching yet." }, { status: 409 });
    const stop = checkPlan("meta", d.config).find((x) => x.stop);
    if (stop) return Response.json({ success: false, saved: true, id, error: stop.text }, { status: 409 });
    // Only one press can build it, however many times the button is tapped.
    const claimed = await prisma.$executeRaw`UPDATE growth.ad_plans SET status='creating', updated_at=now() WHERE id=${id} AND workspace_id=${c.workspaceId} AND status='draft'`;
    if (!claimed) return bad("This ad is already being built.", 409);
    try {
      const r = await createMetaCampaign(c.workspaceId, d.accountId, d.name, d.config);
      await prisma.$executeRaw`UPDATE growth.ad_plans SET status='created', campaign_id=${r.campaignId}, updated_at=now() WHERE id=${id}`;
      return ok({ id, status: "created", ...r });
    } catch (e) {
      await prisma.$executeRaw`UPDATE growth.ad_plans SET status='draft' WHERE id=${id}`;
      return Response.json({ success: false, saved: true, id, error: e instanceof Error ? e.message : "Meta did not accept it" }, { status: 502 });
    }
  });
}

/** Turn a built campaign on or off, or copy a plan. */
export async function PATCH(req: NextRequest) {
  return withMember(async (c) => {
    const b = (await req.json().catch(() => null)) as { id?: string; action?: string } | null;
    const r = b?.id ? await one(c.workspaceId, b.id) : null;
    if (!r) return bad("That ad no longer exists.", 404);
    if (b?.action === "copy") {
      const id = randomUUID();
      await prisma.$executeRaw`INSERT INTO growth.ad_plans(id,workspace_id,network,account_id,name,mode,config) VALUES(${id},${c.workspaceId},${r.network},${r.accountId},${`${r.name} copy`.slice(0, 120)},${r.mode},${JSON.stringify(r.config)}::jsonb)`;
      return ok({ id });
    }
    if (!r.campaignId || (b?.action !== "on" && b?.action !== "off")) return bad("Build the ad first.");
    await setStatus(c.workspaceId, r.campaignId, b.action === "on" ? "ACTIVE" : "PAUSED");
    await prisma.$executeRaw`UPDATE growth.ad_plans SET status=${b.action === "on" ? "on" : "created"}, updated_at=now() WHERE id=${r.id}`;
    return ok({ status: b.action === "on" ? "on" : "created" });
  });
}

export async function DELETE(req: NextRequest) {
  return withMember(async (c) => {
    const n = await prisma.$executeRaw`DELETE FROM growth.ad_plans WHERE id=${req.nextUrl.searchParams.get("id") ?? ""} AND workspace_id=${c.workspaceId} AND status='draft'`;
    return n ? ok({ removed: true }) : bad("Only saved drafts can be removed here. Pause the campaign instead.");
  });
}
