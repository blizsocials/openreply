import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { createInstagramContext } from "@/lib/instagram/provider";
import { sendDirectMessage } from "@/lib/instagram/send-messages";
import { clean } from "@/lib/mercy/brain";

/** Send (or edit and send) a reply Mercy drafted. */
export async function POST(req: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { turnId?: string; text?: string; discard?: boolean; sentInApp?: boolean };
  const turn = await prisma.dmAgentTurn.findFirst({ where: { id: String(b.turnId ?? ""), workspaceId, status: "DRAFT" } });
  if (!turn) return NextResponse.json({ success: false, error: "That draft was already handled" }, { status: 404 });
  if (b.discard) {
    await prisma.dmAgentTurn.update({ where: { id: turn.id }, data: { status: "SKIPPED" } });
    return NextResponse.json({ success: true });
  }
  // Day 3 and day 7 follow-ups go out from the Instagram app (Instagram's API window has closed): record that it was sent.
  if (b.sentInApp || turn.kind.startsWith("follow_up_day")) {
    if (!b.sentInApp) return NextResponse.json({ success: false, error: "Instagram only lets the API reply within 24 hours of their last message. Copy this and send it from the Instagram app, then press Mark as sent." }, { status: 400 });
    await prisma.dmAgentTurn.update({ where: { id: turn.id }, data: { status: "SENT", reply: clean(b.text?.trim() || turn.reply), sentAt: new Date() } });
    return NextResponse.json({ success: true });
  }
  const thread = await prisma.dmAgentThread.findUnique({ where: { conversationId: turn.conversationId } });
  const account = await prisma.instagramAccount.findUnique({ where: { id: turn.instagramAccountId } });
  if (!thread || !account) return NextResponse.json({ success: false, error: "Conversation not found" }, { status: 404 });
  const text = clean(b.text?.trim() || turn.reply);
  try {
    const context = await createInstagramContext(account);
    const r = await sendDirectMessage({ context, instagramAccountId: account.instagramId, userId: thread.userId, message: text });
    await prisma.dmAgentTurn.update({ where: { id: turn.id }, data: { status: "SENT", reply: text, sentAt: new Date(), latencyMs: Date.now() - turn.createdAt.getTime() + (turn.latencyMs ?? 0) } });
    await prisma.dmAgentThread.update({ where: { id: thread.id }, data: { lastReplyAt: new Date(), ...(r?.message_id ? { aiMessageIds: { push: r.message_id } } : {}) } });
    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Send failed. The 24 hour reply window may have closed." }, { status: 500 });
  }
}
