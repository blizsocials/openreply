import { NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";

/** Small helpers shared by the growth-suite API routes. */
export const ok = (data: unknown, init?: ResponseInit) => NextResponse.json({ success: true, data }, init);
/** The database was full for a moment. The header tells the page whether anything had started: if nothing had, it may simply ask again. */
const FULL = /too many (database )?(connections|clients)|remaining connection slots|connection terminated|terminating connection|timeout exceeded when trying to connect|unable to start a transaction|can't reach database|ECONNRESET/i;
export const isFull = (e: unknown) => FULL.test(e instanceof Error ? e.message : String(e));
export const busy = (started: boolean) => NextResponse.json({ success: false, error: "Busy for a moment. Try again." }, { status: 503, headers: { "x-busy": started ? "started" : "not-started" } });
export const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });
export async function withWorkspace(fn: (ws: string) => Promise<Response>): Promise<Response> {
  let ws: string | null;
  try { ws = await getCurrentWorkspaceId(); } catch { return busy(false); }
  if (!ws) return bad("Unauthorized", 401);
  try {
    return await fn(ws);
  } catch (e) {
    if (isFull(e)) return busy(true);
    return bad(e instanceof Error ? e.message : "Something went wrong", 500);
  }
}
