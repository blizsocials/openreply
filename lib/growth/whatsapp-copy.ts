import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { upsertContact } from "@/lib/growth/contacts";

/**
 * Copies Mercy's WhatsApp chats into the inbox. Mercy (on Make now, her free
 * engine later) writes every message, hers and theirs, to a Google Sheet. A
 * small script in the Blizsocials Google account reads new rows and posts them
 * here. Nothing is ever sent to a customer from this file.
 */
export const COPY_NUMBER = "2348102572652";
const OWNER = "blizsocials@gmail.com";
/** The script's own Google client id. Not a secret: it pins who may call. */
export const COPY_CLIENT = "";

export type CopyRow = { at: string; name: string; from: string; text: string };

/** Google signs the script's identity, so there is no password to keep. */
export async function copyCaller(token: string): Promise<{ ok: boolean; aud: string }> {
  if (!token) return { ok: false, aud: "" };
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`, { cache: "no-store" }).catch(() => null);
  const t = r?.ok ? ((await r.json()) as { aud?: string; email?: string; email_verified?: string | boolean }) : null;
  const owner = t?.email === OWNER && String(t.email_verified) === "true";
  return { ok: owner && !!COPY_CLIENT && t?.aud === COPY_CLIENT, aud: owner ? (t?.aud ?? "") : "" };
}

export function readRow(r: CopyRow) {
  const waId = String(r.from ?? "").replace(/\D/g, ""), at = new Date(r.at), raw = String(r.text ?? "").trim();
  const text = raw.replace(/^(Customer|Mercy):\s*/, "").slice(0, 4096);
  if (waId.length < 8 || waId.length > 16 || !text || Number.isNaN(at.getTime())) return null;
  const mine = raw.startsWith("Mercy:");
  return { waId, at, text, mine, name: String(r.name ?? "").trim().slice(0, 120), ref: `sheet:${createHash("sha256").update(`${waId}|${at.toISOString()}|${raw}`).digest("hex").slice(0, 40)}` };
}

export async function copyRows(rows: CopyRow[]) {
  const conn = await prisma.socialConnection.findFirst({ where: { platform: "whatsapp", handle: { not: null } , OR: [{ handle: { contains: "810 257 2652" } }, { handle: { contains: COPY_NUMBER } }] } });
  if (!conn) throw new Error("The WhatsApp number is not connected");
  const good = rows.map(readRow).filter((r) => r !== null);
  const known = new Set((await prisma.whatsAppMessage.findMany({ where: { waMessageId: { in: good.map((r) => r.ref) } }, select: { waMessageId: true } })).map((m) => m.waMessageId));
  const fresh = good.filter((r) => !known.has(r.ref));
  const made = await prisma.whatsAppMessage.createMany({ skipDuplicates: true, data: fresh.map((r) => ({ workspaceId: conn.workspaceId, connectionId: conn.id, waId: r.waId, contactName: r.mine ? "" : r.name, direction: r.mine ? "out" : "in", text: r.text, waMessageId: r.ref, status: r.mine ? "Mercy" : "received", at: r.at })) });
  // Contacts for people writing now, one at a time. Old chats only fill the inbox.
  const week = Date.now() - 7 * 86_400_000, people = new Map(fresh.filter((r) => !r.mine && r.at.getTime() > week).map((r) => [r.waId, r]));
  for (const r of people.values()) await upsertContact({ workspaceId: conn.workspaceId, instagramAccountId: conn.instagramAccountId, name: r.name, phone: `+${r.waId}`, source: "whatsapp", tags: ["whatsapp chat"], activity: { kind: "whatsapp_in", summary: `WhatsApp: "${r.text.slice(0, 140)}"` } });
  return { added: made.count, skipped: rows.length - made.count };
}
