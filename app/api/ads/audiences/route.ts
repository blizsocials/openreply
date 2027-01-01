import { NextRequest } from "next/server";
import { z } from "zod";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { audiences, makeAudience } from "@/lib/meta/create-ad";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => ok(await audiences(ws, req.nextUrl.searchParams.get("account") ?? "")));
}
const body = z.object({ account: z.string(), kind: z.enum(["instagram", "page", "lookalike"]), sourceId: z.string(), name: z.string().trim().min(2, "Give it a name").max(100), days: z.number().int().min(1).max(365).default(365), country: z.string().regex(/^[A-Z]{2}$/).default("NG") });
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const p = body.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad(p.error.issues[0]?.message ?? "Check the details");
    try { return ok(await makeAudience(ws, p.data.account, p.data)); }
    catch (e) { const m = e instanceof Error ? e.message : ""; return bad(/terms/i.test(m) ? "Meta needs this ad account to accept the audience terms once. Open Audiences in Ads Manager for this account, accept them, then try again." : m || "Meta did not accept it", 502); }
  });
}
