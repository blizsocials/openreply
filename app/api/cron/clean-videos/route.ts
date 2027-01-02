import { NextRequest, NextResponse } from "next/server";
import { cleanPublishedVideos } from "@/lib/publishing/clean-videos";
import { warnWhenDriveFills } from "@/lib/publishing/drive-space";

export const maxDuration = 60;

// Daily: deletes stored videos 48 hours after every post using them is live.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET || process.env.NEXTAUTH_SECRET;
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const result = await cleanPublishedVideos();
  await warnWhenDriveFills().catch(() => undefined);
  return NextResponse.json({ success: true, data: result });
}
