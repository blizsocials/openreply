import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { newPortalToken } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";

export async function GET() {
  return withWorkspace(async (ws) => {
    const [links, approvals] = await Promise.all([
      prisma.portalLink.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: "asc" } }),
      prisma.postApproval.findMany({ where: { workspaceId: ws }, orderBy: { decidedAt: "desc" }, take: 50 }),
    ]);
    const posts = await prisma.scheduledPost.findMany({ where: { id: { in: approvals.map((a) => a.scheduledPostId) } }, select: { id: true, caption: true, scheduledAt: true, instagramAccountId: true, status: true } });
    const byId = new Map(posts.map((p) => [p.id, p]));
    return ok({ links, approvals: approvals.map((a) => ({ ...a, post: byId.get(a.scheduledPostId) ?? null })) });
  });
}

// POST { instagramAccountId, clientName } creates (or returns) the client's link.
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    const acct = await prisma.instagramAccount.findFirst({ where: { id: b.instagramAccountId, workspaceId: ws } });
    if (!acct) return bad("Choose a client");
    const existing = await prisma.portalLink.findFirst({ where: { workspaceId: ws, instagramAccountId: acct.id } });
    if (existing) return ok(existing);
    return ok(await prisma.portalLink.create({ data: { workspaceId: ws, instagramAccountId: acct.id, clientName: b.clientName || acct.name || acct.username, token: newPortalToken() } }));
  });
}

// PATCH { id, enabled?, weeklyEmailTo?, clientName?, rotate? }
export async function PATCH(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    const l = await prisma.portalLink.findFirst({ where: { id: b.id, workspaceId: ws } });
    if (!l) return bad("Not found", 404);
    return ok(await prisma.portalLink.update({
      where: { id: l.id },
      data: {
        ...(typeof b.enabled === "boolean" ? { enabled: b.enabled } : {}),
        ...(typeof b.weeklyEmailTo === "string" ? { weeklyEmailTo: b.weeklyEmailTo.trim() || null } : {}),
        ...(typeof b.clientName === "string" ? { clientName: b.clientName } : {}),
        ...(b.rotate ? { token: newPortalToken() } : {}),
      },
    }));
  });
}
