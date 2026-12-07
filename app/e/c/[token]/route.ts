import { NextRequest, NextResponse } from "next/server";
import { APP_URL, recordClick } from "@/lib/growth/email";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const u = req.nextUrl.searchParams.get("u") ?? "";
  if (!/^https?:\/\//i.test(u)) return NextResponse.redirect(APP_URL);
  await recordClick(token, u).catch(() => {});
  return NextResponse.redirect(u, 302);
}
