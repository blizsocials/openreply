import { prisma } from "@/lib/db/client";
import { generate } from "@/lib/growth/ai";
import { getSettings } from "@/lib/growth/production";
import { trendRadar, type Trend } from "@/lib/growth/virality";

/**
 * Trending now. Once a day, fast-rising short videos (YouTube Shorts gaining
 * views fastest, as a stand-in for what is hot on Reels and TikTok, which offer
 * no free trend data) are checked against each client's brand voice. Only the
 * ones that genuinely fit are kept, with why and how this brand would do it.
 * The team sends them to the client, who answers in their portal. A trend the
 * team spotted anywhere goes through the same check. Trends expire after 3 days.
 */

export const TREND_DAYS = 3;
const GENERAL_TERMS = ["trending Nigeria", "viral trend challenge", "Naija trend"];

export type Pitch = {
  id: string; instagram_account_id: string; title: string; url: string; channel: string; views: number | null; per_hour: number | null;
  fit: number; why: string; idea: string; caption: string; added_by: "scan" | "team"; status: string; client_note: string | null;
  sent_at: Date | null; decided_at: Date | null; post_id: string | null; created_at: Date;
};

type Verdict = { id: string; fit: number; why: string; idea: string; caption: string };

async function voiceOf(ws: string, accountId: string) {
  const [row] = await prisma.$queryRaw<{ profile: unknown }[]>`SELECT profile FROM growth.voices WHERE workspace_id=${ws} AND instagram_account_id=${accountId}`;
  return row?.profile ?? null;
}

/** Asks the AI which candidates fit this brand. Returns only real fits (60 and up). */
async function judge(username: string, voice: unknown, candidates: Array<{ id: string; title: string; channel: string; perHour?: number }>, max = 5): Promise<Verdict[]> {
  if (!candidates.length) return [];
  const raw = await generate(`You are a social media strategist at a Lagos agency. Decide which of these trends the brand @${username} should jump on.
Brand voice: ${JSON.stringify(voice).slice(0, 4000)}
Trends right now (id, title, creator, views per hour):
${candidates.map((c) => `- ${c.id} | ${c.title.slice(0, 160)} | ${c.channel.slice(0, 60)}${c.perHour ? ` | ${c.perHour}/h` : ""}`).join("\n")}
A trend can come from any niche, but it must fit this brand: its audience, tone and offers, and it must be safe (nothing political, mocking, sexual, tragic or off-brand). Be strict: most trends will not fit, and that is fine.
For each one that fits, give a fit score from 60 to 100, one plain sentence on why it fits, how this brand would do it (what to film or design, in 1 or 2 sentences), and a short caption in the brand's voice. Never invent prices, offers or facts.
Reply with JSON only: {"picks":[{"id":string,"fit":number,"why":string,"idea":string,"caption":string}]} with at most ${max} picks, best first. An empty list is a fine answer.`, { json: true, temperature: 0.4, bulk: true, timeoutMs: 40000, deadlineMs: 45000 });
  let parsed: { picks?: Verdict[] } = {};
  try { parsed = JSON.parse(raw); } catch { return []; }
  const ids = new Set(candidates.map((c) => c.id));
  return (parsed.picks ?? []).filter((p) => p && ids.has(p.id) && Number(p.fit) >= 60).slice(0, max).map((p) => ({
    id: p.id,
    fit: Math.min(100, Math.round(Number(p.fit))),
    why: String(p.why ?? "").slice(0, 600),
    idea: String(p.idea ?? "").slice(0, 1200),
    caption: String(p.caption ?? "").replace(/[\u2013\u2014]/g, ",").slice(0, 2200),
  }));
}

/** Finds fitting trends for one client now. Used by the daily run and the "Find trends now" button. */
export async function scanClient(ws: string, accountId: string, pool?: Trend[]): Promise<{ found: number; reason?: string }> {
  const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId: ws }, select: { id: true, username: true } });
  if (!account) return { found: 0, reason: "Client not found" };
  const voice = await voiceOf(ws, account.id);
  if (!voice) return { found: 0, reason: "Set up this client's brand voice in Growth Studio first, so trends are judged against their brand." };
  const settings = await getSettings(ws, account.id);
  const general = pool ?? await trendRadar(ws, GENERAL_TERMS, "NG");
  const niche = [settings.niche, ...settings.keywords].filter(Boolean).length ? await trendRadar(ws, [settings.niche, ...settings.keywords].filter(Boolean), settings.region || "NG").catch(() => []) : [];
  const seen = new Set((await prisma.$queryRaw<{ source_id: string }[]>`SELECT source_id FROM growth.trend_pitches WHERE workspace_id=${ws} AND instagram_account_id=${account.id}`).map((r: { source_id: string }) => r.source_id));
  const byId = new Map<string, Trend>();
  for (const t of [...niche, ...general]) if (!seen.has(t.id) && !byId.has(t.id)) byId.set(t.id, t);
  const candidates = [...byId.values()].sort((a, b) => b.perHour - a.perHour).slice(0, 25);
  const picks = await judge(account.username, voice, candidates);
  for (const p of picks) {
    const t = byId.get(p.id)!;
    await prisma.$executeRaw`INSERT INTO growth.trend_pitches(workspace_id,instagram_account_id,source_id,title,url,channel,views,per_hour,fit,why,idea,caption,added_by)
      VALUES(${ws},${account.id},${t.id},${t.title.slice(0, 300)},${t.url},${t.channel.slice(0, 200)},${t.views},${t.perHour},${p.fit},${p.why},${p.idea},${p.caption},'scan')
      ON CONFLICT (workspace_id,instagram_account_id,source_id) DO NOTHING`;
  }
  return { found: picks.length };
}

/** A trend the team spotted (on TikTok, Instagram, anywhere): checked for fit like the rest. */
export async function addTeamTrend(ws: string, accountId: string, input: { title: string; url: string; note: string }): Promise<{ fit: boolean; pitch?: Pitch; reason?: string }> {
  const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId: ws }, select: { id: true, username: true } });
  if (!account) throw new Error("Client not found");
  const voice = await voiceOf(ws, account.id);
  if (!voice) throw new Error("Set up this client's brand voice in Growth Studio first.");
  const title = `${input.title.trim()}${input.note.trim() ? ` (${input.note.trim()})` : ""}`.slice(0, 300);
  const sourceId = `team:${Date.now().toString(36)}`;
  const [v] = await judge(account.username, voice, [{ id: sourceId, title, channel: input.url ? new URL(input.url).hostname : "spotted by the team" }], 1);
  if (!v) return { fit: false, reason: "The AI does not think this trend fits the brand. It has not been added." };
  const [pitch] = await prisma.$queryRaw<Pitch[]>`INSERT INTO growth.trend_pitches(workspace_id,instagram_account_id,source_id,title,url,channel,fit,why,idea,caption,added_by)
    VALUES(${ws},${account.id},${sourceId},${input.title.trim().slice(0, 300)},${input.url.slice(0, 600)},'spotted by the team',${v.fit},${v.why},${v.idea},${v.caption},'team')
    RETURNING id::text, instagram_account_id, title, url, channel, views::float8 AS views, per_hour::float8 AS per_hour, fit, why, idea, caption, added_by, status, client_note, sent_at, decided_at, post_id, created_at`;
  return { fit: true, pitch };
}

/** Live pitches for a client (or all clients), newest and best first. */
export async function listPitches(ws: string, accountId?: string | null): Promise<Pitch[]> {
  const since = new Date(Date.now() - TREND_DAYS * 86400000);
  return accountId
    ? prisma.$queryRaw<Pitch[]>`SELECT id::text, instagram_account_id, title, url, channel, views::float8 AS views, per_hour::float8 AS per_hour, fit, why, idea, caption, added_by, status, client_note, sent_at, decided_at, post_id, created_at
        FROM growth.trend_pitches WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND status <> 'dismissed' AND (created_at >= ${since} OR status IN ('accepted','drafted'))
        ORDER BY (status='new') DESC, fit DESC, created_at DESC LIMIT 20`
    : prisma.$queryRaw<Pitch[]>`SELECT id::text, instagram_account_id, title, url, channel, views::float8 AS views, per_hour::float8 AS per_hour, fit, why, idea, caption, added_by, status, client_note, sent_at, decided_at, post_id, created_at
        FROM growth.trend_pitches WHERE workspace_id=${ws} AND status <> 'dismissed' AND created_at >= ${since} ORDER BY fit DESC, created_at DESC LIMIT 40`;
}

/** Makes an urgent draft from a trend, dated tomorrow at 10:00 Lagos unless given a time. */
export async function draftFromPitch(ws: string, pitchId: string, approved: boolean): Promise<string> {
  const [p] = await prisma.$queryRaw<Pitch[]>`SELECT id::text, instagram_account_id, title, url, idea, caption, post_id, status FROM growth.trend_pitches WHERE id=${pitchId}::uuid AND workspace_id=${ws}` as unknown as Pitch[];
  if (!p) throw new Error("That trend is no longer available.");
  if (p.post_id) return p.post_id;
  const at = new Date(Date.now() + 24 * 3600_000);
  at.setUTCHours(9, 0, 0, 0); // 10:00 Lagos
  const post = await prisma.scheduledPost.create({
    data: {
      workspaceId: ws,
      instagramAccountId: p.instagram_account_id,
      caption: p.caption,
      mediaAssetIds: [],
      platforms: ["instagram"],
      socialConnectionIds: [],
      mediaKind: "REEL",
      scheduledAt: at,
      status: "DRAFT",
      tags: ["Trend"],
      teamNote: `Trend, make it fast (trends fade in days). ${p.title}${p.url ? ` ${p.url}` : ""}. How: ${p.idea}`.slice(0, 1000),
      planId: `trend:${p.id}`,
    } as never,
  });
  if (approved) await prisma.postApproval.create({ data: { workspaceId: ws, scheduledPostId: post.id, status: "APPROVED", note: "The client said yes to this trend", decidedAt: new Date() } }).catch(() => null);
  await prisma.$executeRaw`UPDATE growth.trend_pitches SET post_id=${post.id}, status=CASE WHEN status='accepted' THEN 'accepted' ELSE 'drafted' END WHERE id=${pitchId}::uuid AND workspace_id=${ws}`;
  return post.id;
}

let lastRun = 0;
/** Daily: every client with a brand voice. One shared pool of general trends per workspace. */
export async function refreshTrendPitches() {
  if (Date.now() - lastRun < 20 * 3600000) return;
  lastRun = Date.now();
  const clients = await prisma.$queryRaw<{ workspace_id: string; instagram_account_id: string }[]>`SELECT workspace_id, instagram_account_id FROM growth.voices`;
  const pools = new Map<string, Trend[]>();
  for (const c of clients) {
    try {
      if (!pools.has(c.workspace_id)) pools.set(c.workspace_id, await trendRadar(c.workspace_id, GENERAL_TERMS, "NG").catch(() => []));
      await scanClient(c.workspace_id, c.instagram_account_id, pools.get(c.workspace_id));
    } catch (e) {
      console.warn("[Trends]", c.instagram_account_id, e instanceof Error ? e.message : e);
    }
  }
}
