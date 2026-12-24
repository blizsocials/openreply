import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { encryptToken } from "@/lib/meta/oauth";
import { readLinkedinPending } from "@/lib/connect/linkedin-pending";

export const runtime = "nodejs";

// POST (form): save the LinkedIn Pages the person ticked. Pages from the same
// sign-in that were not ticked are removed from this workspace, so a Page can
// never stay connected without having been chosen.
export async function POST(request: NextRequest) {
  const base = getBaseUrl();
  const pending = readLinkedinPending(request.cookies.get("li_pending")?.value);
  if (!pending) return NextResponse.redirect(`${base}/clients?linkedin=invalid`, 303);
  const back = (q: string) => {
    const res = NextResponse.redirect(pending.l ? `${base}/connect/${pending.l}?${q}` : `${base}/clients?${q}`, 303);
    res.cookies.delete("li_pending");
    return res;
  };
  const form = await request.formData();
  const chosen = new Set(form.getAll("page").map(String));
  const keep = pending.pages.filter((p) => chosen.has(p.id));
  if (!keep.length) return back("linkedin=denied");
  const t = pending.t;
  for (const p of keep) {
    const data = {
      name: p.name,
      handle: p.vanity ?? p.id,
      avatarUrl: null,
      accessToken: encryptToken(t.access_token),
      refreshToken: t.refresh_token ? encryptToken(t.refresh_token) : null,
      expiresAt: new Date(Date.now() + t.expires_in * 1000),
      ...(pending.clientName ? { clientName: pending.clientName } : {}),
      ...(pending.instagramAccountId ? { instagramAccountId: pending.instagramAccountId } : {}),
    };
    await prisma.socialConnection.upsert({
      where: { workspaceId_platform_externalId: { workspaceId: pending.w, platform: "linkedin", externalId: p.id } },
      update: data,
      create: { ...data, workspaceId: pending.w, platform: "linkedin", externalId: p.id, clientName: pending.clientName || p.name },
    });
  }
  const dropped = pending.pages.filter((p) => !chosen.has(p.id)).map((p) => p.id);
  if (dropped.length) await prisma.socialConnection.deleteMany({ where: { workspaceId: pending.w, platform: "linkedin", externalId: { in: dropped } } });
  return back("linkedin=connected");
}
