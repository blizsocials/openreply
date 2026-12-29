import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { linkedinAccessToken, linkedinOrganic } from "@/lib/connect/linkedin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?instagramAccountId=… (or ?clientName=… for a client with no Instagram)&since=…&until=… → organic LinkedIn Page results for that client.
// Organic only: LinkedIn ads are never mixed into these numbers.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const connectionId = sp.get("connectionId");
  const igId = sp.get("instagramAccountId");
  const since = sp.get("since"), until = sp.get("until");
  if (!since || !until) return NextResponse.json({ success: false, error: "Choose dates" }, { status: 400 });
  const ig = igId ? await prisma.instagramAccount.findFirst({ where: { id: igId, workspaceId }, select: { username: true } }) : null;
  const all = await prisma.socialConnection.findMany({ where: { workspaceId, platform: "linkedin" } });
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  // A client with no Instagram account is chosen by its client name.
  const clientName = sp.get("clientName");
  const conn = connectionId ? all.find((c) => c.id === connectionId) : clientName ? all.find((c) => !c.instagramAccountId && (c.clientName || c.name) === clientName) : all.find((c) => c.instagramAccountId === igId) ?? (ig ? all.find((c) => norm(c.clientName) === norm(ig.username) || norm(c.name) === norm(ig.username)) : undefined);
  if (!conn) return NextResponse.json({ success: false, error: "No LinkedIn Page is connected for this client yet. Send them a connect link from Clients." }, { status: 404 });
  try {
    const token = await linkedinAccessToken(conn.id);
    const from = new Date(`${since}T00:00:00+01:00`).getTime();
    const to = new Date(`${until}T23:59:59+01:00`).getTime();
    const organic = await linkedinOrganic(token, conn.externalId, from, to);
    return NextResponse.json({ success: true, data: { name: conn.name, organic } }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "LinkedIn request failed" }, { status: 500 });
  }
}

