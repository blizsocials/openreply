import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { upsertContact } from "@/lib/growth/contacts";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const f = await req.formData();
  const client = String(f.get("client") ?? "");
  if (f.get("website")) return NextResponse.redirect(new URL(`/join/${client}?done=1`, req.url), 303); // bot trap
  const acct = await prisma.instagramAccount.findUnique({ where: { id: client }, select: { id: true, workspaceId: true, username: true } });
  if (!acct) return NextResponse.redirect(new URL("/", req.url), 303);
  const email = String(f.get("email") ?? ""), phone = String(f.get("phone") ?? "");
  if (email || phone) {
    await upsertContact({
      workspaceId: acct.workspaceId, instagramAccountId: acct.id, name: String(f.get("name") ?? ""), email, phone,
      tags: [String(f.get("tag") ?? "signup form").slice(0, 40)], source: "email_signup",
      emailConsent: !!f.get("email_ok") && !!email, whatsappOptIn: !!f.get("wa_ok") && !!phone,
      activity: { kind: "created", summary: `Joined @${acct.username}'s list through the signup page` },
    });
  }
  return NextResponse.redirect(new URL(`/join/${client}?done=1`, req.url), 303);
}
