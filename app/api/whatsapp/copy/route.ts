import { NextRequest } from "next/server";
import { z } from "zod";
import { bad, ok } from "@/lib/growth/http";
import { copyCaller, copyRows } from "@/lib/growth/whatsapp-copy";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({ rows: z.array(z.object({ at: z.string().max(40), name: z.string().max(300), from: z.string().max(40), text: z.string().max(20_000) })).max(100) });

export async function POST(req: NextRequest) {
  const who = await copyCaller((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (!who.ok) return bad(who.aud ? `This script is not linked yet: ${who.aud}` : "Not allowed", 403);
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return bad("Rows are not in the right shape");
  try { return ok(await copyRows(p.data.rows)); } catch (e) { return bad(e instanceof Error ? e.message : "Not copied", 500); }
}
