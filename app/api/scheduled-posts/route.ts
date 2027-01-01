import { NextRequest, NextResponse } from "next/server";
import { checkPost, postSchema } from "@/lib/schedule/post-input";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const accountId = request.nextUrl.searchParams.get("instagramAccountId");
  const posts = await prisma.scheduledPost.findMany({
    where: { workspaceId, ...(accountId && accountId !== "all" ? { instagramAccountId: accountId } : {}) },
    orderBy: { scheduledAt: "desc" },
    take: 400,
  });
  // The client's answer from their portal (approved or changes asked), shown on the calendar.
  const approvals = posts.length
    ? await prisma.postApproval.findMany({ where: { workspaceId, scheduledPostId: { in: posts.map((p) => p.id) } }, select: { scheduledPostId: true, status: true, note: true, decidedAt: true } })
    : [];
  const byPost = new Map(approvals.map((a) => [a.scheduledPostId, { status: a.status, note: a.note, decidedAt: a.decidedAt }]));
  // Instagram results for published posts, measured once a day (growth.post_results).
  const mediaIds = posts.map((p) => p.publishedMediaId).filter((m): m is string => !!m);
  type Row = { media_id: string; reach: number | null; views: number | null; likes: number | null; comments: number | null; saves: number | null; shares: number | null; fetched_at: Date | null };
  const rows: Row[] = mediaIds.length
    ? await prisma.$queryRaw<Row[]>`SELECT media_id, reach::float8 AS reach, views::float8 AS views, likes::float8 AS likes, comments::float8 AS comments, saves::float8 AS saves, shares::float8 AS shares, fetched_at FROM growth.post_results WHERE workspace_id=${workspaceId} AND media_id = ANY(${mediaIds})`.catch(() => [] as Row[])
    : [];
  const byMedia = new Map(rows.map((r) => [r.media_id, { reach: r.reach, views: r.views, likes: r.likes, comments: r.comments, saves: r.saves, shares: r.shares, fetchedAt: r.fetched_at }]));
  return NextResponse.json({ success: true, data: posts.map((p) => ({ ...p, approval: byPost.get(p.id) ?? null, results: p.publishedMediaId ? byMedia.get(p.publishedMediaId) ?? null : null })) });
}

export async function POST(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? "Some details are missing or too long" }, { status: 400 });
  const input = parsed.data;
  const checked = await checkPost(input, workspaceId);
  if (!checked.ok) return NextResponse.json({ success: false, error: checked.error }, { status: checked.status });
  const post = await prisma.scheduledPost.create({ data: { workspaceId, ...checked.data, ...(input.fromSheet ? { planId: "sheet" } : {}) } as never });
  if (input.draftId && checked.accountId) {
    // Ties the Production Suite draft to this post, so its results are tagged
    // with the exact hook type rather than matched by caption.
    await prisma.$executeRaw`UPDATE growth.hook_drafts SET scheduled_post_id=${post.id} WHERE id=${input.draftId}::uuid AND workspace_id=${workspaceId} AND instagram_account_id=${checked.accountId}`.catch(() => 0);
  }
  return NextResponse.json({ success: true, data: post }, { status: 201 });
}
