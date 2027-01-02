import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import type { Block } from "@/lib/growth/email-render";
import { gapsIn, untouched } from "@/lib/growth/email-ready";
import { importEmailHtml } from "@/lib/growth/sanitize-email";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return withWorkspace(async (ws) => {
    const [rows, agreed, senders] = await Promise.all([
      prisma.emailCampaign.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: "desc" }, take: 200 }),
      prisma.contact.count({ where: { workspaceId: ws, emailStatus: "subscribed", email: { not: null } } }),
      prisma.emailSender.count({ where: { workspaceId: ws } }),
    ]);
    // The designs themselves are heavy and the list does not show them.
    return ok({ agreed, senders, campaigns: rows.map(({ blocks, ...c }) => { const e = { ...c, blocks: blocks as Block[] | null }; return { ...c, gaps: gapsIn(e).length, untouched: untouched(e) }; }) });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json().catch(() => ({}));
    const from = b.duplicateOf ? await prisma.emailCampaign.findFirst({ where: { id: b.duplicateOf, workspaceId: ws } }) : null;
    const client = from?.instagramAccountId ?? (b.instagramAccountId || null);
    // Only this client's own senders may send for them; when there is one, it is chosen.
    const senders = from?.senderId ? [] : await prisma.emailSender.findMany({ where: { workspaceId: ws, instagramAccountId: client }, select: { id: true }, take: 2 });
    let given: Block[] | null = null;
    if (Array.isArray(b.blocks)) try { given = (b.blocks as Block[]).map((x) => (x?.type === "html" ? importEmailHtml(x.html ?? "") : x)); } catch (e) { return bad(e instanceof Error ? e.message : "Could not open that design."); }
    const c = await prisma.emailCampaign.create({
      data: {
        workspaceId: ws, name: from ? `${from.name} (copy)` : b.name || "Untitled email", instagramAccountId: client, senderId: from?.senderId ?? (senders.length === 1 ? senders[0].id : null),
        subject: from?.subject ?? String(b.subject ?? ""), preheader: from?.preheader ?? String(b.preheader ?? ""), audienceTags: from?.audienceTags ?? [],
        blocks: (from?.blocks as object) ?? given ?? [{ type: "heading", text: "Hi {{first_name}} 👋" }, { type: "text", text: "Write your message here. Use **bold** and [links](https://blizsocials.com)." }, { type: "button", label: "Find out more", url: "https://" }],
      },
    });
    return ok(c);
  });
}
