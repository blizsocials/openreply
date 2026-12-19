import { randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { ensureWorkspaceForUser } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * Password sign-in for platform app reviewers (Meta, LinkedIn, TikTok, Google)
 * who cannot receive our magic-link emails. It only ever signs in the one
 * reviewer address set in REVIEW_LOGIN_EMAIL, which gets its own workspace with
 * a test client, so reviewers never see the team's real clients.
 */
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function POST(request: NextRequest) {
  const base = getBaseUrl();
  try {
    return await signInReviewer(request, base);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[review-login]", detail);
    return NextResponse.redirect(`${base}/review-login?error=server&detail=${encodeURIComponent(detail.slice(0, 160))}`, 303);
  }
}

/** Says whether this browser's session cookie belongs to a live session. No secrets are returned. */
export async function GET(request: NextRequest) {
  const names = ["__Secure-authjs.session-token", "authjs.session-token"];
  const present = names.filter((n) => request.cookies.has(n));
  const token = present.map((n) => request.cookies.get(n)?.value).find(Boolean);
  const session = token ? await prisma.session.findUnique({ where: { sessionToken: token }, include: { user: { select: { email: true } } } }) : null;
  return NextResponse.json({ cookies: present, sessionFound: Boolean(session), expired: session ? session.expires < new Date() : null, email: session?.user.email ?? null });
}

async function signInReviewer(request: NextRequest, base: string) {
  const email = (process.env.REVIEW_LOGIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.REVIEW_LOGIN_PASSWORD ?? "";
  const form = await request.formData();
  const gotEmail = String(form.get("email") ?? "").trim().toLowerCase();
  const gotPassword = String(form.get("password") ?? "");
  if (!email || password.length < 12) return NextResponse.redirect(`${base}/review-login?error=off`, 303);
  if (!same(gotEmail, email) || !same(gotPassword, password)) return NextResponse.redirect(`${base}/review-login?error=wrong`, 303);

  const user = await prisma.user.upsert({ where: { email }, update: {}, create: { email, name: "App Reviewer" } });
  const ws = await ensureWorkspaceForUser(user.id, email);
  const hasClient = await prisma.connectLink.findFirst({ where: { workspaceId: ws.id, clientName: "Review Test Client" } });
  if (!hasClient)
    await prisma.connectLink.create({
      data: { workspaceId: ws.id, token: randomBytes(18).toString("base64url"), clientName: "Review Test Client", expiresAt: new Date(Date.now() + 365 * 86400_000) },
    });

  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 7 * 86400_000);
  await prisma.session.create({ data: { sessionToken, userId: user.id, expires } });
  const secure = base.startsWith("https");
  const res = NextResponse.redirect(`${base}/clients`, 303);
  res.cookies.set(secure ? "__Secure-authjs.session-token" : "authjs.session-token", sessionToken, {
    httpOnly: true, secure, sameSite: "lax", path: "/", expires,
  });
  return res;
}
