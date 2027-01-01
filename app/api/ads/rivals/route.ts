import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
/** Competitors whose ads we study, and the ideas worth learning from. */
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const account = req.nextUrl.searchParams.get("account") ?? "";
    const [rivals, ideas] = await Promise.all([
      prisma.$queryRaw`SELECT id, name, website, country, account_id AS "accountId", checked_at AS "checkedAt" FROM growth.ad_rivals WHERE workspace_id=${ws} AND (account_id='' OR account_id=${account}) ORDER BY created_at`,
      prisma.$queryRaw`SELECT id, rival_id AS "rivalId", network, brand, url, hook, offer, kind, lesson, to_char(running_since,'YYYY-MM-DD') AS "runningSince", created_at AS "createdAt" FROM growth.ad_ideas WHERE workspace_id=${ws} AND (account_id='' OR account_id=${account}) ORDER BY running_since ASC NULLS LAST, created_at DESC LIMIT 200`,
    ]);
    return ok({ rivals, ideas });
  });
}
const link = z.string().trim().max(900).refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Paste the full link, starting with https://").default("");
const body = z.discriminatedUnion("what", [
  z.object({ what: z.literal("rival"), account: z.string().max(40).default(""), name: z.string().trim().min(2, "Type the brand name").max(120), website: z.string().trim().max(200).default(""), country: z.string().regex(/^([A-Z]{2}|ALL)$/).default("NG") }),
  z.object({ what: z.literal("idea"), account: z.string().max(40).default(""), rivalId: z.string().max(60).nullish(), network: z.string().max(20).default("meta"), brand: z.string().trim().max(120).default(""), url: link, hook: z.string().trim().min(3, "Write the first words of the ad").max(400), offer: z.string().trim().max(300).default(""), kind: z.string().trim().max(40).default(""), lesson: z.string().trim().max(600).default(""), runningSince: z.union([z.literal(""), z.iso.date()]).default("") }),
  z.object({ what: z.literal("checked"), id: z.string().max(60) }),
]);
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad(p.error.issues[0]?.message ?? "Check the details");
    const d = p.data, id = randomUUID();
    if (d.what === "checked") { await prisma.$executeRaw`UPDATE growth.ad_rivals SET checked_at=now() WHERE id=${d.id} AND workspace_id=${ws}`; return ok({}); }
    if (d.what === "rival") await prisma.$executeRaw`INSERT INTO growth.ad_rivals(id,workspace_id,account_id,name,website,country) VALUES(${id},${ws},${d.account},${d.name},${d.website},${d.country})`;
    else {
      const [own] = d.rivalId ? await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM growth.ad_rivals WHERE id=${d.rivalId} AND workspace_id=${ws}` : [];
      await prisma.$executeRaw`INSERT INTO growth.ad_ideas(id,workspace_id,account_id,rival_id,network,brand,url,hook,offer,kind,lesson,running_since) VALUES(${id},${ws},${d.account},${own?.id ?? null},${d.network},${d.brand},${d.url},${d.hook},${d.offer},${d.kind},${d.lesson},${d.runningSince || null}::date)`;
    }
    return ok({ id });
  });
}
export async function DELETE(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (req.nextUrl.searchParams.get("what") === "rival") await prisma.$executeRaw`DELETE FROM growth.ad_rivals WHERE id=${id} AND workspace_id=${ws}`;
    else await prisma.$executeRaw`DELETE FROM growth.ad_ideas WHERE id=${id} AND workspace_id=${ws}`;
    return ok({ removed: true });
  });
}
