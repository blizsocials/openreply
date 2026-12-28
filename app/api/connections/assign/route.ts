import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";

const assignment = z.object({ connectionId: z.string().min(1), instagramAccountId: z.string().min(1).nullable() });

/** Associate an existing non-Meta connection with its client Instagram account. */
export async function PATCH(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) return NextResponse.json({ success: false, error: "Only owners and admins can assign accounts" }, { status: 403 });
  const parsed = assignment.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Choose an account and client" }, { status: 400 });
  const { connectionId, instagramAccountId } = parsed.data;
  const [connection, account] = await Promise.all([
    prisma.socialConnection.findFirst({ where: { id: connectionId, workspaceId: ctx.workspaceId }, select: { id: true } }),
    instagramAccountId ? prisma.instagramAccount.findFirst({ where: { id: instagramAccountId, workspaceId: ctx.workspaceId }, select: { id: true } }) : Promise.resolve(null),
  ]);
  if (!connection || (instagramAccountId && !account)) return NextResponse.json({ success: false, error: "Account not found in this workspace" }, { status: 404 });
  const updated = await prisma.socialConnection.update({
    where: { id: connection.id },
    data: { instagramAccountId },
    select: { id: true, instagramAccountId: true },
  });
  return NextResponse.json({ success: true, data: updated });
}
