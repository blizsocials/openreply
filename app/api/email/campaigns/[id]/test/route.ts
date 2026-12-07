import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { type Block, renderEmail, sendWith } from "@/lib/growth/email";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

// POST { to } sends a test copy; GET returns the HTML preview.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const { to } = await req.json();
    const c = await prisma.emailCampaign.findFirst({ where: { id, workspaceId: ws } });
    if (!c) return bad("Not found", 404);
    const s = c.senderId ? await prisma.emailSender.findFirst({ where: { id: c.senderId, workspaceId: ws } }) : null;
    if (!s) return bad("Choose who the email comes from first");
    const { html, text } = renderEmail({ blocks: (c.blocks ?? []) as Block[], preheader: c.preheader, fromName: s.fromName, vars: { first_name: "Diana", name: "Diana" } });
    await sendWith(s, { to: String(to), subject: `[Test] ${c.subject.replace(/\{\{\s*(first_name|name)\s*\}\}/g, "Diana")}`, html, text });
    return ok(true);
  });
}
