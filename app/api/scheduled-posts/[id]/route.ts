import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { checkPost, postSchema } from "@/lib/schedule/post-input";
import { CONFIRMED, noteKey, unsureKeys, type Ids } from "@/lib/publishing/send-once";
import { cleanSettings, type PlatformSettings } from "@/lib/schedule/platform-settings";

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

// Move a scheduled post to a new time (calendar drag, feed planner swap), or
// { stopRepeat: true } to end a repeating series (its next post stays, once).
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { scheduledAt?: string; stopRepeat?: boolean } | null;
  if (body?.stopRepeat) {
    const post = await prisma.scheduledPost.findFirst({ where: { id, workspaceId }, select: { id: true, repeatOfId: true } });
    if (!post) return NextResponse.json({ success: false, error: "Post not found" }, { status: 404 });
    const root = post.repeatOfId ?? post.id;
    const stopped = await prisma.scheduledPost.updateMany({
      where: { workspaceId, OR: [{ id: post.id }, { id: root }, { repeatOfId: root }], status: { in: ["DRAFT", "SCHEDULED", "PUBLISHING", "FAILED"] } },
      data: { repeatEveryDays: null, repeatUntil: null },
    });
    return NextResponse.json({ success: true, data: { stopped: stopped.count } });
  }
  const at = body?.scheduledAt ? new Date(body.scheduledAt) : null;
  if (!at || Number.isNaN(at.getTime())) return NextResponse.json({ success: false, error: "Invalid time" }, { status: 400 });
  // Drafts can be moved too (a planned draft sits at its intended time on the calendar).
  const moved = await prisma.scheduledPost.updateMany({
    where: { id, workspaceId, status: { in: ["SCHEDULED", "DRAFT"] } },
    data: { scheduledAt: at },
  });
  if (!moved.count) return NextResponse.json({ success: false, error: "Only scheduled posts and drafts can be moved" }, { status: 409 });
  return NextResponse.json({ success: true });
}

// Retry a failed post now. Platforms that already went out are skipped.
// { live: { key: boolean } } carries a person's answer for a platform we could
// not confirm: true means it is there, false means it is not, so send it.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as {
    live?: Record<string, boolean>;
    reviewedDestinations?: boolean;
    confirmedTimely?: boolean;
  } | null;
  if (body?.reviewedDestinations !== true || body?.confirmedTimely !== true) {
    return NextResponse.json({ success: false, error: "Review every destination and confirm this post is still timely before retrying" }, { status: 400 });
  }
  const answers = body.live ?? {};
  const now = await prisma.scheduledPost.findFirst({ where: { id, workspaceId, status: "FAILED" }, select: { externalPostIds: true, updatedAt: true } });
  if (!now) return NextResponse.json({ success: false, error: "Only failed posts can be retried" }, { status: 409 });
  const ids = { ...((now.externalPostIds as Ids | null) ?? {}) };
  if (unsureKeys(ids).some((key) => typeof answers[key] !== "boolean")) {
    return NextResponse.json({ success: false, error: "Confirm whether each uncertain destination is already live" }, { status: 400 });
  }
  for (const key of unsureKeys(ids)) {
    if (typeof answers[key] !== "boolean") continue;
    delete ids[noteKey(key)];
    if (answers[key]) ids[key] = CONFIRMED;
  }
  const retried = await prisma.scheduledPost.updateMany({
    where: { id, workspaceId, status: "FAILED", updatedAt: now.updatedAt },
    // attempts back to 1 (not 0) keeps the duplicate check on for Instagram.
    data: { status: "SCHEDULED", attempts: 1, scheduledAt: new Date(), errorMessage: null, externalPostIds: ids },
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
  if (!parsed.success) return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? "Some details are missing or too long" }, { status: 400 });
  const input = parsed.data;
  const before = await prisma.scheduledPost.findFirst({ where: { id, workspaceId } });
  if (!before) return NextResponse.json({ success: false, error: "Post not found" }, { status: 404 });
  if (before.status !== "DRAFT" && before.status !== "SCHEDULED") {
    return NextResponse.json({ success: false, error: "This post is already publishing or out, so it cannot be changed" }, { status: 409 });
  }
  // Someone else saved this post after this editor opened it: say so instead
  // of silently overwriting their work.
  if (input.baseUpdatedAt && !input.overwrite && before.updatedAt.toISOString() !== new Date(input.baseUpdatedAt).toISOString()) {
    return NextResponse.json({ success: false, code: "CHANGED", error: "Someone else changed this post while you were editing", data: before }, { status: 409 });
  }
  const checked = await checkPost(input, workspaceId);
  if (!checked.ok) return NextResponse.json({ success: false, error: checked.error }, { status: checked.status });
  const updated = await prisma.scheduledPost.updateMany({
    where: { id, workspaceId, status: { in: ["DRAFT", "SCHEDULED"] }, ...(input.baseUpdatedAt && !input.overwrite ? { updatedAt: before.updatedAt } : {}) },
    data: checked.data as never,
  });
  if (!updated.count) return NextResponse.json({ success: false, code: "CHANGED", error: "Someone else changed this post while you were editing", data: await prisma.scheduledPost.findUnique({ where: { id } }) }, { status: 409 });
  // What the client approved has changed, so their approval no longer stands:
  // the post goes back to waiting for them in the portal.
  const d = checked.data as { caption: string; mediaAssetIds: string[]; videoUrl: string | null };
  const contentChanged = before.caption !== d.caption || before.mediaAssetIds.join() !== d.mediaAssetIds.join() || (before.videoUrl ?? null) !== (d.videoUrl ?? null) || JSON.stringify(before.platformSettings ?? null) !== JSON.stringify(cleanSettings(input.platformSettings as PlatformSettings | null) ?? null);
  // A post from a client-approved plan keeps its approval while the team adds
  // the media; changing the wording itself sends it back to the client.
  const keepPlanApproval = !!before.planId && !/^(again|sheet)/.test(before.planId) && before.caption === d.caption && JSON.stringify((before.platformSettings as { captions?: unknown } | null)?.captions ?? null) === JSON.stringify(cleanSettings(input.platformSettings as PlatformSettings | null)?.captions ?? null);
  if (contentChanged && !keepPlanApproval) await prisma.postApproval.deleteMany({ where: { workspaceId, scheduledPostId: id } });
  const post = await prisma.scheduledPost.findUnique({ where: { id } });
  return NextResponse.json({ success: true, data: post });
}


