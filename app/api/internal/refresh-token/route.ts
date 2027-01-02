import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { verifyRefreshRequest } from "@/lib/connect/refresh-on-web";
import { youtubeAccessToken } from "@/lib/connect/youtube";
import { driveAccessToken } from "@/lib/connect/gdrive";
import { linkedinAccessToken } from "@/lib/connect/linkedin";
import { pinterestAccessToken } from "@/lib/connect/pinterest";
import { xAccessToken } from "@/lib/connect/x";
import { googleBusinessAccessToken } from "@/lib/connect/google-business";
import { tiktokAccessToken } from "@/lib/connect/tiktok";
import { threadsAccessToken } from "@/lib/connect/threads";

export const runtime = "nodejs";

// Called by the worker (signed) to refresh a platform token with secrets that
// only the web app holds. The new token is saved to the connection; nothing is returned.
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { connectionId?: string; ts?: string; sig?: string };
  if (!body.connectionId || !body.ts || !body.sig || !verifyRefreshRequest(body.connectionId, body.ts, body.sig)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const c = await prisma.socialConnection.findUnique({ where: { id: body.connectionId }, select: { id: true, platform: true } });
  if (!c) return NextResponse.json({ error: "Connection not found" }, { status: 404 });
  const refreshers: Record<string, (connectionId: string) => Promise<string>> = { youtube: youtubeAccessToken, linkedin: linkedinAccessToken, pinterest: pinterestAccessToken, tiktok: tiktokAccessToken, threads: threadsAccessToken, google_business: googleBusinessAccessToken, x: xAccessToken, gdrive: (id) => driveAccessToken(id, 50 * 60_000) };
  const refresh = refreshers[String(c.platform)];
  if (!refresh) return NextResponse.json({ error: "This platform has no token to refresh" }, { status: 400 });
  try {
    await refresh(c.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Refresh failed" }, { status: 502 });
  }
}
