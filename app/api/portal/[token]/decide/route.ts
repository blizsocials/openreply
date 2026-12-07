import { NextRequest, NextResponse } from "next/server";
import { decidePost } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";

// Public: the client's portal link is the key. POST { postId, status: APPROVED | CHANGES, note }
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await req.json().catch(() => ({}));
  if (b.status !== "APPROVED" && b.status !== "CHANGES") return NextResponse.json({ success: false, error: "Bad request" }, { status: 400 });
  try {
    await decidePost(token, String(b.postId ?? ""), b.status, String(b.note ?? ""));
    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
