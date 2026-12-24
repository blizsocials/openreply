import { NextRequest, NextResponse } from "next/server";
import { decidePlan, reactToPlanPost } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";

// Public: the client's portal link is the key.
// POST { planId, status: approved | changes, note } decides on the whole plan;
// POST { planId, index, reaction: like | change | null, note } reacts to one planned post (optional).
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await req.json().catch(() => ({}));
  if (b.index !== undefined) {
    if (!/^[0-9a-f-]{36}$/i.test(String(b.planId ?? "")) || ![null, "like", "change"].includes(b.reaction)) return NextResponse.json({ success: false, error: "Bad request" }, { status: 400 });
    try { await reactToPlanPost(token, b.planId, Number(b.index), b.reaction, String(b.note ?? "")); return NextResponse.json({ success: true }); }
    catch (e) { return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 }); }
  }
  if ((b.status !== "approved" && b.status !== "changes") || !/^[0-9a-f-]{36}$/i.test(String(b.planId ?? ""))) return NextResponse.json({ success: false, error: "Bad request" }, { status: 400 });
  try { await decidePlan(token, b.planId, b.status, String(b.note ?? "")); return NextResponse.json({ success: true }); }
  catch (e) { return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 }); }
}
