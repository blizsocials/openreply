import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { listPromotablePosts, promotePosts, type PromoteInput } from "@/lib/meta/promote";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const fail = (e: unknown) => NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Meta request failed" }, { status: 500 });

/** GET ?instagramId= : that account's recent posts and whether Meta lets each be promoted. */
export async function GET(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try { return NextResponse.json({ success: true, data: await listPromotablePosts(ws, req.nextUrl.searchParams.get("instagramId") ?? "") }); } catch (e) { return fail(e); }
}

/** POST: build the paused campaign. Nothing spends until someone switches it on. */
export async function POST(req: NextRequest) {
  const ws = await getCurrentWorkspaceId(); if (!ws) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try { return NextResponse.json({ success: true, data: await promotePosts(ws, (await req.json()) as PromoteInput) }); } catch (e) { return fail(e); }
}
