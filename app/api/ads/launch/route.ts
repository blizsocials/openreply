import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { launchOne, type LaunchRow } from "@/lib/meta/ads-tools";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
const fail = (e: unknown) => NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });
const unauth = () => NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

export async function POST(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return unauth();
  const b = (await req.json()) as { accountId: string; adsetId: string; pageId: string; instagramId?: string | null; goLive?: boolean; row: LaunchRow };
  if (!b?.row?.mediaUrl || !/^\d+$/.test(b.adsetId ?? "") || !/^\d+$/.test(b.pageId ?? "")) return NextResponse.json({ success: false, error: "Choose an ad set and a Page" }, { status: 400 });
  try { return NextResponse.json({ success: true, data: await launchOne(ws, { ...b, goLive: !!b.goLive }) }); } catch (e) { return fail(e); }
}
