import { NextRequest } from "next/server";
import { z } from "zod";
import { sendLeadToAcademy } from "@/lib/academy/intake";
import { prisma } from "@/lib/db/client";
import { normEmail, normPhone } from "@/lib/growth/contacts";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

type Who = { ws: string; client: string; leadId?: string | null; instagramId?: string; facebookId?: string; username?: string; phone?: string | null; email?: string | null };
/** The same person, however they were met: saved from this chat, by their account, or by phone or email. */
async function find(w: Who) {
  const same = [
    ...(w.leadId ? [{ id: w.leadId }] : []), ...(w.instagramId ? [{ instagramId: w.instagramId }] : []), ...(w.facebookId ? [{ facebookId: w.facebookId }] : []),
    ...(w.username ? [{ instagramUsername: { equals: w.username, mode: "insensitive" as const } }] : []), ...(w.phone ? [{ phone: w.phone }] : []), ...(w.email ? [{ email: w.email }] : []),
  ];
  return same.length ? prisma.contact.findFirst({ where: { workspaceId: w.ws, instagramAccountId: w.client, OR: same }, orderBy: { lastActivityAt: "desc" } }) : null;
}
const ids = (platform: string, kind: string, contactId?: string | null, username?: string | null) => ({
  instagramId: platform === "ig" && kind === "dm" && contactId ? contactId : undefined,
  facebookId: platform === "fb" && kind === "dm" && contactId ? contactId : undefined,
  username: platform === "ig" && username && username !== "unknown" ? username : undefined,
});

export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const q = req.nextUrl.searchParams, client = q.get("client") ?? "", key = q.get("key") ?? "";
    const state = key ? await prisma.inboxThreadState.findUnique({ where: { workspaceId_key: { workspaceId: ws, key } }, select: { leadId: true } }) : null;
    const contact = await find({ ws, client, leadId: state?.leadId, ...ids(q.get("platform") ?? "", q.get("kind") ?? "", q.get("contactId"), q.get("username")) });
    const activity = contact ? await prisma.contactActivity.findMany({ where: { workspaceId: ws, contactId: contact.id }, orderBy: { at: "desc" }, take: 6, select: { id: true, summary: true, at: true } }) : [];
    return ok({ contact, activity });
  });
}

const body = z.object({
  key: z.string().min(3).max(300), client: z.string().min(1).max(60), platform: z.enum(["ig", "fb"]), kind: z.enum(["dm", "comment"]), contactId: z.string().max(80).nullish(), username: z.string().max(120).nullish(),
  name: z.string().trim().max(120), phone: z.string().trim().max(40), email: z.string().trim().max(160), wants: z.string().trim().max(600), hot: z.boolean(),
});

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad("Check the details and try again");
    const b = p.data, phone = normPhone(b.phone), email = normEmail(b.email);
    if (b.phone && (phone ?? "").replace(/\D/g, "").length < 10) return bad("That phone number looks too short");
    if (b.email && !email) return bad("That email does not look right");
    const acct = await prisma.instagramAccount.findFirst({ where: { id: b.client, workspaceId: ws }, select: { id: true, username: true } });
    if (!acct) return bad("Choose a client");
    const who = ids(b.platform, b.kind, b.contactId, b.username);
    const state = await prisma.inboxThreadState.findUnique({ where: { workspaceId_key: { workspaceId: ws, key: b.key } } });
    const old = await find({ ws, client: acct.id, leadId: state?.leadId, ...who, phone, email });
    const where = b.platform === "ig" ? "Instagram" : "Facebook";
    const data = {
      name: b.name || old?.name || b.username || "", phone: phone ?? old?.phone ?? null, email: email ?? old?.email ?? null,
      instagramId: old?.instagramId ?? who.instagramId ?? null, facebookId: old?.facebookId ?? who.facebookId ?? null, instagramUsername: who.username ?? old?.instagramUsername ?? null,
      tags: [...new Set([...(old?.tags ?? []).filter((t) => t !== "hot lead"), "lead", ...(b.hot ? ["hot lead"] : [])])],
      notes: b.wants && !(old?.notes ?? "").includes(b.wants) ? [b.wants, old?.notes].filter(Boolean).join("\n\n") : old?.notes ?? "", lastActivityAt: new Date(),
    };
    const contact = old ? await prisma.contact.update({ where: { id: old.id }, data }) : await prisma.contact.create({ data: { ...data, workspaceId: ws, instagramAccountId: acct.id, source: b.kind === "comment" ? `${where.toLowerCase()} comment` : `${where.toLowerCase()} message` } });
    await prisma.contactActivity.create({ data: { workspaceId: ws, contactId: contact.id, kind: "lead", summary: `${old?.tags.includes("lead") ? "Lead updated" : "Saved as a lead"} from ${where} ${b.kind === "comment" ? "comments" : "messages"}${b.wants ? `: ${b.wants.slice(0, 200)}` : ""}` } });
    const labels = [...new Set([...(state?.labels ?? []), "Lead"])].slice(0, 6);
    await prisma.inboxThreadState.upsert({ where: { workspaceId_key: { workspaceId: ws, key: b.key } }, create: { workspaceId: ws, key: b.key, leadId: contact.id, labels: ["Lead"] }, update: { leadId: contact.id, labels } });
    // Blizsocials' own leads also go to the Client Relations board, the same way Mercy sends hers.
    const board = acct.username.toLowerCase() === "blizsocials" ? await sendLeadToAcademy({ channel: b.platform === "ig" ? "instagram" : "other", name: contact.name || null, phone: contact.phone, email: contact.email, handle: who.username ? `@${who.username}` : null, message: b.wants || null, source: `${where} inbox`, ref: b.key }).catch(() => false) : null;
    return ok({ contact, labels, board });
  });
}
