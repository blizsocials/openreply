import { prisma } from "@/lib/db/client";
import { createInstagramContext, getAllUserMedia, getMediaInsights } from "@/lib/instagram/provider";
import { generate } from "@/lib/growth/ai";
import { HOOK_TYPES, getSettings, type Hook } from "@/lib/growth/production";

/**
 * Production Suite results loop. Every day each client's recent posts are
 * measured (reach, views, average watch time for Reels, shares, saves) and
 * tagged with the hook type they used: from the Production Suite draft when
 * the caption matches one, otherwise read from the caption's opening line.
 * That shows which hook types actually win for each client, and our own
 * breakout posts join that client's proof library.
 */

const DAYS = 60;
const TYPE_IDS = HOOK_TYPES.map((t) => t.id);
const firstLine = (s = "") => s.split(/\n/).map((l) => l.trim()).find(Boolean)?.slice(0, 300) ?? "";
const norm = (s = "") => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80);
const median = (xs: number[]) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export async function pullResults(ws: string, accountId: string): Promise<{ measured: number; classified: number }> {
  const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId: ws } });
  if (!account) throw new Error("Client not found");
  const context = await createInstagramContext(account);
  const since = Date.now() - DAYS * 86400000;
  const media = (await getAllUserMedia({ context, max: 40 })).filter((m) => m.timestamp && Date.parse(m.timestamp) >= since);

  // Drafts from the Production Suite, matched by caption, give the true hook type.
  // A draft sent through "Use in Schedule" is linked to its post, which is exact;
  // otherwise fall back to matching the caption.
  const drafts = await prisma.$queryRaw<{ id: string; hook: Hook; caption: string; media_id: string | null }[]>`SELECT d.id::text, d.hook, coalesce(d.script->>'caption','') AS caption, sp."publishedMediaId" AS media_id FROM growth.hook_drafts d LEFT JOIN public."ScheduledPost" sp ON sp.id = d.scheduled_post_id WHERE d.workspace_id=${ws} AND d.instagram_account_id=${accountId}`;
  type DraftRow = { id: string; hook: Hook; caption: string; media_id: string | null };
  const byMedia = new Map<string, DraftRow>(drafts.filter((d) => d.media_id).map((d) => [d.media_id as string, d] as [string, DraftRow]));
  const byCaption = new Map<string, DraftRow>(drafts.filter((d) => d.caption).map((d) => [norm(d.caption), d] as [string, DraftRow]));

  let measured = 0;
  for (const m of media) {
    const video = m.media_product_type === "REELS" || m.media_type === "VIDEO";
    const base = video ? ["views", "reach", "saved", "shares", "likes", "comments"] : ["reach", "saved", "shares", "likes", "comments"];
    let ins: Record<string, number> | null = null;
    // Average watch time exists only for Reels; if Instagram refuses it, read the rest.
    for (const metrics of video ? [[...base, "ig_reels_avg_watch_time"], base] : [base]) {
      ins = (await getMediaInsights({ context, mediaId: m.id, metrics }).catch(() => null)) as Record<string, number> | null;
      if (ins) break;
    }
    const draft = byMedia.get(m.id) ?? byCaption.get(norm(m.caption ?? ""));
    const opening = firstLine(m.caption ?? "");
    await prisma.$executeRaw`INSERT INTO growth.post_results(workspace_id,instagram_account_id,media_id,permalink,opening,media_type,published_at,views,reach,likes,comments,saves,shares,avg_watch_ms,hook_type,hook_source,draft_id,fetched_at)
      VALUES(${ws},${accountId},${m.id},${m.permalink ?? ""},${opening},${m.media_product_type ?? m.media_type ?? ""},${m.timestamp ? new Date(m.timestamp) : null},
        ${ins?.views ?? null},${ins?.reach ?? null},${ins?.likes ?? m.like_count ?? null},${ins?.comments ?? m.comments_count ?? null},${ins?.saved ?? null},${ins?.shares ?? null},${ins?.ig_reels_avg_watch_time ?? null},
        ${draft ? (draft.hook.type ?? "") : ""},${draft ? "draft" : ""},${draft ? draft.id : null}::uuid,now())
      ON CONFLICT (workspace_id,instagram_account_id,media_id) DO UPDATE SET views=EXCLUDED.views, reach=EXCLUDED.reach, likes=EXCLUDED.likes, comments=EXCLUDED.comments,
        saves=EXCLUDED.saves, shares=EXCLUDED.shares, avg_watch_ms=EXCLUDED.avg_watch_ms, permalink=EXCLUDED.permalink, opening=EXCLUDED.opening, fetched_at=now(),
        hook_type=CASE WHEN EXCLUDED.hook_source='draft' THEN EXCLUDED.hook_type ELSE growth.post_results.hook_type END,
        hook_source=CASE WHEN EXCLUDED.hook_source='draft' THEN 'draft' ELSE growth.post_results.hook_source END,
        draft_id=coalesce(EXCLUDED.draft_id, growth.post_results.draft_id)`;
    measured++;
  }
  const classified = await classifyOpenings(ws, accountId).catch(() => 0);
  await addOwnOutliers(ws, accountId).catch(() => 0);
  return { measured, classified };
}

/** Posts not made in the Production Suite: read the hook type from the caption's opening line. */
async function classifyOpenings(ws: string, accountId: string) {
  const rows = await prisma.$queryRaw<{ media_id: string; opening: string }[]>`SELECT media_id, opening FROM growth.post_results
    WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND hook_type='' AND opening<>'' LIMIT 40`;
  if (!rows.length) return 0;
  const raw = await generate(`Classify the opening line of each social media post by hook type, one of ${JSON.stringify(TYPE_IDS)}, or "none" if it is not a hook at all (for example only hashtags or a plain announcement).
${rows.map((r, i) => `${i}. "${r.opening}"`).join("\n")}
Reply with JSON only: {"items":[{"i":number,"type":string}]}`, { json: true, temperature: 0, bulk: true, timeoutMs: 30000, deadlineMs: 35000 });
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return 0; }
  const items = (Array.isArray(parsed) ? parsed : (parsed as { items?: unknown[] }).items ?? []) as { i?: number | string; type?: string }[];
  let n = 0;
  for (const [pos, it] of items.entries()) {
    const row = rows[it.i === undefined ? pos : Number(it.i)];
    if (!row) continue;
    const type = TYPE_IDS.includes(it.type ?? "") ? (it.type as string) : "none";
    await prisma.$executeRaw`UPDATE growth.post_results SET hook_type=${type}, hook_source='caption' WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND media_id=${row.media_id} AND hook_source=''`;
    n++;
  }
  return n;
}

/** Our own posts that reached 2x or more the account's usual reach join that client's proof library. */
async function addOwnOutliers(ws: string, accountId: string) {
  const rows = await prisma.$queryRaw<{ media_id: string; permalink: string; opening: string; reach: number; published_at: Date | null; hook_type: string }[]>`SELECT media_id, permalink, opening, reach::float8 AS reach, published_at, hook_type FROM growth.post_results
    WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND reach IS NOT NULL`;
  if (rows.length < 8) return 0; // too few posts to know what "usual" is
  const usual = median(rows.map((r) => r.reach));
  if (!usual) return 0;
  const account = await prisma.instagramAccount.findUnique({ where: { id: accountId }, select: { username: true } });
  const niche = (await getSettings(ws, accountId)).niche;
  let added = 0;
  for (const r of rows) {
    const multiple = r.reach / usual;
    if (multiple < 2 || !r.permalink || !r.opening) continue;
    await prisma.$executeRaw`INSERT INTO growth.hook_proofs(workspace_id,instagram_account_id,source,url,creator,title,hook_text,hook_type,metric,value,baseline,multiple,published_at,niche,mechanism)
      VALUES(${ws},${accountId},'instagram',${r.permalink},${`@${account?.username ?? "client"} (ours)`},${r.opening},${r.opening},${r.hook_type === "none" ? "" : r.hook_type},'engagement',${Math.round(r.reach)},${Math.round(usual)},${Math.round(multiple * 100) / 100},${r.published_at},${niche},'One of our own posts: reach well above this account''s usual.')
      ON CONFLICT (workspace_id,url) DO UPDATE SET value=EXCLUDED.value, baseline=EXCLUDED.baseline, multiple=EXCLUDED.multiple`;
    added++;
  }
  return added;
}

export type ResultsSummary = {
  posts: number;
  usual: { reach: number; sendsPer1k: number; watchSeconds: number };
  byType: { type: string; name: string; posts: number; reachVsUsual: number; sendsPer1k: number; watchSeconds: number | null; best: { permalink: string; opening: string; reach: number } | null; verdict: "winning" | "average" | "weak" | "too few" }[];
  top: { permalink: string; opening: string; reach: number; shares: number; hookType: string; source: string; multiple: number }[];
  updatedAt: string | null;
};

/** Which hook types win for this client: reach against the account's usual, sends per 1,000 reached, watch time. */
export async function resultsSummary(ws: string, accountId: string): Promise<ResultsSummary> {
  const rows = await prisma.$queryRaw<{ permalink: string; opening: string; reach: number | null; shares: number | null; avg_watch_ms: number | null; hook_type: string; hook_source: string; fetched_at: Date }[]>`SELECT permalink, opening, reach::float8 AS reach, shares::float8 AS shares, avg_watch_ms::float8 AS avg_watch_ms, hook_type, hook_source, fetched_at
    FROM growth.post_results WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND published_at >= now() - interval '60 days'`;
  const measured = rows.filter((r) => r.reach && r.reach > 0);
  const usualReach = median(measured.map((r) => r.reach as number));
  const spk = (r: { shares: number | null; reach: number | null }) => ((r.shares ?? 0) / (r.reach as number)) * 1000;
  const usualSends = median(measured.map(spk));
  const watched = measured.filter((r) => r.avg_watch_ms);
  const byType = HOOK_TYPES.map((t) => {
    const g = measured.filter((r) => r.hook_type === t.id);
    const reachVsUsual = usualReach ? Math.round((median(g.map((r) => r.reach as number)) / usualReach) * 100) / 100 : 0;
    const w = g.filter((r) => r.avg_watch_ms);
    const best = [...g].sort((a, b) => (b.reach as number) - (a.reach as number))[0];
    const verdict: "winning" | "average" | "weak" | "too few" = g.length < 2 ? "too few" : reachVsUsual >= 1.2 ? "winning" : reachVsUsual >= 0.85 ? "average" : "weak";
    return {
      type: t.id, name: t.name, posts: g.length, reachVsUsual,
      sendsPer1k: Math.round(median(g.map(spk)) * 10) / 10,
      watchSeconds: w.length ? Math.round(median(w.map((r) => (r.avg_watch_ms as number) / 1000)) * 10) / 10 : null,
      best: best ? { permalink: best.permalink, opening: best.opening, reach: best.reach as number } : null,
      verdict,
    };
  }).filter((x) => x.posts > 0).sort((a, b) => (b.verdict === "too few" ? -1 : 0) - (a.verdict === "too few" ? -1 : 0) || b.reachVsUsual - a.reachVsUsual);
  const top = [...measured].sort((a, b) => (b.reach as number) - (a.reach as number)).slice(0, 5).map((r) => ({
    permalink: r.permalink, opening: r.opening, reach: r.reach as number, shares: r.shares ?? 0, hookType: r.hook_type, source: r.hook_source,
    multiple: usualReach ? Math.round(((r.reach as number) / usualReach) * 100) / 100 : 0,
  }));
  const latest = rows.reduce((t, r) => Math.max(t, r.fetched_at.getTime()), 0);
  return {
    posts: measured.length,
    usual: { reach: Math.round(usualReach), sendsPer1k: Math.round(usualSends * 10) / 10, watchSeconds: watched.length ? Math.round(median(watched.map((r) => (r.avg_watch_ms as number) / 1000)) * 10) / 10 : 0 },
    byType, top, updatedAt: latest ? new Date(latest).toISOString() : null,
  };
}

/** For the writer: this client's own winning hook types. */
export async function ownWinnersText(ws: string, accountId: string) {
  const s = await resultsSummary(ws, accountId).catch(() => null);
  if (!s || !s.posts) return "no results measured yet";
  const lines = s.byType.filter((t) => t.verdict !== "too few").map((t) => `- ${t.name}: ${t.posts} posts, reach ${t.reachVsUsual}x this account's usual (${t.verdict})`);
  return lines.length ? lines.join("\n") : "not enough posts per hook type yet";
}

/** Worker: refresh every client with a niche set, once a day. */
let lastRun = 0;
export async function refreshResults() {
  if (Date.now() - lastRun < 20 * 3600000) return;
  lastRun = Date.now();
  // Every client, so Schedule can show each published post's results, plus any
  // Production Suite client set up before its Instagram row (kept for safety).
  const rows = await prisma.$queryRaw<{ workspace_id: string; instagram_account_id: string }[]>`
    SELECT "workspaceId" AS workspace_id, id AS instagram_account_id FROM public."InstagramAccount"
    UNION SELECT workspace_id, instagram_account_id FROM growth.hook_settings`;
  for (const r of rows) await pullResults(r.workspace_id, r.instagram_account_id).catch((e) => console.warn("[Results]", r.instagram_account_id, e instanceof Error ? e.message : e));
}
