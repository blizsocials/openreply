import { NextRequest, NextResponse } from "next/server";
export const maxDuration = 60;
import { getCurrentWorkspaceId } from "@/lib/auth";
import { DISCOVER_URL, mercyDecide, type ChatLine } from "@/lib/mercy/brain";
import { aiTrail } from "@/lib/growth/ai";
import type { FollowUpStep } from "@/lib/mercy/playbook";

/** Practice chat: Mercy answers, nothing is sent to Instagram. */
export async function POST(req: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { lines?: ChatLine[]; name?: string; handoffName?: string; bookingUrl?: string; extraKnowledge?: string; username?: string; followUp?: FollowUpStep };
  const lines = (b.lines ?? []).filter((l) => l && (l.from === "them" || l.from === "us") && typeof l.text === "string").slice(-20);
  if (!lines.length) return NextResponse.json({ success: false, error: "Type a message first" }, { status: 400 });
  const t0 = Date.now();
  try {
    const d = await mercyDecide({ name: b.name || "Mercy", handoffName: b.handoffName || "Loveth", bookingUrl: b.bookingUrl || DISCOVER_URL, extraKnowledge: b.extraKnowledge }, lines, { username: b.username, followUp: ["nudge", "never_booked", "day3", "day7"].includes(String(b.followUp)) ? b.followUp : null });
    return NextResponse.json({ success: true, data: { ...d, ms: Date.now() - t0 } });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "AI failed", trail: aiTrail() }, { status: 500 });
  }
}
