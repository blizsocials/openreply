import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { getWorkspaceInstagramAccount } from "@/lib/instagram-accounts";
import { createInstagramContext } from "@/lib/instagram/context";
import { getAllUserMedia } from "@/lib/instagram/provider";
import { bestSlots } from "@/lib/schedule/best-times";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// GET ?instagramAccountId=… → the client's best weekday and hour slots (Lagos time),
// from their last 120 Instagram posts.
export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const id = request.nextUrl.searchParams.get("instagramAccountId");
  if (!id) return NextResponse.json({ success: true, data: { slots: [], basedOn: 0 } });
  const account = await getWorkspaceInstagramAccount(workspaceId, id);
  if (!account) return NextResponse.json({ success: true, data: { slots: [], basedOn: 0 } });
  try {
    const context = await createInstagramContext(account);
    const media = await getAllUserMedia({ context, max: 120 });
    return NextResponse.json(
      { success: true, data: { slots: bestSlots(media), basedOn: media.length } },
      { headers: { "Cache-Control": "private, max-age=21600" } },
    );
  } catch {
    return NextResponse.json({ success: true, data: { slots: [], basedOn: 0 } });
  }
}
