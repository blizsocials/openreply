import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { searchInterests } from "@/lib/meta/promote";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try { return NextResponse.json({ success: true, data: await searchInterests(ws, req.nextUrl.searchParams.get("q") ?? "") }); }
  catch (e) { return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Search failed" }, { status: 500 }); }
}
