import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { withMember } from "@/lib/flows/http";
import { bad, ok } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

/** Approval state of Instagram campaigns (the campaigns themselves live in /api/automations). */
export async function GET() {
  return withMember(async (c) => {
    const rows = await prisma.$queryRaw<{ automation_id: string; review: string; note: string; built_by: string }[]>`SELECT automation_id, review, note, built_by FROM growth.auto_instagram WHERE workspace_id=${c.workspaceId} AND review<>''`;
    return ok({ canApprove: c.boss, items: rows.map((r) => ({ id: r.automation_id, review: r.review, note: r.note, builtBy: r.built_by })) });
  });
}

const body = z.object({ id: z.string().min(1).max(60), action: z.enum(["submit", "approve", "send_back"]), note: z.string().trim().max(500).default(""), builtBy: z.string().trim().max(60).default("") });
export async function POST(req: NextRequest) {
  return withMember(async (c) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad("Choose an automation.");
    const { id, action, note, builtBy } = p.data;
    const a = await prisma.automation.findFirst({ where: { id, workspaceId: c.workspaceId }, select: { id: true } });
    if (!a) return bad("That automation no longer exists.", 404);
    if (action !== "submit" && !c.boss) return bad("Only an admin can approve.", 403);
    if (action === "approve") await prisma.automation.update({ where: { id }, data: { isActive: true } });
    const review = action === "submit" ? "waiting" : action === "send_back" ? "sent_back" : "";
    await prisma.$executeRaw`INSERT INTO growth.auto_instagram(automation_id,workspace_id,review,note,built_by) VALUES(${id},${c.workspaceId},${review},${note},${builtBy})
      ON CONFLICT (automation_id) DO UPDATE SET review=EXCLUDED.review, note=EXCLUDED.note, built_by=CASE WHEN EXCLUDED.built_by='' THEN growth.auto_instagram.built_by ELSE EXCLUDED.built_by END, updated_at=now()`;
    return ok({ review });
  });
}
