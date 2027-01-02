import { NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";

/** Small helpers shared by the growth-suite API routes. */
export const ok = (data: unknown, init?: ResponseInit) => NextResponse.json({ success: true, data }, init);
export const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });
export async function withWorkspace(fn: (ws: string) => Promise<Response>): Promise<Response> {
  let ws: string | null;
  try { ws = await getCurrentWorkspaceId(); } catch { return bad("Busy for a moment. Try again.", 503); }
  if (!ws) return bad("Unauthorized", 401);
  try {
    return await fn(ws);
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Something went wrong", 500);
  }
}
