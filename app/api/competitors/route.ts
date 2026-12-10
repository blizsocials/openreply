import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { refreshCompetitor } from "@/lib/growth/competitors";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?client  → competitors with history; GET ?id → one competitor with posts
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const sp = req.nextUrl.searchParams;
    const id = sp.get("id");
    if (id) {
      const c = await prisma.competitor.findFirst({ where: { id, workspaceId: ws } });
      if (!c) return bad("Not found", 404);
      const snaps = await prisma.competitorSnapshot.findMany({ where: { competitorId: id }, orderBy: { date: "desc" }, take: 120 });
      return ok({ competitor: c, snaps: snaps.reverse() });
    }
    const client = sp.get("client");
    const list = await prisma.competitor.findMany({ where: { workspaceId: ws, ...(client ? { instagramAccountId: client } : {}) }, orderBy: { followers: "desc" } });
    const snaps = await prisma.competitorSnapshot.findMany({ where: { competitorId: { in: list.map((c) => c.id) } }, orderBy: { date: "asc" }, select: { competitorId: true, date: true, followers: true, postsLast7: true, avgLikes: true, avgComments: true } });
    const alerts = await prisma.operationalEvent.findMany({ where: { workspaceId: ws, source: "SYSTEM", payload: { path: ["kind"], equals: "competitor_alert" } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, message: true, createdAt: true } });
    return ok({ list: list.map((c) => ({ ...c, history: snaps.filter((s) => s.competitorId === c.id) })), alerts });
  });
}

// POST { username, instagramAccountId } adds and checks at once; POST { id, refresh: true } re-checks
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    if (b.refresh && b.id) {
      const c = await prisma.competitor.findFirst({ where: { id: b.id, workspaceId: ws } });
      if (!c) return bad("Not found", 404);
      await refreshCompetitor(c.id);
      return ok(await prisma.competitor.findUnique({ where: { id: c.id } }));
    }
    const username = String(b.username ?? "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "").toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(username)) return bad("Enter an Instagram username");
    const instagramAccountId = b.instagramAccountId || null;
    const existing = await prisma.competitor.findFirst({ where: { workspaceId: ws, instagramAccountId, username } });
    const c = existing ?? (await prisma.competitor.create({ data: { workspaceId: ws, instagramAccountId, username } }));
    await refreshCompetitor(c.id);
    const fresh = await prisma.competitor.findUnique({ where: { id: c.id } });
    if (fresh?.error && !fresh.followers) {
      await prisma.competitor.delete({ where: { id: c.id } });
      return bad(fresh.error);
    }
    return ok(fresh);
  });
}

export async function DELETE(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const id = req.nextUrl.searchParams.get("id") ?? "";
    const c = await prisma.competitor.findFirst({ where: { id, workspaceId: ws } });
    if (c) {
      await prisma.competitorSnapshot.deleteMany({ where: { competitorId: id } });
      await prisma.competitor.delete({ where: { id } });
    }
    return ok(true);
  });
}
