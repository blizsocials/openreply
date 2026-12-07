import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { changeLog } from "@/lib/meta/ads-tools";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const fail = (e: unknown) => NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });
const unauth = () => NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

export async function GET(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return unauth();
  const days = Math.min(90, Math.max(1, Number(req.nextUrl.searchParams.get("days") ?? 7) || 7));
  try { return NextResponse.json({ success: true, data: await changeLog(ws, req.nextUrl.searchParams.get("adAccountId") ?? "", days) }); } catch (e) { return fail(e); }
}
