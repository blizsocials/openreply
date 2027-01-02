import { gapsIn } from "./email-ready";
import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { addressProblem, BRAKE_MIN, BRAKE_RATE, HARD_BOUNCE, warmupCap } from "@/lib/growth/email-safety";
import { prisma } from "@/lib/db/client";
import { decryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials Email: Mailchimp-style campaigns on the cheapest sending there
 * is. A sender is any SMTP server (Brevo free: 300 a day, Gmail, Zoho, Amazon
 * SES at $0.10 per 1,000) or a Resend key. The worker sends in small batches
 * and respects each sender's daily limit, carrying on the next day by itself.
 */

export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://automations.blizsocials.com").replace(/\/$/, "");

export { renderEmail, type Block } from "@/lib/growth/email-render";
import { renderEmail, type Block } from "@/lib/growth/email-render";

type Sender = { provider: string; secret: string; fromName: string; fromEmail: string; replyTo: string | null };

export async function sendWith(sender: Sender, msg: { to: string; subject: string; html: string; text: string; headers?: Record<string, string> }) {
  const secret = decryptToken(sender.secret);
  const from = `${sender.fromName} <${sender.fromEmail}>`;
  if (sender.provider === "resend") {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text, reply_to: sender.replyTo ?? undefined, headers: msg.headers }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }
  await nodemailer.createTransport(secret).sendMail({ from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, replyTo: sender.replyTo ?? undefined, headers: msg.headers });
}

const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);

/** Build the recipient list and start sending (or wait for the scheduled time). */
export async function queueCampaign(workspaceId: string, campaignId: string, scheduledAt?: Date | null, allowGaps = false) {
  const c = await prisma.emailCampaign.findFirst({ where: { id: campaignId, workspaceId } });
  if (!c) throw new Error("Campaign not found");
  if (!c.senderId) throw new Error("Choose who the email comes from");
  // Each client sends only through its own senders, so one client's list or
  // reputation can never touch another client's (or Blizsocials') domain.
  const owner = await prisma.emailSender.findFirst({ where: { id: c.senderId, workspaceId }, select: { instagramAccountId: true } });
  if (!owner) throw new Error("That sender no longer exists. Choose another.");
  if ((owner.instagramAccountId ?? null) !== (c.instagramAccountId ?? null)) throw new Error("This sender belongs to a different client. Choose one of this client's own senders.");
  if (!c.subject.trim()) throw new Error("Add a subject line");
  if (!Array.isArray(c.blocks) || !(c.blocks as unknown[]).length) throw new Error("The email is empty");
  // A customer must never receive "[Brand]". Somebody has to say the brackets are meant to be there.
  const gaps = gapsIn({ subject: c.subject, preheader: c.preheader, blocks: c.blocks as Block[] });
  if (gaps.length && !allowGaps) throw new Error(`Fill these first: ${gaps.slice(0, 3).join(", ")}${gaps.length > 3 ? ` and ${gaps.length - 3} more` : ""}.`);
  const contacts = await prisma.contact.findMany({
    where: { workspaceId, emailStatus: "subscribed", email: { not: null }, ...(c.instagramAccountId ? { instagramAccountId: c.instagramAccountId } : {}), ...(c.audienceTags.length ? { tags: { hasSome: c.audienceTags } } : {}) },
    select: { id: true, email: true },
  });
  if (!contacts.length) throw new Error("Nobody matches this audience yet. Contacts need an email and email consent.");
  await prisma.emailSend.createMany({
    data: contacts.map((x) => ({ campaignId, contactId: x.id, email: x.email!, token: randomBytes(12).toString("base64url") })),
    skipDuplicates: true,
  });
  const total = await prisma.emailSend.count({ where: { campaignId } });
  await prisma.emailCampaign.update({ where: { id: campaignId }, data: { total, pausedReason: null, status: scheduledAt && scheduledAt > new Date() ? "SCHEDULED" : "SENDING", scheduledAt: scheduledAt ?? new Date() } });
  return { total };
}

/** Provider replies that mean "this account cannot send more right now". */
const QUOTA_ERROR = /quota|daily limit|sending limit|limit exceeded|rate limit|too many (messages|emails|requests)|throttl|\b(421|450|451|452|454)\b|4\.7\.0|5\.4\.5/i;

/** Worker tick: send the next small batch for every campaign that is due. */
export async function processEmailQueue() {
  const due = await prisma.emailCampaign.findMany({ where: { OR: [{ status: "SENDING" }, { status: "SCHEDULED", scheduledAt: { lte: new Date() } }] }, take: 20 });
  let sentNow = 0;
  for (const c of due) {
    if (c.status === "SCHEDULED") await prisma.emailCampaign.update({ where: { id: c.id }, data: { status: "SENDING" } });
    const chosen = c.senderId ? await prisma.emailSender.findUnique({ where: { id: c.senderId } }) : null;
    if (!chosen) {
      await prisma.emailCampaign.update({ where: { id: c.id }, data: { status: "FAILED" } });
      continue;
    }
    const day = today();
    const roomOf = (x: { sentDay: string | null; sentToday: number; dailyLimit: number }) => Math.max(0, x.dailyLimit - (x.sentDay === day ? x.sentToday : 0));
    // Free senders share the load: when the chosen one is out of today's quota, any other
    // sender in this workspace with the same from address carries on (several free accounts
    // sending as one address), so a big list goes out today instead of over several days.
    let sender = chosen;
    if (!roomOf(chosen)) {
      const pool = await prisma.emailSender.findMany({ where: { workspaceId: c.workspaceId, fromEmail: chosen.fromEmail, instagramAccountId: chosen.instagramAccountId, id: { not: chosen.id } }, orderBy: { createdAt: "asc" } });
      sender = pool.find((x) => roomOf(x) > 0) ?? chosen;
    }
    const usedToday = sender.sentDay === day ? sender.sentToday : 0;
    // Warm-up: the whole from-address (every sender sharing it) has a daily
    // ceiling that grows each day, so the domain never jumps from nothing to
    // thousands in one day.
    const family = await prisma.emailSender.findMany({ where: { workspaceId: c.workspaceId, fromEmail: sender.fromEmail, instagramAccountId: sender.instagramAccountId }, select: { sentDay: true, sentToday: true, warmupStartedAt: true } });
    const familyToday = family.reduce((n, x) => n + (x.sentDay === day ? x.sentToday : 0), 0);
    const started = family.map((x) => x.warmupStartedAt).filter((x): x is Date => !!x).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
    const room = Math.min(roomOf(sender), Math.max(0, warmupCap(started) - familyToday));
    if (!room) continue; // today's sending (daily limits or warm-up) is used up; carries on tomorrow
    const batch = await prisma.emailSend.findMany({ where: { campaignId: c.id, status: "QUEUED" }, take: Math.min(room, 40) });
    if (!batch.length) {
      await prisma.emailCampaign.update({ where: { id: c.id }, data: { status: "SENT", sentAt: c.sentAt ?? new Date() } });
      continue;
    }
    const blocks = (c.blocks ?? []) as Block[];
    let ok = 0, bad = 0, senderFull = false;
    for (const s of batch) {
      const contact = await prisma.contact.findUnique({ where: { id: s.contactId }, select: { name: true, emailStatus: true } });
      if (contact?.emailStatus !== "subscribed") {
        await prisma.emailSend.update({ where: { id: s.id }, data: { status: "SKIPPED" } });
        continue;
      }
      const problem = await addressProblem(s.email);
      if (problem) {
        await prisma.emailSend.update({ where: { id: s.id }, data: { status: "SKIPPED", error: problem } });
        await prisma.contact.update({ where: { id: s.contactId }, data: { emailStatus: "invalid" } }).catch(() => {});
        continue;
      }
      const unsub = `${APP_URL}/e/u/${s.token}`;
      const { html, text } = renderEmail({
        blocks, preheader: c.preheader, fromName: sender.fromName,
        vars: { name: contact.name?.split(" ")[0] || "there", first_name: contact.name?.split(" ")[0] || "there", email: s.email },
        link: (u) => `${APP_URL}/e/c/${s.token}?u=${encodeURIComponent(u)}`,
        unsubscribeUrl: unsub, pixelUrl: `${APP_URL}/e/o/${s.token}.gif`,
      });
      try {
        await sendWith(sender, { to: s.email, subject: c.subject.replace(/\{\{\s*(first_name|name)\s*\}\}/g, contact.name?.split(" ")[0] || "there"), html, text, headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
        await prisma.emailSend.update({ where: { id: s.id }, data: { status: "SENT", sentAt: new Date(), error: null } });
        await prisma.contactActivity.create({ data: { workspaceId: c.workspaceId, contactId: s.contactId, kind: "email_sent", summary: `Was sent the email "${c.subject}"` } });
        ok++;
      } catch (e) {
        const message = e instanceof Error ? e.message : "Failed";
        // The provider says this account is out of sends (its own count can run
        // ahead of ours, e.g. after test emails) or is throttling us: keep the
        // email queued, mark this sender full for today, and let the next sender
        // with the same from address carry on from the next minute.
        if (QUOTA_ERROR.test(message)) {
          await prisma.emailSend.update({ where: { id: s.id }, data: { error: `Waiting for another sender: ${message.slice(0, 200)}` } });
          senderFull = true;
          break;
        }
        await prisma.emailSend.update({ where: { id: s.id }, data: { status: "FAILED", error: message.slice(0, 300) } });
        // A dead address is remembered so no future campaign sends to it.
        if (HARD_BOUNCE.test(message)) await prisma.contact.update({ where: { id: s.contactId }, data: { emailStatus: "bounced" } }).catch(() => {});
        bad++;
      }
    }
    sentNow += ok;
    await prisma.emailSender.update({ where: { id: sender.id }, data: { sentDay: day, sentToday: senderFull ? Math.max(sender.dailyLimit, usedToday + ok + bad) : usedToday + ok + bad, ...(!sender.warmupStartedAt && ok + bad > 0 ? { warmupStartedAt: new Date() } : {}) } });
    const after = await prisma.emailCampaign.update({ where: { id: c.id }, data: { sent: { increment: ok }, failed: { increment: bad } } });
    // Automatic brakes: too many refusals means a bad list or a provider
    // problem. Stop before the domain's reputation is damaged, and tell us.
    const attempted = after.sent + after.failed;
    if (bad > 0 && attempted >= BRAKE_MIN && after.failed / attempted > BRAKE_RATE) {
      const reason = `Paused automatically: ${after.failed} of ${attempted} emails were refused (${Math.round((after.failed / attempted) * 100)}%). Check the list and the sender before resuming.`;
      await prisma.emailCampaign.update({ where: { id: c.id }, data: { status: "PAUSED", pausedReason: reason } });
      await fetch(`https://ntfy.sh/${process.env.NTFY_TOPIC ?? "bliz-alerts-e3da9ac37f"}`, { method: "POST", headers: { Title: `Email paused: ${c.name}`, Priority: "4", Tags: "warning" }, body: reason }).catch(() => {});
    }
  }
  return { sentNow };
}

export async function recordOpen(token: string) {
  const s = await prisma.emailSend.findUnique({ where: { token } });
  if (!s || s.openedAt) return;
  await prisma.emailSend.update({ where: { id: s.id }, data: { openedAt: new Date() } });
  const c = await prisma.emailCampaign.update({ where: { id: s.campaignId }, data: { opens: { increment: 1 } } });
  await prisma.contactActivity.create({ data: { workspaceId: c.workspaceId, contactId: s.contactId, kind: "email_open", summary: `Opened "${c.subject}"` } });
}

export async function recordClick(token: string, url: string) {
  const s = await prisma.emailSend.findUnique({ where: { token } });
  if (!s) return;
  const first = !s.clickedAt;
  await prisma.emailSend.update({ where: { id: s.id }, data: { clickedAt: s.clickedAt ?? new Date(), openedAt: s.openedAt ?? new Date() } });
  const c = await prisma.emailCampaign.update({ where: { id: s.campaignId }, data: { ...(first ? { clicks: { increment: 1 } } : {}), ...(!s.openedAt ? { opens: { increment: 1 } } : {}) } });
  await prisma.contactActivity.create({ data: { workspaceId: c.workspaceId, contactId: s.contactId, kind: "email_click", summary: `Clicked ${url} in "${c.subject}"` } });
  await prisma.contact.update({ where: { id: s.contactId }, data: { lastActivityAt: new Date() } });
}

export async function unsubscribe(token: string) {
  const s = await prisma.emailSend.findUnique({ where: { token } });
  if (!s) return false;
  const contact = await prisma.contact.findUnique({ where: { id: s.contactId } });
  if (contact?.emailStatus === "unsubscribed") return true;
  await prisma.contact.update({ where: { id: s.contactId }, data: { emailStatus: "unsubscribed" } });
  const c = await prisma.emailCampaign.update({ where: { id: s.campaignId }, data: { unsubscribes: { increment: 1 } } });
  await prisma.contactActivity.create({ data: { workspaceId: c.workspaceId, contactId: s.contactId, kind: "email_unsub", summary: `Unsubscribed from emails (from "${c.subject}")` } });
  return true;
}
