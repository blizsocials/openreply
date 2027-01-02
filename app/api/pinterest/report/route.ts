import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { pinterestAccessToken, pinterestOrganic, pinterestPaid, pinterestRecentPins } from "@/lib/connect/pinterest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?instagramAccountId=… (or ?clientName=… for a client with no Instagram)&since=…&until=…
// → the client's Pinterest account: organic results, paid results per ad account (never
// added together), and its latest Pins.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const igId = sp.get("instagramAccountId");
  const clientName = sp.get("clientName");
  const connectionId = sp.get("connectionId");
  const since = sp.get("since"), until = sp.get("until");
  if (!since || !until) return NextResponse.json({ success: false, error: "Choose dates" }, { status: 400 });
  const ig = igId ? await prisma.instagramAccount.findFirst({ where: { id: igId, workspaceId }, select: { username: true } }) : null;
  const all = (await prisma.socialConnection.findMany({ where: { workspaceId, platform: "pinterest" } })) as Array<{ id: string; instagramAccountId: string | null; clientName: string; name: string; handle: string | null }>;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const conn = connectionId ? all.find((c) => c.id === connectionId) : clientName
    ? all.find((c) => !c.instagramAccountId && (c.clientName || c.name) === clientName)
    : all.find((c) => c.instagramAccountId === igId) ?? (ig ? all.find((c) => norm(c.clientName) === norm(ig.username) || norm(c.name) === norm(ig.username)) : undefined);
  if (!conn) return NextResponse.json({ success: false, error: "No Pinterest account is connected for this client yet. Send them a connect link from Clients." }, { status: 404 });
  try {
    const token = await pinterestAccessToken(conn.id);
    let note: string | null = null;
    if (sp.get("organicOnly") === "1") {
      const organic = await pinterestOrganic(token, since, until).catch((e) => { note = e instanceof Error ? e.message : "Pinterest returned no organic data"; return null; });
      return NextResponse.json(
        { success: true, data: { name: conn.handle ?? conn.name, organic, note } },
        { headers: { "Cache-Control": "private, max-age=600" } },
      );
    }
    const [organic, paid, recent] = await Promise.all([
      pinterestOrganic(token, since, until).catch((e) => { note = e instanceof Error ? e.message : "Pinterest returned no organic data"; return null; }),
      pinterestPaid(token, since, until),
      pinterestRecentPins(token),
    ]);
    return NextResponse.json(
      { success: true, data: { name: conn.handle ?? conn.name, organic, paid, note, boards: recent.boards, pins: recent.pins } },
      { headers: { "Cache-Control": "private, max-age=600" } },
    );
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "Pinterest request failed" }, { status: 500 });
  }
}


