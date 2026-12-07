import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { listAlerts, resolveAlert } from "@/lib/meta/ads-tools";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const fail = (e: unknown) => NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });
const unauth = () => NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

export async function GET() {
  const ws = await getCurrentWorkspaceId(); if (!ws) return unauth();
  try { return NextResponse.json({ success: true, data: await listAlerts(ws) }); } catch (e) { return fail(e); }
}
export async function POST(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return unauth();
  const b = (await req.json()) as { id?: string };
  if (!b.id) return NextResponse.json({ success: false }, { status: 400 });
  await resolveAlert(ws, b.id); return NextResponse.json({ success: true });
}
