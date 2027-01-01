import { prisma } from "@/lib/db/client";
import { LAGOS, zonedInputToDate } from "@/lib/schedule/time-zone";

/**
 * Growth Studio plans (a week or a month of post ideas) become Schedule
 * drafts at their planned times, once, when the client approves the plan in
 * their portal or the team adds it by hand. The team then adds the media and
 * schedules each one. The pure parts are covered by tests.
 */

export type PlanPeriod = "week" | "month";
export type PlanPost = { day?: string; date?: string; time?: string; pillar?: string; format?: string; hook?: string; caption?: string; visual?: string; hashtags?: string[]; cta?: string; goal?: string };

export type PlanDraft = {
  caption: string;
  scheduledAt: Date;
  mediaKind: "IMAGE" | "REEL";
  story: boolean;
  tags: string[];
  teamNote: string;
};

/** The plan's first and last day (inclusive), for showing it and finding the current one. */
export function planRange(start: Date, period: PlanPeriod): { start: Date; end: Date } {
  const end = new Date(start);
  if (period === "month") {
    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(end.getUTCDate() - 1);
  } else {
    end.setUTCDate(end.getUTCDate() + 6);
  }
  return { start, end };
}

/** "Week of 29 December" or "January 2027". */
export function planLabel(start: Date, period: PlanPeriod): string {
  return period === "month"
    ? start.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
    : `Week of ${start.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}`;
}

/** The first day of next month, "YYYY-MM-01", in Lagos. */
export function nextMonthStart(now = new Date()): string {
  const lagos = new Date(now.getTime() + 60 * 60_000);
  const d = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth() + 1, 1));
  return d.toISOString().slice(0, 10);
}

const tagify = (h: string) => (h.startsWith("#") ? h : `#${h.replace(/\s+/g, "")}`);

/** One planned idea as a draft: the hook opens the caption, hashtags close it, the brief goes in the team note. */
export function planPostToDraft(p: PlanPost, period: PlanPeriod): PlanDraft | null {
  if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return null;
  const time = p.time && /^\d{1,2}:\d{2}$/.test(p.time) ? p.time.padStart(5, "0") : "10:00";
  const scheduledAt = zonedInputToDate(`${p.date}T${time}`, LAGOS);
  if (Number.isNaN(scheduledAt.getTime())) return null;
  const hook = (p.hook ?? "").trim();
  let body = (p.caption ?? "").trim();
  if (hook && !body.toLowerCase().startsWith(hook.toLowerCase().slice(0, 25))) body = `${hook}\n\n${body}`.trim();
  const tags = (p.hashtags ?? []).map((h) => h.trim()).filter(Boolean).map(tagify);
  const caption = [body, tags.length && !tags.every((t) => body.includes(t)) ? tags.join(" ") : ""].filter(Boolean).join("\n\n").slice(0, 2200);
  const format = (p.format ?? "").toLowerCase();
  const note = [
    `From the approved ${period === "month" ? "monthly" : "weekly"} plan.`,
    p.visual ? `Shoot or design: ${p.visual.trim()}.` : "",
    p.goal ? `Goal: ${p.goal.trim()}.` : "",
  ].filter(Boolean).join(" ").replace(/\.\./g, ".").slice(0, 1000);
  return {
    caption,
    scheduledAt,
    mediaKind: format.includes("reel") || format.includes("video") ? "REEL" : "IMAGE",
    story: format.includes("story"),
    tags: [...new Set([p.pillar?.trim(), period === "month" ? "Monthly plan" : "Weekly plan"].filter((t): t is string => !!t).map((t) => t.slice(0, 30)))],
    teamNote: note,
  };
}

type Kept = PlanPost & { written?: boolean; postId?: string; draftId?: string };
type Feedback = { reaction?: string; note?: string };
const SOON = 10 * 60_000;

/** One planned post becomes one draft, and the plan remembers which. */
async function makeDraft(ws: string, plan: { id: string; instagram_account_id: string; period: PlanPeriod }, index: number, p: Kept, fb: Feedback | undefined, approved: boolean): Promise<string | null> {
  const d = planPostToDraft(p, plan.period);
  if (!d || p.written === false || p.postId || d.scheduledAt.getTime() < Date.now() + SOON) return null;
  // The client's note on this one post travels with it, and it is not marked approved.
  const clientNote = fb?.reaction === "change" && fb.note ? fb.note.trim() : "";
  if (clientNote) d.teamNote = `Client asked: ${clientNote}. ${d.teamNote}`.slice(0, 1000);
  const post = await prisma.scheduledPost.create({
    data: {
      workspaceId: ws, instagramAccountId: plan.instagram_account_id, caption: d.caption, mediaAssetIds: [], platforms: ["instagram"], socialConnectionIds: [],
      mediaKind: d.mediaKind, scheduledAt: d.scheduledAt, status: "DRAFT", tags: d.tags, teamNote: d.teamNote, planId: plan.id,
      ...(d.story ? { platformSettings: { instagram: { format: "STORY" } } } : {}),
    } as never,
  });
  await prisma.$executeRaw`UPDATE growth.plans SET posts=jsonb_set(posts, ARRAY[${String(index)},'postId']::text[], to_jsonb(${post.id}::text)) WHERE id=${plan.id}::uuid AND jsonb_array_length(posts) > ${index}`;
  // Ties the script's opening to the post, so results know which kind of opening it was.
  if (p.draftId) await prisma.$executeRaw`UPDATE growth.hook_drafts SET scheduled_post_id=${post.id} WHERE id=${p.draftId}::uuid AND workspace_id=${ws}`.catch(() => 0);
  if (clientNote) await prisma.postApproval.create({ data: { workspaceId: ws, scheduledPostId: post.id, status: "CHANGES", note: clientNote, decidedAt: new Date() } }).catch(() => null);
  else if (approved) await prisma.postApproval.create({ data: { workspaceId: ws, scheduledPostId: post.id, status: "APPROVED", note: `Approved with the ${plan.period === "month" ? "monthly" : "weekly"} plan${fb?.reaction === "like" ? " (the client liked this one)" : ""}`, decidedAt: new Date() } }).catch(() => null);
  return post.id;
}

/**
 * Adds a plan's posts to Schedule as drafts, once. `approved` marks each
 * post as approved by the client (they approved the whole plan), so the
 * portal does not ask them about each post again.
 */
export async function draftsFromPlan(workspaceId: string, planId: string, opts: { approved: boolean }): Promise<{ created: number; skipped: number; already: boolean }> {
  const [plan] = await prisma.$queryRaw<{ id: string; instagram_account_id: string; posts: Kept[]; period: PlanPeriod; post_feedback: Record<string, Feedback> | null }[]>`
    UPDATE growth.plans SET drafted_at=now() WHERE id=${planId}::uuid AND workspace_id=${workspaceId} AND drafted_at IS NULL
    RETURNING id::text, instagram_account_id, posts, period, post_feedback`;
  if (!plan) return { created: 0, skipped: 0, already: true };
  let created = 0, skipped = 0;
  for (const [i, p] of (Array.isArray(plan.posts) ? plan.posts : []).entries()) {
    if (p.postId) continue; // already there, added on its own earlier
    if (await makeDraft(workspaceId, plan, i, p, plan.post_feedback?.[String(i)], opts.approved)) created++; else skipped++;
  }
  return { created, skipped, already: false };
}

/** One post on its own, before or after the rest of the plan. */
export async function draftOne(workspaceId: string, planId: string, index: number): Promise<string> {
  const [plan] = await prisma.$queryRaw<{ id: string; instagram_account_id: string; posts: Kept[]; period: PlanPeriod; client_status: string | null; post_feedback: Record<string, Feedback> | null }[]>`SELECT id::text, instagram_account_id, posts, period, client_status, post_feedback FROM growth.plans WHERE id=${planId}::uuid AND workspace_id=${workspaceId}`;
  const p = plan?.posts[index];
  if (!p) throw new Error("That post is no longer in the plan.");
  if (p.postId) return p.postId;
  if (p.written === false) throw new Error("Write this post first.");
  const id = await makeDraft(workspaceId, plan, index, p, plan.post_feedback?.[String(index)], plan.client_status === "approved");
  if (!id) throw new Error("Its time has already passed. Move it to a later day first.");
  return id;
}
