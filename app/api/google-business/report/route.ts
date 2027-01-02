import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { connectionForReport, reportDays } from "@/lib/connect/for-client";
import { googleBusinessResults } from "@/lib/connect/google-business-results";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?instagramAccountId=…|clientName=…|connectionId=…&since=…&until=… → how people found the client on Google and what they did.
export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const days = reportDays(request.nextUrl.searchParams);
  if (!days) return NextResponse.json({ success: false, error: "Choose dates" }, { status: 400 });
  const conn = await connectionForReport(workspaceId, "google_business", request.nextUrl.searchParams);
  if (!conn) return NextResponse.json({ success: false, error: "No Google Business profile is connected for this client yet. Connect one in Clients." }, { status: 404 });
  try {
    return NextResponse.json({ success: true, data: { name: conn.name, results: await googleBusinessResults(conn.id, days.since, days.until) } }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "Google did not answer" }, { status: 502 });
  }
}
