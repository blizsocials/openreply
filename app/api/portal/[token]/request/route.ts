import { NextRequest, NextResponse } from "next/server";
import { clientRequest } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";

// Public: the client's portal link is the key. POST { kind: rewards | content | ads | other, message }
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await req.json().catch(() => ({}));
  try { await clientRequest(token, String(b.kind ?? ""), String(b.message ?? "")); return NextResponse.json({ success: true }); }
  catch (e) { return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 }); }
}
