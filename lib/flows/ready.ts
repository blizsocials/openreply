import { prisma } from "@/lib/db/client";
import { telegramCall, telegramToken } from "@/lib/connect/telegram";
import { facebookOpen, facebookToken } from "@/lib/flows/facebook";
import { threadsOpen } from "@/lib/flows/threads";
import type { LiveFlow } from "@/lib/flows/store";
import type { FlowConfig, FlowPlatform } from "@/lib/flows/types";
import { youtubeOpen } from "@/lib/flows/youtube";

/** Whether each platform lets automations send today, in words the team can use. */
export function gates(): Record<FlowPlatform, { open: boolean; why: string }> {
  return {
    whatsapp: { open: true, why: "" },
    telegram: { open: true, why: "" },
    linkedin: { open: true, why: "" },
    facebook: { open: facebookOpen(), why: "Meta still has to publish our app and allow comment replies. Build it now and turn it on the day they do." },
    youtube: { open: youtubeOpen(), why: "Google still has to allow comment replies. Build it now and turn it on the day they do." },
    threads: { open: threadsOpen(), why: "Meta still has to allow replies on Threads. Build it now and turn it on the day they do." },
    tiktok: { open: false, why: "TikTok login has to be fixed first, and TikTok decides which countries may use automatic messages. Your setup is saved for that day." },
    x: { open: false, why: "X charges for every read and reply, so it stays off until you decide to pay for it. Your setup is saved." },
  };
}

/** What is still missing before this automation could run. Empty means it is complete. */
export function missing(platform: FlowPlatform, c: FlowConfig, connectionId: string): string | null {
  const t = c.trigger;
  if (!connectionId) return "Choose which account this is for.";
  const publicOnly = platform === "youtube" || platform === "threads";
  if (platform === "linkedin") return t.scope === "post" && !t.postId ? "Choose the post to watch." : null;
  if (platform === "x") return null;
  const wordy = t.kind === "comment" || (t.kind === "message" && t.when === "word");
  if (t.kind === "comment" && t.scope === "post" && !t.postId) return "Choose the post, or switch to any post.";
  if (wordy && !t.anyWord && !t.words.length) return "Add at least one word, or switch to any word.";
  if (publicOnly) return c.publicReplies.some((r) => r.trim()) ? null : "Write at least one reply.";
  if (!c.message.text.trim()) return "Write the message they will get.";
  for (const b of c.message.buttons) {
    if (!b.label.trim()) return "One of the buttons has no words on it.";
    if ((b.then === "link" || b.then === "file") && !b.url) return `The button "${b.label}" needs a link.`;
    if (b.then === "ask" && !b.questions.some((q) => q.trim())) return `The button "${b.label}" needs at least one question.`;
  }
  if (c.nudge.on && !c.nudge.text) return "Write the follow-up message, or switch it off.";
  if (c.reminder.on && !c.reminder.text) return "Write the weekly reminder, or switch it off.";
  return null;
}

/** Last step before going live: make sure the platform will really deliver to us. */
export async function prepare(f: LiveFlow) {
  const g = gates()[f.platform];
  if (!g.open) throw new Error(g.why);
  const m = missing(f.platform, f.config, f.connectionId);
  if (m) throw new Error(m);
  if (f.platform === "facebook") {
    const { getFacebookWebhookReadiness } = await import("@/lib/meta/facebook-webhook-readiness");
    if (!(await getFacebookWebhookReadiness()).ready) throw new Error("Meta is not sending us this app's Page activity yet. The Page webhook has to be switched on in the Meta app first.");
    const { subscribeFacebookPageAutomation } = await import("@/lib/meta/facebook-inbox");
    if (!(await subscribeFacebookPageAutomation(await facebookToken(f.workspaceId, f.connectionId, f.targetId))).success) throw new Error("Facebook did not confirm the Page. Try again.");
    return;
  }
  const c = await prisma.socialConnection.findFirst({ where: { id: f.connectionId, workspaceId: f.workspaceId, platform: f.platform }, select: { id: true } });
  if (!c) throw new Error("That account is no longer connected. Reconnect it under Clients.");
  if (f.platform === "telegram") {
    const hook = await telegramCall<{ url?: string }>(await telegramToken(f.connectionId), "getWebhookInfo");
    if (hook.url) throw new Error("This bot is already being run by another tool. Create a new bot for this client, or disconnect the other tool.");
  }
}
