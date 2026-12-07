import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { formatHistory } from "@/lib/meta/ads-insights";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const ws = await getCurrentWorkspaceId();
  if (!ws) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ success: true, data: await formatHistory(ws, req.nextUrl.searchParams.get("adAccountId") ?? "") }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });
  }
}
