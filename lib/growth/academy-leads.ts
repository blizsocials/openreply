import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db/client";

const academyEndpoint = "https://yopqntatjdtyqihldfcw.supabase.co/functions/v1/academy-ads-leads";

export type AcademyLead = {
  workspaceId: string;
  leadId: string;
  pageId: string;
  pageName: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  service: string;
  formId: string;
  formName: string;
  adId: string;
  adName: string;
  campaignId: string;
  campaignName: string;
  submittedAt: string;
  answers: { label: string; value: string }[];
};

function configuration() {
  const workspaceId = process.env.ACADEMY_LEADS_WORKSPACE_ID;
  const key = process.env.ACADEMY_LEADS_KEY || process.env.AUTOMATIONS_ADS_LEADS_KEY;
  const pageIds = (process.env.ACADEMY_LEADS_PAGE_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean);
  return workspaceId && key && key.length >= 32 && pageIds.length
    ? { workspaceId, key, pageIds }
    : null;
}

export function academyLeadEnabled(workspaceId: string, pageId?: string) {
  const config = configuration();
  return config?.workspaceId === workspaceId && (!pageId || config.pageIds.includes(pageId));
}

export async function queueAcademyLead(lead: AcademyLead) {
  if (!academyLeadEnabled(lead.workspaceId,lead.pageId)) return;
  await prisma.academyLeadDelivery.upsert({
    where: { workspaceId_leadId: { workspaceId: lead.workspaceId, leadId: lead.leadId } },
    create: { workspaceId: lead.workspaceId, leadId: lead.leadId, pageId: lead.pageId, payload: lead },
    update: {},
  });
}

export async function flushAcademyLeads(workspaceId?: string, leadId?: string) {
  const config = configuration();
  if (!config || (workspaceId && workspaceId !== config.workspaceId)) return;
  const rows = await prisma.academyLeadDelivery.findMany({
    where: { workspaceId: config.workspaceId, pageId: { in: config.pageIds }, leadId, deliveredAt: null, dueAt: { lte: new Date() } },
    orderBy: { dueAt: "asc" },
    take: leadId ? 1 : 20,
  });
  await Promise.all(rows.map(async row => {
    const where = { workspaceId: row.workspaceId, leadId: row.leadId, deliveredAt: null, attempts: row.attempts, dueAt: { lte: new Date() } };
    const retryMs = Math.min(60, 2 ** Math.min(6, row.attempts)) * 60_000;
    const lock = await prisma.academyLeadDelivery.updateMany({ where, data: {
      attempts: { increment: 1 }, dueAt: new Date(Date.now() + retryMs),
    } });
    if (!lock.count) return;

    try {
      const response = await fetch(academyEndpoint, {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: { "Content-Type": "application/json", "X-Academy-Lead-Key": config.key },
        body: JSON.stringify(row.payload),
        signal: AbortSignal.timeout(9000),
      });
      if (!response.ok) return;
      const result = await response.json();
      if (result.accepted !== true || typeof result.reference !== "string") return;
      await prisma.academyLeadDelivery.updateMany({
        where: { workspaceId: row.workspaceId, leadId: row.leadId, deliveredAt: null },
        data: { deliveredAt: new Date(), academyReference: result.reference, payload: Prisma.DbNull },
      });
    } catch {
      // Keep the queued item and retry after its lease expires.
    }
  }));
}

export async function academyDeliveryStatus(workspaceId: string) {
  const config = configuration();
  if (!config || config.workspaceId !== workspaceId) return { enabled: false, waiting: 0, delivered: 0, lastDeliveredAt: null };
  const base = { workspaceId, pageId: { in: config.pageIds } };
  const [waiting, delivered, latest] = await Promise.all([
    prisma.academyLeadDelivery.count({ where: { ...base, deliveredAt: null } }),
    prisma.academyLeadDelivery.count({ where: { ...base, deliveredAt: { not: null } } }),
    prisma.academyLeadDelivery.findFirst({ where: { ...base, deliveredAt: { not: null } }, orderBy: { deliveredAt: "desc" }, select: { deliveredAt: true } }),
  ]);
  return { enabled: true, waiting, delivered, lastDeliveredAt: latest?.deliveredAt ?? null };
}
