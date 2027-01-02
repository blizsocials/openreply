import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { importEmailHtml } from "@/lib/growth/sanitize-email";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** People who agreed to emails, in this client's list, with any of the chosen tags. */
const audienceOf = (ws: string, c: { instagramAccountId: string | null; audienceTags: string[] }) => prisma.contact.count({ where: { workspaceId: ws, emailStatus: "subscribed", email: { not: null }, ...(c.instagramAccountId ? { instagramAccountId: c.instagramAccountId } : {}), ...(c.audienceTags.length ? { tags: { hasSome: c.audienceTags } } : {}) } });

export async function GET(_r: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const c = await prisma.emailCampaign.findFirst({ where: { id, workspaceId: ws } });
    if (!c) return bad("Not found", 404);
    const audience = await audienceOf(ws, c);
    const recent = c.status === "DRAFT" ? [] : await prisma.emailSend.findMany({ where: { campaignId: id }, orderBy: [{ clickedAt: { sort: "desc", nulls: "last" } }, { openedAt: { sort: "desc", nulls: "last" } }], take: 100, select: { email: true, status: true, sentAt: true, openedAt: true, clickedAt: true, error: true } });
    return ok({ campaign: c, audience, recent });
  });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const c = await prisma.emailCampaign.findFirst({ where: { id, workspaceId: ws } });
    if (!c) return bad("Not found", 404);
    if (c.status !== "DRAFT") return bad("This email has already been sent or scheduled");
    const b = await req.json();
    const data: Record<string, unknown> = {};
    for (const k of ["name", "subject", "preheader"] as const) if (typeof b[k] === "string") data[k] = b[k];
    if ("senderId" in b) data.senderId = b.senderId || null;
    if ("instagramAccountId" in b) data.instagramAccountId = b.instagramAccountId || null;
    if (Array.isArray(b.audienceTags)) data.audienceTags = b.audienceTags;
    if (Array.isArray(b.blocks)) {
      try {
        data.blocks = b.blocks.map((block: { type?: string; html?: string }) => block?.type === "html" ? importEmailHtml(block.html ?? "") : block);
      } catch (error) {
        return bad(error instanceof Error ? error.message : "Could not save the email design.");
      }
    }
    const saved = await prisma.emailCampaign.update({ where: { id }, data });
    return ok({ campaign: saved, audience: await audienceOf(ws, saved) });
  });
}

export async function DELETE(_r: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const c = await prisma.emailCampaign.findFirst({ where: { id, workspaceId: ws } });
    if (!c) return bad("Not found", 404);
    if (c.status === "SENDING" || c.status === "SCHEDULED") {
      await prisma.emailCampaign.update({ where: { id }, data: { status: "PAUSED" } });
      return ok({ paused: true });
    }
    await prisma.emailSend.deleteMany({ where: { campaignId: id } });
    await prisma.emailCampaign.delete({ where: { id } });
    return ok(true);
  });
}
