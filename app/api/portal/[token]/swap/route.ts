import { NextRequest, NextResponse } from "next/server";
import { swapPosts } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";

// Public: the client's portal link is the key. POST { a, b } swaps two coming posts' times.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await req.json().catch(() => ({}));
  try { await swapPosts(token, String(b.a ?? ""), String(b.b ?? "")); return NextResponse.json({ success: true }); }
  catch (e) { return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 }); }
}
