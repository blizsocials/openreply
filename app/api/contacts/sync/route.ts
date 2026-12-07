import { syncContactsFromDmLogs } from "@/lib/growth/contacts";
import { ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  return withWorkspace(async (ws) => ok({ added: await syncContactsFromDmLogs(ws) }));
}
