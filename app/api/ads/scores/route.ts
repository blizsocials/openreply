import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { scoreCreatives } from "@/lib/meta/ads-tools";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const fail = (e: unknown) => NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });
const unauth = () => NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

export async function GET(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return unauth();
  try { return NextResponse.json({ success: true, data: await scoreCreatives(ws, req.nextUrl.searchParams.get("adAccountId") ?? "") }, { headers: { "Cache-Control": "private, max-age=600" } }); } catch (e) { return fail(e); }
}
