import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { checkPost, postSchema } from "@/lib/schedule/post-input";

export const runtime = "nodejs";

// Cancel a post that has not started publishing.
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const removed = await prisma.scheduledPost.deleteMany({
    where: { id, workspaceId, status: { in: ["SCHEDULED", "FAILED", "DRAFT"] } },
  });
  if (!removed.count) return NextResponse.json({ success: false, error: "Post cannot be cancelled now" }, { status: 409 });
  return NextResponse.json({ success: true });
}

// Move a scheduled post to a new time (used by the feed planner to reorder).
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { scheduledAt?: string } | null;
  const at = body?.scheduledAt ? new Date(body.scheduledAt) : null;
  if (!at || Number.isNaN(at.getTime())) return NextResponse.json({ success: false, error: "Invalid time" }, { status: 400 });
  const moved = await prisma.scheduledPost.updateMany({
    where: { id, workspaceId, status: "SCHEDULED" },
    data: { scheduledAt: at },
  });
  if (!moved.count) return NextResponse.json({ success: false, error: "Only scheduled posts can be moved" }, { status: 409 });
  return NextResponse.json({ success: true });
}

// Retry a failed post now. Platforms that already went out are skipped.
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const retried = await prisma.scheduledPost.updateMany({
    where: { id, workspaceId, status: "FAILED" },
    // attempts back to 1 (not 0) keeps the duplicate check on for Instagram.
    data: { status: "SCHEDULED", attempts: 1, scheduledAt: new Date(), errorMessage: null },
  });
  if (!retried.count) return NextResponse.json({ success: false, error: "Only failed posts can be retried" }, { status: 409 });
  return NextResponse.json({ success: true });
}

// Edit a draft or a scheduled post: change any part, schedule a draft, or move
// a scheduled post back to drafts. Posts already publishing or out cannot change.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Some details are missing or too long" }, { status: 400 });
  const checked = await checkPost(parsed.data, workspaceId);
  if (!checked.ok) return NextResponse.json({ success: false, error: checked.error }, { status: checked.status });
  const updated = await prisma.scheduledPost.updateMany({
    where: { id, workspaceId, status: { in: ["DRAFT", "SCHEDULED"] } },
    data: checked.data as never,
  });
  if (!updated.count) return NextResponse.json({ success: false, error: "This post is already publishing or out, so it cannot be changed" }, { status: 409 });
  const post = await prisma.scheduledPost.findUnique({ where: { id } });
  return NextResponse.json({ success: true, data: post });
}
