import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db/client";
import { generate } from "@/lib/growth/ai";
import { momentById, type Moment } from "@/lib/growth/moments";
import { onceADay, remember } from "@/lib/growth/once";
import { getSettings } from "@/lib/growth/production";
import { nigeriaSearches } from "@/lib/growth/searches";
import { trendRadar, type Trend } from "@/lib/growth/virality";

/**
 * Trending now. Once a day, what Nigerians are searching for on Google and the
 * YouTube Shorts gaining views fastest (Reels and TikTok offer no free trend
 * data) are checked against each client's brand voice. Only the
 * ones that genuinely fit are kept, with why and how this brand would do it.
 * The team sends them to the client, who answers in their portal. A trend the
 * team spotted anywhere goes through the same check. Trends expire after 3 days.
 * Ideas for a known day (Valentine's, Eid) live in the same place and stay until
 * the day has passed; their source_id is "date:<yyyy-mm-dd>:<moment>:<n>".
 */

export const TREND_DAYS = 3;
const GENERAL_TERMS = ["trending Nigeria", "viral trend challenge", "Naija trend"];

export type Pitch = {
  id: string; instagram_account_id: string; title: string; url: string; channel: string; views: number | null; per_hour: number | null;
  fit: number; why: string; idea: string; caption: string; added_by: "scan" | "team"; status: string; client_note: string | null;
  sent_at: Date | null; decided_at: Date | null; post_id: string | null; created_at: Date; source_id: string;
};
const COLUMNS = Prisma.sql`id::text, instagram_account_id, source_id, title, url, channel, views::float8 AS views, per_hour::float8 AS per_hour, fit, why, idea, caption, added_by, status, client_note, sent_at, decided_at, post_id, created_at`;
/** Trends for 3 days; ideas for a day until that day is over. */
export const LIVE = (since: Date) => Prisma.sql`(CASE WHEN source_id LIKE 'date:%' THEN split_part(source_id,':',2) >= to_char(now() AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD') ELSE created_at >= ${since} END)`;

type Verdict = { id: string; fit: number; why: string; idea: string; caption: string };

async function voiceOf(ws: string, accountId: string) {
  const [row] = await prisma.$queryRaw<{ profile: unknown }[]>`SELECT profile FROM growth.voices WHERE workspace_id=${ws} AND instagram_account_id=${accountId}`;
  return row?.profile ?? null;
}

/** Asks the AI which candidates fit this brand. Returns only real fits (60 and up). */
async function judge(username: string, voice: unknown, candidates: Array<{ id: string; title: string; channel: string; perHour?: number; about?: string }>, max = 5): Promise<Verdict[]> {
  if (!candidates.length) return [];
  const raw = await generate(`You are a social media strategist at a Lagos agency. Decide which of these trends the brand @${username} should jump on.
Brand voice: ${JSON.stringify(voice).slice(0, 4000)}
Trends right now (id, title, where it is trending, how fast, what it is about):
${candidates.map((c) => `- ${c.id} | ${c.title.slice(0, 160)} | ${c.channel.slice(0, 60)}${c.perHour ? ` | ${c.perHour} views an hour` : ""}${c.about ? ` | ${c.about.slice(0, 200)}` : ""}`).join("\n")}
A trend can come from any niche, but it must fit this brand: its audience, tone and offers, and it must be safe (nothing political, mocking, sexual, tragic or off-brand; never a death, an accident, a crime, a court case or an election). Be strict: most trends will not fit, and that is fine.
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

type Candidate = Trend & { /** Only on Google searches: the news behind the word. */ about?: string };
/** What is rising for everybody: shared by every client, so it is asked for once. */
async function generalPool(ws: string): Promise<Candidate[]> {
  const [shorts, searches] = await Promise.allSettled([remember(`shorts:${ws}:general`, 20 * 3600, () => trendRadar(ws, GENERAL_TERMS, "NG")), nigeriaSearches()]);
  const out: Candidate[] = [
    ...(shorts.status === "fulfilled" ? shorts.value : []),
    ...(searches.status === "fulfilled" ? searches.value.map((s) => ({ id: s.id, url: s.url, title: s.term, channel: "Google searches in Nigeria", views: s.traffic, hours: 24, perHour: 0, about: s.headline })) : []),
  ];
  if (!out.length && shorts.status === "rejected") throw shorts.reason;
  return out;
}

/** Finds fitting trends for one client now. Used by the daily run and the "Find trends now" button. */
export async function scanClient(ws: string, accountId: string, pool?: Candidate[]): Promise<{ found: number; reason?: string }> {
  const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId: ws }, select: { id: true, username: true } });
  if (!account) return { found: 0, reason: "Client not found" };
  const voice = await voiceOf(ws, account.id);
  if (!voice) return { found: 0, reason: "Set up this client's brand voice in Growth Studio first, so trends are judged against their brand." };
  const settings = await getSettings(ws, account.id);
  // One source failing (YouTube allows few free searches a day) must not hide what the others found.
  const nicheTerms = [settings.niche, ...settings.keywords].filter(Boolean).slice(0, 3);
  let trouble = "";
  const general = pool ?? await generalPool(ws).catch((e) => { trouble = e instanceof Error ? e.message : ""; return [] as Candidate[]; });
  const niche: Candidate[] = nicheTerms.length ? await remember(`shorts:${ws}:${nicheTerms.join("|").toLowerCase()}`, 20 * 3600, () => trendRadar(ws, nicheTerms, settings.region || "NG")).catch((e) => { trouble ||= e instanceof Error ? e.message : ""; return []; }) : [];
  if (!general.length && !niche.length) return { found: 0, reason: /quota/i.test(trouble) ? "YouTube's free searches for today are used up. They come back around 9 in the morning." : "No trend source answered. Try again in an hour." };
  const seen = new Set((await prisma.$queryRaw<{ source_id: string }[]>`SELECT source_id FROM growth.trend_pitches WHERE workspace_id=${ws} AND instagram_account_id=${account.id}`).map((r: { source_id: string }) => r.source_id));
  const byId = new Map<string, Candidate>();
  for (const t of [...niche, ...general]) if (!seen.has(t.id) && !byId.has(t.id)) byId.set(t.id, t);
  const candidates = [...byId.values()].sort((a, b) => b.perHour - a.perHour);
  // Searches have no views an hour, so they get their own places on the list.
  const chosen = [...candidates.filter((c) => c.about === undefined).slice(0, 18), ...candidates.filter((c) => c.about !== undefined).slice(0, 15)];
  const picks = await judge(account.username, voice, chosen);
  for (const p of picks) {
    const t = byId.get(p.id)!;
    await prisma.$executeRaw`INSERT INTO growth.trend_pitches(workspace_id,instagram_account_id,source_id,title,url,channel,views,per_hour,fit,why,idea,caption,added_by)
      VALUES(${ws},${account.id},${t.id},${t.title.slice(0, 300)},${t.url},${t.channel.slice(0, 200)},${t.views},${t.perHour || null},${p.fit},${p.why},${p.idea},${p.caption},'scan')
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
    RETURNING ${COLUMNS}`;
  return { fit: true, pitch };
}

/** Live pitches for a client (or all clients), newest and best first. */
export async function listPitches(ws: string, accountId?: string | null): Promise<Pitch[]> {
  const since = new Date(Date.now() - TREND_DAYS * 86400000);
  return accountId
    ? prisma.$queryRaw<Pitch[]>`SELECT ${COLUMNS} FROM growth.trend_pitches WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND status <> 'dismissed' AND (${LIVE(since)} OR (status IN ('accepted','drafted') AND created_at >= now() - interval '30 days'))
        ORDER BY (status='new') DESC, fit DESC, created_at DESC LIMIT 30`
    : prisma.$queryRaw<Pitch[]>`SELECT ${COLUMNS} FROM growth.trend_pitches WHERE workspace_id=${ws} AND status <> 'dismissed' AND ${LIVE(since)} ORDER BY (status='new') DESC, fit DESC, created_at DESC LIMIT 60`;
}

/** Makes an urgent draft from a trend, dated tomorrow at 10:00 Lagos unless given a time. */
export async function draftFromPitch(ws: string, pitchId: string, approved: boolean): Promise<string> {
  const [p] = await prisma.$queryRaw<Pitch[]>`SELECT ${COLUMNS} FROM growth.trend_pitches WHERE id=${pitchId}::uuid AND workspace_id=${ws}`;
  if (!p) throw new Error("That trend is no longer available.");
  if (p.post_id) return p.post_id;
  const onDay = p.source_id.match(/^date:(\d{4}-\d{2}-\d{2}):/)?.[1];
  const at = onDay ? new Date(`${onDay}T09:00:00Z`) : new Date(Date.now() + 24 * 3600_000);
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
      tags: [onDay ? "Special day" : "Trend"],
      teamNote: `${onDay ? "For a special day." : "Trend, make it fast (trends fade in days)."} ${p.title}${p.url ? ` ${p.url}` : ""}. How: ${p.idea}`.slice(0, 1000),
      planId: `trend:${p.id}`,
    } as never,
  });
  if (approved) await prisma.postApproval.create({ data: { workspaceId: ws, scheduledPostId: post.id, status: "APPROVED", note: "The client said yes to this trend", decidedAt: new Date() } }).catch(() => null);
  await prisma.$executeRaw`UPDATE growth.trend_pitches SET post_id=${post.id}, status=CASE WHEN status='accepted' THEN 'accepted' ELSE 'drafted' END WHERE id=${pitchId}::uuid AND workspace_id=${ws}`;
  return post.id;
}

/** Daily: every client with a brand voice. Each client is marked on its own, so a restart carries on where it stopped. */
export async function refreshTrendPitches() {
  const clients = await prisma.$queryRaw<{ workspace_id: string; instagram_account_id: string }[]>`SELECT workspace_id, instagram_account_id FROM growth.voices`;
  for (const c of clients) await onceADay(`trends:${c.instagram_account_id}`, async () => {
    const r = await scanClient(c.workspace_id, c.instagram_account_id);
    if (r.reason) throw new Error(r.reason);
  });
}

/** Three ideas for one client for a day everybody knows is coming. Asked once; they wait in the list like any trend. */
export async function ideasForMoment(ws: string, accountId: string, momentId: string): Promise<{ found: number }> {
  const moment: Moment | null = momentById(momentId);
  if (!moment) throw new Error("That day has passed.");
  const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId: ws }, select: { id: true, username: true, name: true } });
  if (!account) throw new Error("Client not found");
  const voice = await voiceOf(ws, account.id);
  const settings = await getSettings(ws, account.id);
  if (!voice && !settings.niche) throw new Error("Set up this client's brand voice in Content studio first, so the ideas sound like them.");
  const raw = await generate(`You are a creative strategist at a Lagos agency. ${moment.name} is on ${moment.date} in Nigeria.
Client: @${account.username}${account.name ? ` (${account.name})` : ""}${settings.niche ? `, ${settings.niche}` : ""}
Brand voice: ${JSON.stringify(voice ?? {}).slice(0, 4000)}
Give 3 post ideas for that day. Every idea must pass two tests. First, somebody who sees only the post can tell it is for this day: the day's own people, feelings, habits or jokes are the heart of it, not a word added to an ordinary post. Second, it could only come from this client: it uses something real about what they do or who they serve. A greeting card with a logo fails, and so does a normal service post. Make them different from each other: one quick to design, one short video a phone can film, one that invites comments or saves. If the day is religious or solemn, be respectful and do not sell. Never invent prices, offers, results, quotes or facts; put [brackets] where the client must fill something in.
For each give: title (under 60 characters), why it suits this client (one plain sentence), idea (what to film or design, 1 or 2 sentences), caption (in the brand's voice).
Reply with JSON only: {"ideas":[{"title":string,"why":string,"idea":string,"caption":string}]}`, { json: true, temperature: 0.9, fast: true, timeoutMs: 25000, deadlineMs: 50000 });
  let ideas: { title?: string; why?: string; idea?: string; caption?: string }[] = [];
  try { ideas = (JSON.parse(raw) as { ideas?: typeof ideas }).ideas ?? []; } catch { /* handled below */ }
  const good = ideas.filter((x) => x?.title && x.idea).slice(0, 3);
  if (!good.length) throw new Error("The ideas came back unusable. Try again.");
  const stamp = Date.now().toString(36), plain = (s = "", n: number) => String(s).replace(/[\u2013\u2014]/g, ",").slice(0, n);
  for (const [i, x] of good.entries()) {
    await prisma.$executeRaw`INSERT INTO growth.trend_pitches(workspace_id,instagram_account_id,source_id,title,channel,why,idea,caption,added_by)
      VALUES(${ws},${account.id},${`date:${moment.id}:${stamp}${i}`},${plain(`${moment.name}: ${x.title}`, 300)},${moment.name},${plain(x.why, 600)},${plain(x.idea, 1200)},${plain(x.caption, 2200)},'scan')`;
  }
  return { found: good.length };
}
