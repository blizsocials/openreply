import { randomUUID } from "crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

/** Replies the whole team shares. Kept with the workspace's settings, so no extra table is needed. */
const KEY = "team:inbox";
export type SavedReply = { id: string; title: string; text: string; client: string | null; uses: number };
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), id: z.string().max(60).optional(), title: z.string().trim().max(40), text: z.string().trim().min(1).max(1000), client: z.string().max(60).nullable() }),
  z.object({ action: z.literal("remove"), id: z.string().max(60) }),
  z.object({ action: z.literal("used"), id: z.string().max(60) }),
]);
const listOf = (s: unknown) => ((s as { replies?: SavedReply[] } | null)?.replies ?? []).filter((r) => r?.id && r.text);

export async function GET() {
  return withWorkspace(async (ws) => ok(listOf((await prisma.clientSetting.findUnique({ where: { workspaceId_clientKey: { workspaceId: ws, clientKey: KEY } }, select: { settings: true } }))?.settings)));
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad("Write the reply first");
    const b = p.data, where = { workspaceId_clientKey: { workspaceId: ws, clientKey: KEY } };
    await prisma.clientSetting.upsert({ where, create: { workspaceId: ws, clientKey: KEY, settings: { replies: [] } }, update: {} });
    const list = await prisma.$transaction(async (tx) => {
      // Lock the row so two people saving at once never lose each other's reply.
      await tx.$queryRaw`SELECT id FROM "ClientSetting" WHERE "workspaceId"=${ws} AND "clientKey"=${KEY} FOR UPDATE`;
      const row = await tx.clientSetting.findUnique({ where, select: { settings: true } });
      let all = listOf(row?.settings);
      if (b.action === "remove") all = all.filter((r) => r.id !== b.id);
      else if (b.action === "used") all = all.map((r) => (r.id === b.id ? { ...r, uses: r.uses + 1 } : r));
      else if (b.id && all.some((r) => r.id === b.id)) all = all.map((r) => (r.id === b.id ? { ...r, title: b.title, text: b.text, client: b.client } : r));
      else { if (all.length >= 200) throw new Error("200 saved replies is the most. Remove one first."); if (!all.some((r) => r.text === b.text && r.client === b.client)) all = [...all, { id: randomUUID(), title: b.title, text: b.text, client: b.client, uses: 0 }]; }
      await tx.clientSetting.update({ where, data: { settings: { ...((row?.settings as object | null) ?? {}), replies: all } as never } });
      return all;
    });
    return ok(list);
  });
}
