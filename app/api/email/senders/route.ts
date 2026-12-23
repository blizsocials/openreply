import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { renderEmail, sendWith } from "@/lib/growth/email";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { encryptToken } from "@/lib/meta/oauth";

export const dynamic = "force-dynamic";

const PRESETS: Record<string, { host: string; port: number; limit: number }> = {
  brevo: { host: "smtp-relay.brevo.com", port: 587, limit: 300 },
  gmail: { host: "smtp.gmail.com", port: 465, limit: 450 },
  zoho: { host: "smtp.zoho.com", port: 465, limit: 200 },
  mailjet: { host: "in-v3.mailjet.com", port: 587, limit: 200 },
  ses: { host: "email-smtp.us-east-1.amazonaws.com", port: 465, limit: 2000 },
};

export async function GET() {
  return withWorkspace(async (ws) => {
    const rows = await prisma.emailSender.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: "asc" } });
    return ok(rows.map(({ secret: _s, ...r }) => r));
  });
}

// POST { preset, host?, port?, username, password, fromName, fromEmail, replyTo?, label, dailyLimit?, instagramAccountId?, test? }
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    if (!b.fromEmail || !b.fromName) return bad("Add the from name and from email");
    let provider = "smtp", secret: string;
    if (b.preset === "resend") {
      if (!b.password) return bad("Paste the Resend API key");
      provider = "resend"; secret = String(b.password);
    } else {
      const p = PRESETS[b.preset] ?? { host: String(b.host ?? ""), port: Number(b.port ?? 587), limit: 300 };
      if (!p.host || !b.username || !b.password) return bad("Fill in the server, username and password");
      const host = b.preset === "ses" && b.host ? String(b.host) : p.host;
      const port = Number(b.port || p.port);
      secret = `${port === 465 ? "smtps" : "smtp"}://${encodeURIComponent(b.username)}:${encodeURIComponent(b.password)}@${host}:${port}`;
    }
    const enc = encryptToken(secret);
    const sender = { provider, secret: enc, fromName: String(b.fromName), fromEmail: String(b.fromEmail).trim(), replyTo: b.replyTo || null };
    if (b.test) {
      const { html, text } = renderEmail({ blocks: [{ type: "heading", text: "It works 🎉" }, { type: "text", text: "This sender is connected to Blizsocials Automations and ready to send campaigns." }], fromName: sender.fromName });
      try { await sendWith(sender, { to: String(b.test), subject: "Blizsocials test email", html, text }); }
      catch (e) { return bad(`The test email failed: ${e instanceof Error ? e.message : "unknown error"}. Check the details and try again.`); }
    }
    const row = await prisma.emailSender.create({ data: { workspaceId: ws, instagramAccountId: b.instagramAccountId || null, label: String(b.label || b.fromEmail), ...sender, dailyLimit: Number(b.dailyLimit || PRESETS[b.preset]?.limit || 300) } });
    return ok({ id: row.id });
  });
}

// PUT { id, test }: send a test email through a saved sender, to check its key.
export async function PUT(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json().catch(() => ({}));
    const to = String(b.test ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return bad("Type the email address to send the test to");
    const row = await prisma.emailSender.findFirst({ where: { id: String(b.id ?? ""), workspaceId: ws } });
    if (!row) return bad("Sender not found");
    const { html, text } = renderEmail({ blocks: [{ type: "heading", text: "It works 🎉" }, { type: "text", text: "This sender is connected to Blizsocials Automations and ready to send campaigns." }], fromName: row.fromName });
    try {
      await sendWith({ provider: row.provider, secret: row.secret, fromName: row.fromName, fromEmail: row.fromEmail, replyTo: row.replyTo }, { to, subject: "Blizsocials test email", html, text });
    } catch (e) {
      return bad(`The test email failed: ${e instanceof Error ? e.message : "unknown error"}. Remove this sender and add it again with the right key.`);
    }
    return ok(true);
  });
}

export async function DELETE(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const id = req.nextUrl.searchParams.get("id") ?? "";
    await prisma.emailSender.deleteMany({ where: { id, workspaceId: ws } });
    return ok(true);
  });
}
