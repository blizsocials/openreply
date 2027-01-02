import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { encryptToken } from "@/lib/meta/oauth";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";

export async function POST(request: NextRequest) {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  if (!canManageWorkspace(context.role)) {
    return NextResponse.json(
      { success: false, error: "Only owners and admins can disconnect accounts" },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const id = typeof body.instagramAccountId === "string" ? body.instagramAccountId : "";
  // Never "all of them" by accident, and never a delete: removing the row would take the client's
  // automations, messages and results with it. We only give up the key. Signing in again puts it back.
  if (!id) return NextResponse.json({ success: false, error: "Choose which account to disconnect." }, { status: 400 });
  const { count } = await prisma.instagramAccount.updateMany({
    where: { workspaceId: context.workspaceId, id },
    data: { accessToken: encryptToken("disconnected"), tokenExpiresAt: new Date(), webhookSubscribed: false },
  });
  return count ? NextResponse.json({ success: true }) : NextResponse.json({ success: false, error: "That account is not here any more." }, { status: 404 });
}
