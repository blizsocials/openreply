import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { isValidZone } from "@/lib/schedule/time-zone";

export const runtime = "nodejs";

export type ClientPrefs = { timeZone: string | null; portalFeed: boolean };

// GET → every client's settings in this workspace, keyed by client
// (Instagram account id, or "conn:<client name>" for a client with no Instagram).
export async function GET() {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const rows = await prisma.clientSetting.findMany({ where: { workspaceId }, select: { clientKey: true, timeZone: true, settings: true } });
  return NextResponse.json({
    success: true,
    data: Object.fromEntries(rows.map((r: { clientKey: string; timeZone: string | null; settings: unknown }) => [r.clientKey, { timeZone: r.timeZone, portalFeed: !!(r.settings as { portalFeed?: boolean } | null)?.portalFeed } satisfies ClientPrefs])),
  });
}

const body = z.object({
  clientKey: z.string().min(1).max(200),
  /** Null means Lagos. Leave out to keep the current zone. */
  timeZone: z.string().max(64).nullable().optional(),
  /** Show this client their Instagram grid in their portal. */
  portalFeed: z.boolean().optional(),
});

// PUT { clientKey, timeZone?, portalFeed? } → saves one client's settings; anything left out stays as it is.
export async function PUT(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Choose a client and a setting" }, { status: 400 });
  const { clientKey, timeZone, portalFeed } = parsed.data;
  if (timeZone && !isValidZone(timeZone)) return NextResponse.json({ success: false, error: "Unknown time zone" }, { status: 400 });
  if (portalFeed !== undefined && clientKey.startsWith("conn:")) return NextResponse.json({ success: false, error: "The feed preview needs the client's Instagram connected" }, { status: 400 });
  const known = clientKey.startsWith("conn:")
    ? await prisma.socialConnection.count({ where: { workspaceId, instagramAccountId: null, OR: [{ clientName: clientKey.slice(5) }, { clientName: "", name: clientKey.slice(5) }] } })
    : await prisma.instagramAccount.count({ where: { workspaceId, id: clientKey } });
  if (!known) return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
  const current = await prisma.clientSetting.findUnique({ where: { workspaceId_clientKey: { workspaceId, clientKey } }, select: { timeZone: true, settings: true } });
  const zone = timeZone === undefined ? current?.timeZone ?? null : timeZone && timeZone !== "Africa/Lagos" ? timeZone : null;
  const settings = { ...((current?.settings as Record<string, unknown> | null) ?? {}), ...(portalFeed !== undefined ? { portalFeed } : {}) };
  await prisma.clientSetting.upsert({
    where: { workspaceId_clientKey: { workspaceId, clientKey } },
    // Plain JSON (booleans and strings); cast for Prisma's JSON input type.
    create: { workspaceId, clientKey, timeZone: zone, settings: settings as never },
    update: { timeZone: zone, settings: settings as never },
  });
  return NextResponse.json({ success: true, data: { clientKey, timeZone: zone, portalFeed: !!settings.portalFeed } });
}
