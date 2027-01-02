import { prisma } from "@/lib/db/client";

/** The name the team uses for a client, not the sentence in their Instagram profile. */
export async function namesOf(ws: string): Promise<(a: { id: string; username: string; name: string | null }) => string> {
  const [links, portals] = await Promise.all([
    prisma.socialConnection.findMany({ where: { workspaceId: ws, instagramAccountId: { not: null } }, select: { instagramAccountId: true, clientName: true } }),
    prisma.portalLink.findMany({ where: { workspaceId: ws }, select: { instagramAccountId: true, clientName: true } }),
  ]);
  const by = new Map<string, string>();
  for (const l of [...portals, ...links]) if (l.instagramAccountId && l.clientName && !/[|\u2022]/.test(l.clientName) && l.clientName.length <= 40) by.set(l.instagramAccountId, l.clientName);
  return (a) => by.get(a.id) ?? ((a.name ?? "").split(/[|\u2022]| - /)[0].trim().slice(0, 40) || a.username);
}
