import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { upsertContact } from "@/lib/growth/contacts";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { inShort, STAGE_TAGS, STAGES, stageOf, type StageId } from "@/lib/growth/people";

export const dynamic = "force-dynamic";
const SIZE = 50;

// GET ?q&tag&client&channel&stage&page
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim(), tag = sp.get("tag"), client = sp.get("client"), channel = sp.get("channel"), stage = STAGES.find((s) => s.id === sp.get("stage"));
    const page = Math.max(0, Number(sp.get("page") ?? 0) || 0);
    // A number can be typed as 0803, +234 803 or 803.
    const digits = q && /^[\d\s+()-]{5,}$/.test(q) ? q.replace(/\D/g, "").replace(/^(234|0)/, "") : "";
    const above = stage ? STAGE_ORDER.slice(0, STAGE_ORDER.indexOf(stage.id)).map((id) => STAGES.find((s) => s.id === id)!.tag) : [];
    const where = {
      workspaceId: ws,
      ...(client ? { instagramAccountId: client } : {}),
      AND: [
        ...(tag ? [{ tags: { has: tag } }] : []),
        ...(!stage ? [] : stage.id === "new" ? [{ NOT: { tags: { hasSome: STAGE_TAGS } } }] : [{ tags: { has: stage.tag } }, ...(above.length ? [{ NOT: { tags: { hasSome: above } } }] : [])]),
        ...(channel === "email" ? [{ emailStatus: "subscribed" }] : channel === "whatsapp" ? [{ whatsappOptIn: true }] : channel === "phone" ? [{ phone: { not: null } }] : channel === "mail" ? [{ email: { not: null } }] : channel === "instagram" ? [{ instagramId: { not: null } }] : []),
        ...(q ? [{ OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }, ...(digits ? [{ phone: { contains: digits } }] : []), { instagramUsername: { contains: q.replace(/^@/, ""), mode: "insensitive" as const } }, { notes: { contains: q, mode: "insensitive" as const } }] }] : []),
      ],
    };
    const [rows, total, groups] = await Promise.all([
      prisma.contact.findMany({ where, orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }], skip: page * SIZE, take: SIZE }),
      prisma.contact.count({ where }),
      prisma.$queryRaw<{ tags: string[]; n: number; mail: number; wa: number }[]>`SELECT tags, count(*)::int AS n, count(*) FILTER (WHERE "emailStatus"='subscribed')::int AS mail, count(*) FILTER (WHERE "whatsappOptIn")::int AS wa FROM "Contact" WHERE "workspaceId"=${ws} AND (${client ?? ""} = '' OR "instagramAccountId"=${client ?? ""}) GROUP BY tags`,
    ]);
    const last = rows.length ? await prisma.$queryRaw<{ contactId: string; summary: string }[]>`SELECT DISTINCT ON ("contactId") "contactId", summary FROM "ContactActivity" WHERE "contactId" = ANY(${rows.map((r) => r.id)}) AND kind NOT IN ('email_sent','email_open','email_click') ORDER BY "contactId", at DESC` : [];
    const said = new Map(last.map((l) => [l.contactId, inShort(l.summary)]));
    const stages = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<StageId, number>, tags = new Map<string, number>();
    for (const g of groups) { stages[stageOf(g.tags)] += g.n; for (const t of g.tags) tags.set(t, (tags.get(t) ?? 0) + g.n); }
    const sum = (k: "n" | "mail" | "wa") => groups.reduce((a, g) => a + g[k], 0);
    return ok({ rows: rows.map((r) => ({ ...r, said: said.get(r.id) ?? "" })), total, everyone: sum("n"), emailable: sum("mail"), whatsappable: sum("wa"), stages, size: SIZE, tags: [...tags].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count) });
  });
}
const STAGE_ORDER: StageId[] = ["customer", "hot", "follow", "warm", "cold"];

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    if (!b.name && !b.email && !b.phone) return bad("Add a name, email or phone");
    const c = await upsertContact({ workspaceId: ws, instagramAccountId: b.instagramAccountId || null, name: b.name, email: b.email, phone: b.phone, instagramUsername: b.instagramUsername, tags: b.tags ?? [], source: "manual", emailConsent: !!b.emailConsent, whatsappOptIn: !!b.whatsappOptIn, activity: { kind: "created", summary: "Added by the team" } });
    return ok(c);
  });
}
