import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { isValidZone } from "@/lib/schedule/time-zone";

export const runtime = "nodejs";

// GET → every client's settings in this workspace, keyed by client
// (Instagram account id, or "conn:<client name>" for a client with no Instagram).
export async function GET() {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const rows = await prisma.clientSetting.findMany({ where: { workspaceId }, select: { clientKey: true, timeZone: true } });
  return NextResponse.json({ success: true, data: Object.fromEntries(rows.map((r: { clientKey: string; timeZone: string | null }) => [r.clientKey, { timeZone: r.timeZone }])) });
}

const body = z.object({
  clientKey: z.string().min(1).max(200),
  timeZone: z.string().max(64).nullable(),
});

// PUT { clientKey, timeZone } → saves one client's time zone (null means Lagos).
export async function PUT(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Choose a client and a time zone" }, { status: 400 });
  const { clientKey, timeZone } = parsed.data;
  if (timeZone && !isValidZone(timeZone)) return NextResponse.json({ success: false, error: "Unknown time zone" }, { status: 400 });
  const known = clientKey.startsWith("conn:")
    ? await prisma.socialConnection.count({ where: { workspaceId, instagramAccountId: null, OR: [{ clientName: clientKey.slice(5) }, { clientName: "", name: clientKey.slice(5) }] } })
    : await prisma.instagramAccount.count({ where: { workspaceId, id: clientKey } });
  if (!known) return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
  const zone = timeZone && timeZone !== "Africa/Lagos" ? timeZone : null;
  await prisma.clientSetting.upsert({
    where: { workspaceId_clientKey: { workspaceId, clientKey } },
    create: { workspaceId, clientKey, timeZone: zone },
    update: { timeZone: zone },
  });
  return NextResponse.json({ success: true, data: { clientKey, timeZone: zone } });
}
