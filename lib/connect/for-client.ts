import { prisma } from "@/lib/db/client";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The client's connection on one platform, from the same query the report pages already send. Null when there is none. */
export async function connectionForReport(workspaceId: string, platform: string, sp: URLSearchParams) {
  const igId = sp.get("instagramAccountId"), clientName = sp.get("clientName"), connectionId = sp.get("connectionId");
  const all = await prisma.socialConnection.findMany({ where: { workspaceId, platform }, select: { id: true, instagramAccountId: true, clientName: true, name: true, handle: true, externalId: true } });
  if (connectionId) return all.find((c) => c.id === connectionId) ?? null;
  if (clientName) return all.find((c) => !c.instagramAccountId && (c.clientName || c.name) === clientName) ?? null;
  if (!igId) return null;
  const ig = await prisma.instagramAccount.findFirst({ where: { id: igId, workspaceId }, select: { username: true } });
  return all.find((c) => c.instagramAccountId === igId)
    ?? (ig ? all.find((c) => !c.instagramAccountId && (norm(c.handle ?? "") === norm(ig.username) || norm(c.clientName) === norm(ig.username))) : undefined)
    ?? null;
}

/** Two real calendar days, in order. */
export function reportDays(sp: URLSearchParams): { since: string; until: string } | null {
  const since = sp.get("since") ?? "", until = sp.get("until") ?? "";
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
  return ok(since) && ok(until) && since <= until ? { since, until } : null;
}
