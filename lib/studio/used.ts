import { prisma } from "@/lib/db/client";

/**
 * What each hook we chose really brought. A hook is followed from the plan, or
 * from a saved script, to its Schedule post and then to Instagram's numbers.
 * When somebody posts by hand, the words themselves are matched.
 */

export type UsedHook = { line: string; state: "planned" | "scheduled" | "counting" | "done"; on: string | null; url: string | null; reach: number | null; times: number | null; watch: number | null };
type Found = { line: string; on: string | null; media: string | null; scheduled: boolean };
type Result = { media_id: string; permalink: string; opening: string; reach: number | null; avg_watch_ms: number | null; published_at: Date | null };

const words = (t: string) => new Set((t.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2));
/** Same hook, small edits allowed: most of its words, and enough of them to mean something. */
export function sameHook(line: string, opening: string): boolean {
  const a = words(line), b = words(opening);
  if (a.size < 3 || !b.size) return false;
  let n = 0; for (const w of a) if (b.has(w)) n++;
  return n >= 3 && n / a.size >= 0.75;
}
/** A post needs two days before its reach says anything. */
const SETTLED = 2 * 86_400_000;
export function join(found: Found[], results: Result[], usual: number, now = Date.now()): UsedHook[] {
  const by = new Map(results.map((r) => [r.media_id, r])), seen = new Set<string>(), out: UsedHook[] = [];
  for (const f of found) {
    const key = f.line.trim().toLowerCase(); if (!key || seen.has(key)) continue; seen.add(key);
    const r = (f.media ? by.get(f.media) : null) ?? results.find((x) => sameHook(f.line, x.opening)) ?? null;
    const old = !!r?.published_at && now - r.published_at.getTime() >= SETTLED, done = !!r && old && !!r.reach;
    out.push({ line: f.line.trim(), state: done ? "done" : r || f.media ? "counting" : f.scheduled ? "scheduled" : "planned", on: r?.published_at?.toISOString() ?? f.on, url: r?.permalink || null, reach: done ? r!.reach : null, times: done && usual ? Math.round((r!.reach! / usual) * 10) / 10 : null, watch: done && r!.avg_watch_ms ? Math.round(r!.avg_watch_ms / 100) / 10 : null });
  }
  return out;
}
export const badge = (line: string, used: UsedHook[]) => used.find((u) => u.state === "done" && u.times && (u.line === line || sameHook(line, u.line)))?.times ?? null;

export async function usedHooks(ws: string, accountId: string, usual: number, marked: string[] = []): Promise<UsedHook[]> {
  const [plans, drafts, results] = await Promise.all([
    prisma.$queryRaw<{ line: string; on: string | null; media: string | null; scheduled: boolean }[]>`
      SELECT p.post->>'hook' AS line, p.post->>'date' AS on, s."publishedMediaId" AS media, coalesce(s.status::text NOT IN ('DRAFT','FAILED','CANCELED','CANCELLED'), false) AS scheduled
      FROM (SELECT DISTINCT ON (date_trunc('month', week_of)) posts FROM growth.plans WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND period='month' AND week_of >= now() - interval '95 days' ORDER BY date_trunc('month', week_of), created_at DESC) g
      CROSS JOIN LATERAL jsonb_array_elements(g.posts) AS p(post)
      LEFT JOIN public."ScheduledPost" s ON s.id = p.post->>'postId'
      WHERE coalesce(p.post->>'hook','') <> ''`,
    prisma.$queryRaw<{ line: string; media: string | null; scheduled: boolean }[]>`
      SELECT d.hook->>'spoken' AS line, s."publishedMediaId" AS media, coalesce(s.status::text NOT IN ('DRAFT','FAILED','CANCELED','CANCELLED'), false) AS scheduled FROM growth.hook_drafts d LEFT JOIN public."ScheduledPost" s ON s.id=d.scheduled_post_id
      WHERE d.workspace_id=${ws} AND d.instagram_account_id=${accountId} AND d.created_at >= now() - interval '95 days' AND coalesce(d.hook->>'spoken','') <> '' AND d.scheduled_post_id IS NOT NULL`,
    prisma.$queryRaw<Result[]>`SELECT media_id, permalink, opening, reach::float8 AS reach, avg_watch_ms::float8 AS avg_watch_ms, published_at FROM growth.post_results
      WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND published_at >= now() - interval '95 days'`,
  ]);
  const all = join([...plans, ...drafts.map((d) => ({ ...d, on: null })), ...marked.map((line) => ({ line, on: null, media: null, scheduled: false }))], results, usual);
  const rank = { done: 0, counting: 1, scheduled: 2, planned: 3 };
  return all.sort((a, b) => rank[a.state] - rank[b.state] || (b.times ?? 0) - (a.times ?? 0) || String(a.on).localeCompare(String(b.on)));
}
