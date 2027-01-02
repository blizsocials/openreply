import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { queueCampaign } from "@/lib/growth/email";
import { ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// POST { scheduledAt? } starts sending, schedules it, or resumes a paused one.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const b = await req.json().catch(() => ({}));
    const c = await prisma.emailCampaign.findFirst({ where: { id, workspaceId: ws } });
    if (c?.status === "PAUSED") {
      await prisma.emailCampaign.update({ where: { id }, data: { status: "SENDING" } });
      return ok({ resumed: true });
    }
    return ok(await queueCampaign(ws, id, b.scheduledAt ? new Date(b.scheduledAt) : null, b.allowGaps === true));
  });
}
