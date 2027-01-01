import { prisma } from "@/lib/db/client";
import { upcomingMoments, type Moment } from "@/lib/growth/moments";
import { getSettings, USE_CASES } from "@/lib/growth/production";
import { resultsSummary } from "@/lib/growth/results";
import { nigeriaSearches } from "@/lib/growth/searches";
import type { Brain, Times } from "./types";

/**
 * What a strategist would want on the desk before planning a client's month:
 * who they are, what really worked, when their people are around, what people
 * ask, what rivals got right, and the days everybody will be talking about.
 */

export type Evidence = {
  niche: string;
  posts: number;
  usualReach: number;
  wins: { name: string; times: number; posts: number }[];
  weak: { name: string; times: number }[];
  best: { opening: string; times: number; permalink: string }[];
  times: Times & { from: number };
  questions: string[];
  comments: number;
  moments: Moment[];
  rivals: string[];
  searches: { term: string; about: string }[];
  recent: string[];
};

/** Best hours and weekdays from real reach, in Lagos time. Needs a few posts in a slot before it counts. */
export function timesFrom(rows: { at: Date; reach: number }[]): Times & { from: number } {
  const usable = rows.filter((r) => r.reach > 0);
  if (usable.length < 8) return { hours: [], days: [], from: usable.length };
  const rank = (key: (d: Date) => number, need: number, ok: (k: number) => boolean) => {
    const by = new Map<number, number[]>();
    for (const r of usable) { const k = key(new Date(r.at.getTime() + 3_600_000)); by.set(k, [...(by.get(k) ?? []), r.reach]); }
    const mid = (l: number[]) => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    return [...by.entries()].filter(([k, l]) => l.length >= need && ok(k)).sort((a, b) => mid(b[1]) - mid(a[1])).map(([k]) => k);
  };
  // Nobody should be told to post at 3 am because one post was once sent then.
  return { hours: rank((d) => d.getUTCHours(), 2, (h) => h >= 6 && h <= 22).slice(0, 3), days: rank((d) => (d.getUTCDay() + 6) % 7, 2, () => true).slice(0, 2), from: usable.length };
}

export async function brainOf(ws: string, accountId: string): Promise<{ brain: Brain; updatedAt: Date } | null> {
  const [row] = await prisma.$queryRaw<{ profile: Brain; updated_at: Date }[]>`SELECT profile, updated_at FROM growth.voices WHERE workspace_id=${ws} AND instagram_account_id=${accountId}`;
  return row ? { brain: row.profile ?? {}, updatedAt: row.updated_at } : null;
}

const asksSomething = (s: string) => /\?|\b(how much|price|cost|where|when|do you|can i|can you|is it|which|abeg|available|deliver|location)\b/i.test(s);

export async function gather(ws: string, accountId: string, month: string): Promise<Evidence> {
  const from = new Date(Math.max(Date.now(), Date.parse(`${month}-01T00:00:00Z`) - 3_600_000));
  const [settings, results, rows, comments, comps, searches, recent] = await Promise.all([
    getSettings(ws, accountId),
    resultsSummary(ws, accountId).catch(() => null),
    prisma.$queryRaw<{ at: Date; reach: number }[]>`SELECT published_at AS at, reach::float8 AS reach FROM growth.post_results WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND reach IS NOT NULL AND published_at >= now() - interval '120 days'`.catch(() => []),
    prisma.dmLog.findMany({ where: { workspaceId: ws, instagramAccountId: accountId, createdAt: { gte: new Date(Date.now() - 60 * 86_400_000) } }, orderBy: { createdAt: "desc" }, take: 200, select: { commentText: true } }).catch(() => []),
    prisma.competitor.findMany({ where: { workspaceId: ws, instagramAccountId: accountId }, take: 5, select: { id: true, username: true } }).catch(() => []),
    nigeriaSearches().catch(() => []),
    prisma.scheduledPost.findMany({ where: { workspaceId: ws, instagramAccountId: accountId, caption: { not: "" } }, orderBy: { scheduledAt: "desc" }, take: 20, select: { caption: true } }),
  ]);
  const snaps = await Promise.all(comps.map((c) => prisma.competitorSnapshot.findFirst({ where: { competitorId: c.id }, orderBy: { date: "desc" }, select: { topPosts: true } }).catch(() => null)));
  const rivals = comps.flatMap((c, i) => ((snaps[i]?.topPosts as { top?: { caption?: string; like_count?: number; comments_count?: number }[] } | null)?.top ?? []).slice(0, 2).map((p) => `@${c.username}: "${(p.caption ?? "").split("\n")[0].slice(0, 120)}" (${p.like_count ?? 0} likes, ${p.comments_count ?? 0} comments)`));
  const all = comments.map((c) => c.commentText.trim()).filter((t) => t.length > 6);
  const counted = new Map<string, number>();
  for (const t of all.filter(asksSomething)) { const k = t.toLowerCase().replace(/\s+/g, " ").slice(0, 160); counted.set(k, (counted.get(k) ?? 0) + 1); }
  const last = new Date(`${month}-01T00:00:00Z`); last.setUTCMonth(last.getUTCMonth() + 1, 3);
  return {
    niche: settings.niche,
    posts: results?.posts ?? 0,
    usualReach: results?.usual.reach ?? 0,
    wins: (results?.byType ?? []).filter((t) => t.verdict === "winning").slice(0, 3).map((t) => ({ name: t.name, times: t.reachVsUsual, posts: t.posts })),
    weak: (results?.byType ?? []).filter((t) => t.verdict === "weak").slice(0, 3).map((t) => ({ name: t.name, times: t.reachVsUsual })),
    best: (results?.top ?? []).filter((p) => p.opening && p.multiple >= 1.3).slice(0, 4).map((p) => ({ opening: p.opening, times: p.multiple, permalink: p.permalink })),
    times: timesFrom(rows),
    questions: [...counted.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t),
    comments: all.length,
    moments: upcomingMoments(from, Math.max(1, Math.round((last.getTime() - from.getTime()) / 86_400_000))).slice(0, 8),
    rivals,
    searches: searches.slice(0, 6).map((s) => ({ term: s.term, about: s.headline })),
    recent: recent.map((p) => p.caption.split("\n")[0].slice(0, 110)).filter(Boolean),
  };
}

/** The evidence as the writer reads it. Says "not known" rather than leaving a gap the AI would fill itself. */
export function evidenceText(e: Evidence): string {
  const wd = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  return [
    `Field: ${e.niche || "see the brand"}`,
    e.posts ? `Measured posts in the last 60 days: ${e.posts}. Usual reach: ${e.usualReach} accounts.` : "No measured posts yet, so treat this month as the first test.",
    e.wins.length ? `Openings that win for them: ${e.wins.map((w) => `${w.name} (${w.times}x their usual reach over ${w.posts} posts)`).join("; ")}` : "No opening has clearly won yet.",
    e.weak.length ? `Openings that do badly for them: ${e.weak.map((w) => `${w.name} (${w.times}x)`).join("; ")}` : "",
    e.best.length ? `Their best openings, word for word: ${e.best.map((b) => `"${b.opening}" (${b.times}x)`).join("; ")}` : "",
    e.times.days.length ? `Best days: ${e.times.days.map((d) => wd[d]).join(" and ")}.` : "",
    e.questions.length ? `Real comments people left on their page: ${e.questions.map((q) => `"${q}"`).join("; ")}` : "No customer questions collected yet.",
    e.rivals.length ? `What is working for rivals (learn from it, never copy): ${e.rivals.join("; ")}` : "",
    e.recent.length ? `Openings already used lately (do not repeat): ${e.recent.slice(0, 14).map((r) => `"${r}"`).join("; ")}` : "",
  ].filter(Boolean).join("\n");
}

export const useCaseText = () => USE_CASES.map((u) => `${u.name}: ${u.structure}`).join("\n");
