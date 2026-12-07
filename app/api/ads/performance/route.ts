import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { getPerformance } from "@/lib/meta/ads-insights";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const ws = await getCurrentWorkspaceId();
  if (!ws) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const [id, since, until, ps, pu] = ["adAccountId", "since", "until", "prevSince", "prevUntil"].map((k) => sp.get(k) ?? "");
  if (!since || !until || !ps || !pu) return NextResponse.json({ success: false, error: "Choose dates" }, { status: 400 });
  try {
    if (sp.get("debug") === "1") {
      const { debugAds } = await import("@/lib/meta/ads-insights");
      return NextResponse.json({ success: true, data: await debugAds(ws, id, since, until) });
    }
    return NextResponse.json({ success: true, data: await getPerformance(ws, id, since, until, ps, pu) }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });
  }
}
