import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { connectionForReport, reportDays } from "@/lib/connect/for-client";
import { tiktokResults } from "@/lib/connect/tiktok-results";
import { isZernio } from "@/lib/connect/zernio-tiktok";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?instagramAccountId=…|clientName=…|connectionId=…&since=…&until=… → the client's TikTok results, without adverts.
export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const days = reportDays(request.nextUrl.searchParams);
  if (!days) return NextResponse.json({ success: false, error: "Choose dates" }, { status: 400 });
  const conn = await connectionForReport(workspaceId, "tiktok", request.nextUrl.searchParams);
  if (!conn) return NextResponse.json({ success: false, error: "No TikTok account is connected for this client yet. Connect one in Clients." }, { status: 404 });
  const name = conn.handle ? `@${conn.handle}` : conn.name;
  if (!isZernio(conn.externalId)) return NextResponse.json({ success: false, error: `${name} is connected for posting only, so its numbers stay in the TikTok app.` }, { status: 409 });
  try {
    return NextResponse.json({ success: true, data: { name, results: await tiktokResults(conn.id, days.since, days.until) } }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "TikTok did not answer" }, { status: 502 });
  }
}
