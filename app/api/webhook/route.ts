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

  // Facebook automations answer straight away. Every send is claimed in the
  // database first, so a repeated webhook never answers twice.
  if (obj === "page") {
    const events = parseFacebookAutomationEvents(payload as Parameters<typeof parseFacebookAutomationEvents>[0]);
    if (events.length) {
      const { runFacebookEvents } = await import("@/lib/flows/facebook");
      await runFacebookEvents(events).catch((e) => console.error("[Facebook automations]", e instanceof Error ? e.message : e));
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
