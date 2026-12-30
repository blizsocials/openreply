import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import {
  parseCommentEvents,
  verifyWebhookSignature,
} from "@/lib/meta/webhook";
import { processInstagramWebhook } from "@/lib/queue/process-webhook";
import { parseFacebookAutomationEvents } from "@/lib/meta/facebook-automation-events";


export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json(
    { success: false, error: "Verification failed" },
    { status: 403 }
  );
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifyWebhookSignature(rawBody, signature)) {
    // Record the attempt so a signature mismatch is visible rather than a
    // silent 401. This is the common symptom of FACEBOOK_APP_SECRET being
    // set to the wrong app's secret for the webhook's signing key.
    await prisma.operationalEvent
      .create({
        data: {
          source: "SYSTEM",
          level: "WARNING",
          message: "Webhook signature verification failed",
          payload: {
            hadSignatureHeader: Boolean(signature),
            bodyLength: rawBody.length,
            bodyPreview: rawBody.slice(0, 200),
          },
        },
      })
      .catch(() => {});
    return NextResponse.json(
      { success: false, error: "Invalid signature" },
      { status: 401 }
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON" },
      { status: 400 }
    );
  }

  // Blizsocials growth suite: WhatsApp messages and lead form leads.
  const obj = (payload as { object?: string }).object;
  if (obj === "whatsapp_business_account") {
    const { handleWhatsAppWebhook } = await import("@/lib/growth/whatsapp");
    await handleWhatsAppWebhook(payload as Parameters<typeof handleWhatsAppWebhook>[0]).catch((e) => console.error("[WhatsApp webhook]", e));
    return NextResponse.json({ success: true });
  }
  if (obj === "page" && rawBody.includes('"leadgen"')) {
    const { handleLeadgen } = await import("@/lib/growth/leads");
    await handleLeadgen(payload as Parameters<typeof handleLeadgen>[0]).catch((e) => console.error("[Leadgen webhook]", e));
  }

  // Capture only Page events with an active, workspace-owned rule. The worker
  // does the matching and delivery outside the webhook request.
  if (obj === "page") {
    const events = parseFacebookAutomationEvents(payload as Parameters<typeof parseFacebookAutomationEvents>[0]);
    try {
      for (const event of events) {
        await prisma.$executeRaw`
          INSERT INTO growth.facebook_automation_events (workspace_id,page_id,kind,post_id,event_id,sender_id,message_text)
          SELECT r.workspace_id, ${event.pageId}, ${event.kind}, ${event.postId}, ${event.eventId}, ${event.senderId}, ${event.text}
          FROM growth.facebook_automation_rules r
          WHERE r.page_id=${event.pageId} AND r.kind=${event.kind} AND r.active=true
            AND (r.post_id IS NULL OR r.post_id=${event.postId})
          ORDER BY r.created_at ASC LIMIT 1
          ON CONFLICT (page_id,kind,event_id) DO NOTHING`;
      }
    } catch (error) {
      console.error("[Facebook automation webhook] capture failed:", error);
      return NextResponse.json({ success: false, error: "Page event capture failed" }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  }

  try {
    await processInstagramWebhook({ payload: payload as Parameters<typeof parseCommentEvents>[0], provider: 'META' });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'Webhook processing failed' }, { status: 500 });
  }
}
