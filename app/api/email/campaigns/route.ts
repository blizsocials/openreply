import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return withWorkspace(async (ws) => ok(await prisma.emailCampaign.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: "desc" }, take: 200 })));
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json().catch(() => ({}));
    const from = b.duplicateOf ? await prisma.emailCampaign.findFirst({ where: { id: b.duplicateOf, workspaceId: ws } }) : null;
    const c = await prisma.emailCampaign.create({
      data: {
        workspaceId: ws, name: from ? `${from.name} (copy)` : b.name || "Untitled email", instagramAccountId: from?.instagramAccountId ?? (b.instagramAccountId || null), senderId: from?.senderId ?? null,
        subject: from?.subject ?? "", preheader: from?.preheader ?? "", audienceTags: from?.audienceTags ?? [],
        blocks: (from?.blocks as object) ?? [{ type: "heading", text: "Hi {{first_name}} 👋" }, { type: "text", text: "Write your message here. Use **bold** and [links](https://blizsocials.com)." }, { type: "button", label: "Find out more", url: "https://" }],
      },
    });
    return ok(c);
  });
}
