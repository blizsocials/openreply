import { syncLeads } from "@/lib/growth/leads";
import { ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Pull lead form leads from every Page (last 90 days) and switch on instant delivery. */
export async function POST() {
  return withWorkspace(async (ws) => ok(await syncLeads(ws)));
}
