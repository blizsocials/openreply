import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";

/** Rewards tracking links: count the click, then send the visitor on. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{2,47}$/.test(slug)) return NextResponse.redirect(new URL("/", request.url), 302);
  const [link] = await prisma.$queryRaw<{ id: string; target: string }[]>`SELECT id,target FROM rewards.links WHERE slug=${slug} AND NOT archived`;
  if (!link) return NextResponse.redirect(new URL("/", request.url), 302);
  const bot = /bot|crawl|spider|preview|facebookexternalhit|whatsapp/i.test(request.headers.get("user-agent") || "");
  if (!bot) await prisma.$executeRaw`INSERT INTO rewards.link_clicks(link_id,day,n) VALUES(${link.id}::uuid,(now() AT TIME ZONE 'Africa/Lagos')::date,1)
    ON CONFLICT (link_id,day) DO UPDATE SET n=rewards.link_clicks.n+1`.catch(() => undefined);
  return NextResponse.redirect(new URL(link.target, request.url), 302);
}
