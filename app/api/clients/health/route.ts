import { NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { createInstagramContext, getUserInfo } from "@/lib/instagram/provider";
import { listPages } from "@/lib/meta/ads-tools";
import { TokenExpiredError } from "@/lib/meta/client";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type State = "ok" | "out" | "none" | "unknown";
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

/** Asks each platform whether the saved sign-in still works, instead of trusting that a row exists. */
export async function GET() {
  const ws = await getCurrentWorkspaceId();
  if (!ws) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const [accounts, saved] = await Promise.all([
    prisma.instagramAccount.findMany({ where: { workspaceId: ws } }),
    prisma.socialConnection.findMany({ where: { workspaceId: ws, platform: { notIn: ["gdrive", "meta_ads"] } }, select: { id: true, platform: true, expiresAt: true, refreshToken: true } }),
  ]);
  const pages = within(listPages(ws), 12_000).catch(() => null);
  const clients = await Promise.all(accounts.map(async (a) => {
    let instagram: State = "unknown", picture: string | null = null, followers: number | null = null;
    try {
      const me = await within((async () => getUserInfo({ context: await createInstagramContext(a) }))(), 9000);
      instagram = "ok"; picture = me.profile_picture_url ?? null; followers = me.followers_count ?? null;
    } catch (e) { if (e instanceof TokenExpiredError) instagram = "out"; }
    const list = await pages;
    const page = list?.find((p) => p.instagramId === a.instagramId || p.instagram?.toLowerCase() === a.username.toLowerCase());
    return { id: a.id, picture, followers, instagram, facebook: (list ? (page ? "ok" : "none") : "unknown") as State, facebookName: page?.name ?? null };
  }));
  // Short-lived passes renew themselves. Only one that has run out and cannot renew needs a person.
  const now = Date.now();
  const connections = saved.map((c) => ({ id: c.id, state: (c.expiresAt && c.expiresAt.getTime() < now && !c.refreshToken ? "out" : "ok") as State }));
  return NextResponse.json({ success: true, data: { clients, connections } }, { headers: { "Cache-Control": "private, max-age=60" } });
}
