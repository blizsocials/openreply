import { prisma } from "@/lib/db/client";
import type { Out } from "@/lib/flows/decide";
import { runEvent } from "@/lib/flows/run";
import { attachNext, liveFlows } from "@/lib/flows/store";
import type { FacebookAutomationEvent } from "@/lib/meta/facebook-automation-events";
import { hidePageComment, listFacebookPageAutomationPosts, replyToPageComment, sendFacebookAuto } from "@/lib/meta/facebook-inbox";
import { decodeFacebookLoginToken } from "@/lib/meta/facebook-login";
import { decryptToken } from "@/lib/meta/oauth";

/** Closed until Meta has published the app and a real test on the Blizsocials Page has passed. */
export const facebookOpen = () => process.env.FACEBOOK_AUTOMATIONS_ENABLED === "true";

export async function facebookToken(workspaceId: string, accountId: string, pageId?: string): Promise<string> {
  const a = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId, provider: "META" }, select: { accessToken: true } });
  if (!a) throw new Error("This client's Facebook Page is no longer connected");
  const composite = decryptToken(a.accessToken);
  const page = decodeFacebookLoginToken(composite)?.page;
  if (!page || (pageId && page !== pageId)) throw new Error("This client's Page connection changed. Refresh it under Clients");
  return composite;
}

export async function runFacebookEvents(events: FacebookAutomationEvent[]) {
  if (!facebookOpen()) return;
  for (const e of events) {
    const flows = await liveFlows("facebook", e.pageId);
    if (!flows.length) continue;
    // One Page belongs to one client, so every automation on it shares a token.
    const composite = await facebookToken(flows[0].workspaceId, flows[0].connectionId, e.pageId);
    if (e.kind === "comment") {
      const waiting = flows.filter((f) => f.config.trigger.scope === "next" && !f.config.trigger.postId);
      if (waiting.length) {
        const posts = await listFacebookPageAutomationPosts(composite);
        for (const f of waiting) await attachNext(f, posts);
      }
    }
    await runEvent("facebook", e.pageId, { id: e.eventId, kind: e.kind, text: e.text, person: e.senderId, name: e.senderName, postId: e.postId, buttonId: e.buttonId, at: new Date() }, {
      privateAllowed: true,
      sendPublic: async (text) => { await replyToPageComment(composite, e.eventId, text); },
      sendPrivate: (out: Out, first) => sendFacebookAuto(composite, first && e.kind === "comment" ? { commentId: e.eventId } : { personId: e.senderId }, out),
      hide: async () => { await hidePageComment(composite, e.eventId); },
    }, flows);
  }
}
