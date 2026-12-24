import { NextRequest, NextResponse } from "next/server";
import { decideTrend } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";

// Public: the client's portal link is the key. POST { pitchId, yes: boolean, note }
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/i.test(String(b.pitchId ?? "")) || typeof b.yes !== "boolean") return NextResponse.json({ success: false, error: "Bad request" }, { status: 400 });
  try { await decideTrend(token, b.pitchId, b.yes, String(b.note ?? "")); return NextResponse.json({ success: true }); }
  catch (e) { return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 }); }
}
