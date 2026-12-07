import { NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { AdsNotConnectedError, listAdAccounts } from "@/lib/meta/ads";

export const dynamic = "force-dynamic";

export async function GET() {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ success: true, data: await listAdAccounts(workspaceId) }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (err) {
    const notConnected = err instanceof AdsNotConnectedError || /ads_read|\(#200\)|permission/i.test(String(err));
    return NextResponse.json(
      { success: false, notConnected, error: notConnected ? "Paid ads needs one more step: reconnect Facebook so the tool can read ad accounts." : err instanceof Error ? err.message : "Meta request failed" },
      { status: notConnected ? 409 : 500 }
    );
  }
}
