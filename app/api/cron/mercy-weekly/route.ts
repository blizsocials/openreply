import { NextRequest, NextResponse } from "next/server";
import { sendMercyWeeklyReports } from "@/lib/reports/mercy-weekly";

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET || process.env.NEXTAUTH_SECRET;
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const sent = await sendMercyWeeklyReports();
  return NextResponse.json({ success: true, data: { sent } });
}
