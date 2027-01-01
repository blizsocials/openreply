import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { createInstagramContext } from "@/lib/instagram/context";
import { getAllUserMedia } from "@/lib/instagram/provider";
import { bestSlots } from "@/lib/schedule/best-times";
import { rankPosts } from "@/lib/schedule/best-posts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?client=<instagram account id>: their strongest past posts, and their best times.
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const account = await prisma.instagramAccount.findFirst({ where: { id: req.nextUrl.searchParams.get("client") ?? "", workspaceId: ws } });
    if (!account) return bad("Client not found", 404);
    const media = await getAllUserMedia({ context: await createInstagramContext(account), max: 200 }).catch(() => null);
    if (!media) return bad("Instagram did not answer for this client. If it keeps happening, check their sign-in on the Clients page.", 502);
    const [again, reach] = await Promise.all([
      prisma.scheduledPost.findMany({ where: { workspaceId: ws, instagramAccountId: account.id, planId: { startsWith: "again:" }, scheduledAt: { gte: new Date(Date.now() - 60 * 86_400_000) } }, select: { planId: true, scheduledAt: true } }),
      prisma.$queryRaw<{ media_id: string; reach: number | null }[]>`SELECT media_id, reach::float8 AS reach FROM growth.post_results WHERE workspace_id=${ws} AND instagram_account_id=${account.id}`.catch(() => []),
    ]);
    const back = new Map(again.map((a) => [a.planId!.slice(6), a.scheduledAt.toISOString()])), seen = new Map(reach.map((r) => [r.media_id, r.reach]));
    return ok({ looked: media.length, slots: bestSlots(media), posts: rankPosts(media).map((p) => ({ ...p, reach: seen.get(p.id) ?? null, again: back.get(p.id) ?? null })) }, { headers: { "Cache-Control": "private, max-age=600" } });
  });
}
