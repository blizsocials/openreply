import { syncLeads } from "@/lib/growth/leads";
import { ok, withWorkspace } from "@/lib/growth/http";
import { academyDeliveryStatus, academyLeadEnabled } from "@/lib/growth/academy-leads";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  return withWorkspace(async ws => ok(await academyDeliveryStatus(ws)));
}

export async function POST(request: Request) {
  const academyOnly = new URL(request.url).searchParams.get("scope") === "academy";
  return withWorkspace(async ws => {
    if (academyOnly && !academyLeadEnabled(ws)) return ok({ ...(await academyDeliveryStatus(ws)), pages: 0, forms: 0, warnings: 0, subscribed: 0 });
    const sync = await syncLeads(ws,academyOnly);
    return ok(academyOnly ? { ...sync, ...(await academyDeliveryStatus(ws)) } : sync);
  });
}
