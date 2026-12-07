import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { AdsNotConnectedError, getAdsReport } from "@/lib/meta/ads";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?adAccountId=act_…&since&until&prevSince&prevUntil
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const id = sp.get("adAccountId");
  const [since, until, ps, pu] = ["since", "until", "prevSince", "prevUntil"].map((k) => sp.get(k));
  if (!id || !/^act_\d+$/.test(id) || !since || !until || !ps || !pu) {
    return NextResponse.json({ success: false, error: "Choose an ad account and dates" }, { status: 400 });
  }
  try {
    return NextResponse.json({ success: true, data: await getAdsReport(workspaceId, id, since, until, ps, pu) }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (err) {
    const notConnected = err instanceof AdsNotConnectedError;
    return NextResponse.json({ success: false, notConnected, error: err instanceof Error ? err.message : "Meta request failed" }, { status: notConnected ? 409 : 500 });
  }
}
