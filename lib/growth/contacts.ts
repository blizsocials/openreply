import { prisma } from "@/lib/db/client";

/**
 * Blizsocials contacts: one record per person per client. Every channel
 * (comment-to-DM automations, lead ads, email, WhatsApp, CSV imports) feeds
 * the same record, matched by Instagram id, email or phone.
 */

export type ContactInput = {
  workspaceId: string;
  instagramAccountId?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  instagramId?: string | null;
  instagramUsername?: string | null;
  facebookId?: string | null;
  tags?: string[];
  source?: string;
  emailConsent?: boolean;
  whatsappOptIn?: boolean;
  activity?: { kind: string; summary: string; meta?: Record<string, unknown>; at?: Date };
};

export const normEmail = (e?: string | null) => {
  const v = e?.trim().toLowerCase();
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
};
/** Nigerian numbers to +234 format; other numbers kept with a leading + when given. */
export const normPhone = (p?: string | null) => {
  if (!p) return null;
  let d = p.replace(/[^\d+]/g, "");
  if (!d) return null;
  if (d.startsWith("+")) return d;
  if (d.startsWith("234")) return `+${d}`;
  if (d.startsWith("0") && d.length === 11) return `+234${d.slice(1)}`;
  if (d.length >= 10) return `+${d}`;
  d = d.replace(/^\+/, "");
  return d ? `+${d}` : null;
};

export async function upsertContact(input: ContactInput) {
  const email = normEmail(input.email);
  const phone = normPhone(input.phone);
  const client = input.instagramAccountId ?? null;
  const or = [
    ...(input.instagramId ? [{ instagramId: input.instagramId }] : []),
    ...(email ? [{ email }] : []),
    ...(phone ? [{ phone }] : []),
    ...(input.facebookId ? [{ facebookId: input.facebookId }] : []),
  ];
  const existing = or.length
    ? await prisma.contact.findFirst({ where: { workspaceId: input.workspaceId, instagramAccountId: client, OR: or } })
    : null;
  const at = input.activity?.at ?? new Date();
  const tags = [...new Set([...(existing?.tags ?? []), ...(input.tags ?? []).map((t) => t.trim()).filter(Boolean)])];
  const data = {
    name: existing?.name || input.name?.trim() || input.instagramUsername || "",
    email: existing?.email ?? email,
    phone: existing?.phone ?? phone,
    instagramId: existing?.instagramId ?? input.instagramId ?? null,
    instagramUsername: input.instagramUsername ?? existing?.instagramUsername ?? null,
    facebookId: existing?.facebookId ?? input.facebookId ?? null,
    tags,
    ...(input.emailConsent && email && existing?.emailStatus !== "unsubscribed" ? { emailStatus: "subscribed", emailConsentAt: existing?.emailConsentAt ?? at } : {}),
    ...(input.whatsappOptIn ? { whatsappOptIn: true } : {}),
    lastActivityAt: existing && existing.lastActivityAt > at ? existing.lastActivityAt : at,
  };
  const contact = existing
    ? await prisma.contact.update({ where: { id: existing.id }, data })
    : await prisma.contact.create({ data: { ...data, workspaceId: input.workspaceId, instagramAccountId: client, source: input.source ?? "manual" } });
  if (input.activity) {
    await prisma.contactActivity.create({
      data: { workspaceId: input.workspaceId, contactId: contact.id, kind: input.activity.kind, summary: input.activity.summary, meta: (input.activity.meta ?? undefined) as object | undefined, at },
    });
  }
  return contact;
}

/** Pull people reached by comment-to-DM automations into contacts (runs hourly and on demand). */
export async function syncContactsFromDmLogs(workspaceId: string) {
  const last = await prisma.contactActivity.findFirst({ where: { workspaceId, kind: "dm_automation" }, orderBy: { at: "desc" }, select: { at: true } });
  const logs = await prisma.dmLog.findMany({
    where: { workspaceId, status: "SENT", createdAt: { gt: last?.at ?? new Date(0) } },
    orderBy: { createdAt: "asc" },
    take: 2000,
    include: { automation: { select: { name: true } }, instagramAccount: { select: { username: true } } },
  });
  for (const l of logs) {
    await upsertContact({
      workspaceId,
      instagramAccountId: l.instagramAccountId,
      instagramId: l.commenterId,
      instagramUsername: l.commenterName ?? null,
      source: "comment_automation",
      tags: [l.automation?.name ? `auto: ${l.automation.name}` : "comment automation"],
      activity: { kind: "dm_automation", summary: `Commented "${l.commentText ?? ""}" and got the ${l.automation?.name ?? "automation"} DM on @${l.instagramAccount?.username ?? ""}`, at: l.createdAt },
    });
  }
  return logs.length;
}

/** Simple CSV parser that handles quoted cells. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
