import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { normEmail, normPhone } from "@/lib/growth/contacts";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const contact = await prisma.contact.findFirst({ where: { id, workspaceId: ws } });
    if (!contact) return bad("Not found", 404);
    const activity = await prisma.contactActivity.findMany({ where: { contactId: id }, orderBy: { at: "desc" }, take: 200 });
    return ok({ contact, activity });
  });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const b = await req.json();
    const c = await prisma.contact.findFirst({ where: { id, workspaceId: ws } });
    if (!c) return bad("Not found", 404);
    const data: Record<string, unknown> = {};
    if (typeof b.name === "string") data.name = b.name;
    if (typeof b.notes === "string") data.notes = b.notes;
    if (Array.isArray(b.tags)) data.tags = [...new Set(b.tags.map((t: string) => String(t).trim()).filter(Boolean))];
    if (b.email !== undefined) data.email = normEmail(b.email);
    if (b.phone !== undefined) data.phone = normPhone(b.phone);
    if (typeof b.whatsappOptIn === "boolean") data.whatsappOptIn = b.whatsappOptIn;
    if (b.emailStatus === "subscribed" || b.emailStatus === "unsubscribed") data.emailStatus = b.emailStatus;
    const updated = await prisma.contact.update({ where: { id }, data });
    return ok(updated);
  });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    await prisma.contactActivity.deleteMany({ where: { contactId: id, workspaceId: ws } });
    await prisma.contact.deleteMany({ where: { id, workspaceId: ws } });
    return ok(true);
  });
}
