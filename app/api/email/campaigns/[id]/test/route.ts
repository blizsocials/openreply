import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { type Block, renderEmail, sendWith } from "@/lib/growth/email";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const recipients = z.array(z.email()).min(1).max(5);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withWorkspace(async (ws) => {
    const body = await req.json().catch(() => null);
    const values = Array.isArray(body?.recipients) ? body.recipients : [body?.to];
    const parsed = recipients.safeParse(values.map((value: unknown) => typeof value === "string" ? value.trim() : value));
    if (!parsed.success) return bad("Enter up to five valid tester email addresses.");
    const addresses = [...new Map(parsed.data.map((value) => [value.toLowerCase(), value])).values()];
    const c = await prisma.emailCampaign.findFirst({ where: { id, workspaceId: ws } });
    if (!c) return bad("Not found", 404);
    const s = c.senderId ? await prisma.emailSender.findFirst({ where: { id: c.senderId, workspaceId: ws } }) : null;
    if (!s) return bad("Choose who the email comes from first");
    if (!c.subject.trim()) return bad("Add a subject line first.");
    const results = await Promise.all(addresses.map(async (to) => {
      const { html, text } = renderEmail({ blocks: (c.blocks ?? []) as Block[], preheader: c.preheader, fromName: s.fromName, vars: { first_name: "Ada", name: "Ada", email: to } });
      try {
        const subject = c.subject.replace(/\{\{\s*(first_name|name)\s*\}\}/g, "Ada");
        await sendWith(s, { to, subject: `[Test] ${subject}`, html, text });
        return { to, sent: true };
      } catch {
        return { to, sent: false };
      }
    }));
    if (!Array.isArray(body?.recipients)) return results[0].sent ? ok(true) : bad("The sender could not send the test email.");
    return ok(results);
  });
}
