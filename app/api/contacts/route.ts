import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { upsertContact } from "@/lib/growth/contacts";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

// GET ?q&tag&client&channel&page
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim();
    const tag = sp.get("tag");
    const client = sp.get("client");
    const channel = sp.get("channel");
    const page = Math.max(0, Number(sp.get("page") ?? 0) || 0);
    const where = {
      workspaceId: ws,
      ...(client ? { instagramAccountId: client } : {}),
      ...(tag ? { tags: { has: tag } } : {}),
      ...(channel === "email" ? { emailStatus: "subscribed" } : channel === "whatsapp" ? { whatsappOptIn: true } : channel === "instagram" ? { instagramId: { not: null } } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }, { phone: { contains: q } }, { instagramUsername: { contains: q, mode: "insensitive" as const } }] } : {}),
    };
    const [rows, total, tagRows] = await Promise.all([
      prisma.contact.findMany({ where, orderBy: { lastActivityAt: "desc" }, skip: page * 50, take: 50 }),
      prisma.contact.count({ where }),
      prisma.contact.findMany({ where: { workspaceId: ws, ...(client ? { instagramAccountId: client } : {}) }, select: { tags: true }, take: 5000 }),
    ]);
    const tagCounts = new Map<string, number>();
    for (const r of tagRows) for (const t of r.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    const [emailable, whatsappable] = await Promise.all([
      prisma.contact.count({ where: { workspaceId: ws, ...(client ? { instagramAccountId: client } : {}), emailStatus: "subscribed" } }),
      prisma.contact.count({ where: { workspaceId: ws, ...(client ? { instagramAccountId: client } : {}), whatsappOptIn: true } }),
    ]);
    return ok({ rows, total, emailable, whatsappable, tags: [...tagCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count) });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    if (!b.name && !b.email && !b.phone) return bad("Add a name, email or phone");
    const c = await upsertContact({ workspaceId: ws, instagramAccountId: b.instagramAccountId || null, name: b.name, email: b.email, phone: b.phone, instagramUsername: b.instagramUsername, tags: b.tags ?? [], source: "manual", emailConsent: !!b.emailConsent, whatsappOptIn: !!b.whatsappOptIn, activity: { kind: "created", summary: "Added by the team" } });
    return ok(c);
  });
}
