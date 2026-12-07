import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { setStatus } from "@/lib/meta/ads-tools";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const fail = (e: unknown) => NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });
const unauth = () => NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

export async function POST(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return unauth();
  const b = (await req.json()) as { id?: string; status?: string };
  if (!b.id || !/^\d+$/.test(b.id) || (b.status !== "ACTIVE" && b.status !== "PAUSED")) return NextResponse.json({ success: false, error: "Bad request" }, { status: 400 });
  try { await setStatus(ws, b.id, b.status); return NextResponse.json({ success: true }); } catch (e) { return fail(e); }
}
