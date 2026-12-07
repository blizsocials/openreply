import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { connectNumber, discoverNumbers, listTemplates, sendText, startBroadcast } from "@/lib/growth/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET ?view=numbers | discover | threads&connectionId | thread&connectionId&waId | templates&connectionId | broadcasts
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const sp = req.nextUrl.searchParams;
    const view = sp.get("view");
    const connectionId = sp.get("connectionId") ?? "";
    if (view === "numbers") {
      const rows = await prisma.socialConnection.findMany({ where: { workspaceId: ws, platform: "whatsapp" }, select: { id: true, name: true, handle: true, clientName: true, instagramAccountId: true, externalId: true } });
      return ok(rows);
    }
    if (view === "discover") return ok(await discoverNumbers(ws));
    if (view === "threads") {
      const msgs = await prisma.whatsAppMessage.findMany({ where: { workspaceId: ws, connectionId, NOT: { type: { startsWith: "broadcast:" } } }, orderBy: { at: "desc" }, take: 2000 });
      const threads = new Map<string, { waId: string; name: string; last: string; at: Date; unreadIn: boolean; lastInAt: Date | null }>();
      for (const m of msgs) {
        const t = threads.get(m.waId);
        if (!t) threads.set(m.waId, { waId: m.waId, name: m.contactName, last: m.text, at: m.at, unreadIn: m.direction === "in", lastInAt: m.direction === "in" ? m.at : null });
        else {
          if (!t.name && m.contactName) t.name = m.contactName;
          if (!t.lastInAt && m.direction === "in") t.lastInAt = m.at;
        }
      }
      return ok([...threads.values()]);
    }
    if (view === "thread") return ok(await prisma.whatsAppMessage.findMany({ where: { workspaceId: ws, connectionId, waId: sp.get("waId") ?? "" }, orderBy: { at: "asc" }, take: 500 }));
    if (view === "templates") return ok(await listTemplates(ws, connectionId));
    if (view === "broadcasts") return ok(await prisma.whatsAppBroadcast.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: "desc" }, take: 100 }));
    return bad("Unknown view");
  });
}

// POST { action: connect | send | broadcast | start, ... }
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    if (b.action === "connect") return ok(await connectNumber(ws, b));
    if (b.action === "send") return ok(await sendText(ws, b.connectionId, String(b.to).replace(/\D/g, ""), String(b.text ?? "").slice(0, 4096)));
    if (b.action === "broadcast") {
      if (!b.connectionId || !b.templateName) return bad("Choose a number and an approved template");
      return ok(await prisma.whatsAppBroadcast.create({ data: { workspaceId: ws, connectionId: b.connectionId, name: b.name || b.templateName, templateName: b.templateName, language: b.language || "en", variables: b.variables ?? [], audienceTags: b.audienceTags ?? [] } }));
    }
    if (b.action === "start") return ok(await startBroadcast(ws, b.id));
    if (b.action === "pause") return ok(await prisma.whatsAppBroadcast.updateMany({ where: { id: b.id, workspaceId: ws }, data: { status: "PAUSED" } }));
    return bad("Unknown action");
  });
}
