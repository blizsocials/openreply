import { askWeb, canAskWeb } from "@/lib/ops/ask-web";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/db/client";

const FROM = process.env.EMAIL_FROM ?? "Blizsocials Automations <login@example.com>";

/** Send one plain email through the same transport the login links use. */
export async function sendEmail(to: string[], subject: string, text: string, html?: string) {
  if (!to.length) return;
  if (process.env.EMAIL_SERVER) {
    await nodemailer.createTransport(process.env.EMAIL_SERVER).sendMail({ from: FROM, to, subject, text, html });
    return;
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) { if (canAskWeb()) await askWeb("email", { to, subject, text, html }); return; }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, subject, text, html }),
  });
  if (!res.ok) throw new Error(`Email failed (${res.status})`);
}

/** Emails of everyone in a workspace, owner included. ADS_ALERT_EMAILS overrides. */
export async function workspaceEmails(workspaceId: string): Promise<string[]> {
  const fixed = process.env.ADS_ALERT_EMAILS?.split(",").map((s) => s.trim()).filter(Boolean);
  if (fixed?.length) return fixed;
  const members = await prisma.workspaceMember.findMany({ where: { workspaceId }, select: { user: { select: { email: true } } } });
  const emails: string[] = [];
  for (const m of members as Array<{ user: { email: string | null } }>) if (m.user.email && !emails.includes(m.user.email)) emails.push(m.user.email);
  return emails;
}
