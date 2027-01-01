import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { decodeFacebookLoginToken } from "@/lib/meta/facebook-login";
import { decryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials competitor watch: any public Instagram business or creator
 * account, looked up free through Instagram's Business Discovery with one of
 * our clients' accounts. Checked daily; the history builds from day one.
 */

export type BdMedia = { id: string; caption?: string; like_count?: number; comments_count?: number; timestamp: string; media_type: string; media_product_type?: string; permalink: string; media_url?: string; thumbnail_url?: string };
export type Bd = { username: string; name?: string; profile_picture_url?: string; followers_count?: number; media_count?: number; biography?: string; website?: string; media?: { data: BdMedia[] } };
type GraphError = { code?: number; error_subcode?: number; message?: string; error_user_msg?: string };

/** The account asked about is missing or personal. Nobody else can find it either. */
export class NotWatchable extends Error {}
/** We could not ask (a client is signed out, Instagram is busy). Says nothing about the competitor. */
export class CouldNotAsk extends Error {}

/**
 * Is the answer about the competitor, or about our own account? Both say
 * "does not exist". Reading one as the other froze every competitor from
 * 28 December 2026: the first client asked through was signed out.
 */
export function aboutThem(e: GraphError, username: string): boolean {
  if (e.error_subcode === 2207013) return true;
  const said = `${e.error_user_msg ?? ""} ${e.message ?? ""}`.toLowerCase();
  if (/object with id/.test(said) || e.code === 190 || e.code === 10 || e.code === 4) return false;
  return said.includes(username.toLowerCase()) && /cannot be found|does not exist|not found|not a business|invalid user/.test(said);
}

/** The account that answered last, so a signed-out client is not asked first every time. */
let lastGood = "";
/** Set when Instagram says we have asked enough. Nothing is looked up until then. */
let closedUntil = 0;

export async function lookup(workspaceId: string, username: string, opts: { prefer?: string | null; posts?: number } = {}): Promise<Bd> {
  if (closedUntil > Date.now()) throw new CouldNotAsk("Instagram asked us to slow down. It is tried again in a few hours.");
  const accounts = await prisma.instagramAccount.findMany({ where: { workspaceId, provider: "META" }, select: { id: true, instagramId: true, accessToken: true } });
  const user = await prisma.socialConnection.findFirst({ where: { workspaceId, platform: "meta_ads" }, orderBy: { updatedAt: "desc" } });
  const fields = `business_discovery.username(${username}){username,name,profile_picture_url,followers_count,media_count,biography,website,media.limit(${opts.posts ?? 30}){id,caption,like_count,comments_count,timestamp,media_type,media_product_type,permalink,media_url,thumbnail_url}}`;
  const order = [...accounts].sort((a, b) => Number(b.id === lastGood) - Number(a.id === lastGood) || Number(b.id === opts.prefer) - Number(a.id === opts.prefer));
  let why = "No client's Instagram could be used to look.";
  for (const a of order) {
    const own = decryptToken(a.accessToken), page = decodeFacebookLoginToken(own);
    // Instagram-only sign-ins cannot look others up; a Facebook sign-in or the agency's own can.
    const keys = [page ? { ig: page.ig, token: page.t } : null, user ? { ig: a.instagramId, token: decryptToken(user.accessToken) } : null].filter((x): x is { ig: string; token: string } => !!x);
    for (const k of keys) {
      const r = await fetch(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${k.ig}?fields=${encodeURIComponent(fields)}`, { cache: "no-store", headers: { Authorization: `Bearer ${k.token}` }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
      const d = (await r?.json().catch(() => null)) as { business_discovery?: Bd; error?: GraphError } | null;
      if (d?.business_discovery) { lastGood = a.id; return d.business_discovery; }
      if (d?.error && aboutThem(d.error, username)) throw new NotWatchable(`@${username} was not found, or it is a personal account. Only business and creator accounts can be watched.`);
      why = d?.error?.error_user_msg || d?.error?.message || why;
      if (d?.error?.code === 4) closedUntil = Date.now() + 20 * 60_000;
      if (d?.error?.code === 4) throw new CouldNotAsk("Instagram asked us to slow down. It is tried again in a few hours.");
    }
  }
  throw new CouldNotAsk(why);
}

export const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const mid = (l: number[]) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
export type Where = "ng" | "world";
/** Where they are, from what they say about themselves. Only used until a person or the search has said. */
export const guessWhere = (said: string): Where => (/nigeria|🇳🇬|\blagos\b|\babuja\b|\bibadan\b|port harcourt|\blekki\b|\bikeja\b|\bnaija\b|\+?234|\b0[789][01]\d{8}\b|\.ng\b|₦/i.test(said) ? "ng" : "world");
/** "later:" means we could not ask, which says nothing about them. It carries where they are until the first answer comes. */
const LATER = /^later(?:\[(ng|world)\])?: /;
export const isLater = (e: string | null | undefined) => LATER.test(e ?? "");
export const laterWhere = (e: string | null | undefined) => LATER.exec(e ?? "")?.[1] as Where | undefined;
export const plainError = (e: string | null | undefined) => (e ?? "").replace(LATER, "");
const KEEP_DAYS = 120, KEEP_POSTS = 120;

/** Yesterday's posts and today's as one list, newest first, so a post stays known after it leaves their latest 30. */
export function mergePosts(before: BdMedia[], now: BdMedia[], at = Date.now()): BdMedia[] {
  const by = new Map<string, BdMedia>();
  for (const p of [...before, ...now]) by.set(p.id, { ...p, caption: (p.caption ?? "").slice(0, 700) });
  return [...by.values()].filter((p) => at - Date.parse(p.timestamp) < KEEP_DAYS * 86_400_000).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, KEEP_POSTS);
}

export async function refreshCompetitor(id: string, where?: Where) {
  const c = await prisma.competitor.findUnique({ where: { id } });
  if (!c) return null;
  try {
    const bd = await lookup(c.workspaceId, c.username, { prefer: c.instagramAccountId });
    const media = bd.media?.data ?? [], weekAgo = Date.now() - 7 * 86400000, recent = media.slice(0, 12);
    const avg = (k: "like_count" | "comments_count") => (recent.length ? recent.reduce((s, m) => s + (m[k] ?? 0), 0) / recent.length : 0);
    const olds = await prisma.competitorSnapshot.findMany({ where: { competitorId: id, date: { lt: today() } }, orderBy: { date: "desc" }, take: 8, select: { id: true, date: true, topPosts: true } });
    const before = [...olds].reverse().flatMap((s) => (s.topPosts as { recent?: BdMedia[] } | null)?.recent ?? []);
    const all = mergePosts(before, media);
    const said = where ?? (LATER.exec(c.error ?? "")?.[1] as Where | undefined) ?? ((await prisma.competitorSnapshot.findFirst({ where: { competitorId: id }, orderBy: { date: "desc" }, select: { topPosts: true } }))?.topPosts as { where?: Where } | null)?.where;
    const top = [...media].sort((a, b) => (b.like_count ?? 0) + (b.comments_count ?? 0) * 3 - ((a.like_count ?? 0) + (a.comments_count ?? 0) * 3)).slice(0, 6);
    const day = { followers: bd.followers_count ?? 0, mediaCount: bd.media_count ?? 0, postsLast7: media.filter((m) => new Date(m.timestamp).getTime() >= weekAgo).length, avgLikes: avg("like_count"), avgComments: avg("comments_count"), topPosts: { recent: all, top, bio: bd.biography ?? "", site: bd.website ?? "", ...(said ? { where: said } : {}) } as object };
    await prisma.competitor.update({ where: { id }, data: { name: bd.name ?? "", avatarUrl: bd.profile_picture_url ?? null, followers: bd.followers_count ?? null, mediaCount: bd.media_count ?? null, lastPostAt: media[0] ? new Date(media[0].timestamp) : null, lastCheckedAt: new Date(), error: null } });
    await prisma.competitorSnapshot.upsert({ where: { competitorId_date: { competitorId: id, date: today() } }, update: day, create: { competitorId: id, date: today(), ...day } });
    return true;
  } catch (e) {
    const gone = e instanceof NotWatchable;
    // Only a real answer waits a day. When we could not ask, it is tried again in about 3 hours.
    await prisma.competitor.update({ where: { id }, data: { error: gone ? e.message.slice(0, 300) : `later${where ?? LATER.exec(c.error ?? "")?.[1] ? `[${where ?? LATER.exec(c.error ?? "")?.[1]}]` : ""}: ${e instanceof Error ? e.message.slice(0, 260) : "no answer"}`, lastCheckedAt: gone ? new Date() : new Date(Date.now() - 17 * 3600_000) } });
    return false;
  }
}

/** Daily: refresh every competitor, then flag big moves (new posting burst, viral post, follower jump). */
export async function refreshAllCompetitors() {
  const list = await prisma.competitor.findMany({ where: { OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(Date.now() - 20 * 3600000) } }] }, orderBy: { lastCheckedAt: { sort: "asc", nulls: "first" } }, take: 15 });
  // A few each hour. Asking about everybody at once makes Instagram close the door for an hour, for our publishing too.
  for (const c of list) {
    if (closedUntil > Date.now()) break;
    const prev = await prisma.competitorSnapshot.findFirst({ where: { competitorId: c.id, date: { lt: today() } }, orderBy: { date: "desc" }, select: { followers: true, date: true } });
    const ok = await refreshCompetitor(c.id);
    if (!ok || !prev) continue;
    const now = await prisma.competitorSnapshot.findUnique({ where: { competitorId_date: { competitorId: c.id, date: today() } } });
    if (!now) continue;
    const alerts: string[] = [];
    const growth = now.followers - prev.followers;
    if (prev.followers && growth / prev.followers >= 0.02 && growth >= 200) alerts.push(`gained ${growth.toLocaleString()} followers since ${new Date(prev.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`);
    const posts = (now.topPosts as { recent?: BdMedia[] } | null)?.recent ?? [], usual = mid(posts.slice(0, 30).map((p) => p.like_count ?? 0));
    const recent = posts.filter((m) => Date.now() - new Date(m.timestamp).getTime() < 72 * 3600000);
    const viral = recent.find((m) => (m.like_count ?? 0) >= Math.max(50, usual * 3));
    if (viral) alerts.push(`has a post doing ${Math.round((viral.like_count ?? 0) / Math.max(1, usual))}x their usual likes: ${viral.permalink}`);
    const sent = viral ? await prisma.operationalEvent.findFirst({ where: { workspaceId: c.workspaceId, source: "SYSTEM", message: { contains: viral.permalink } }, select: { id: true } }) : null;
    for (const a of alerts.filter((x) => !(sent && x.includes("usual likes")))) {
      await prisma.operationalEvent.create({ data: { workspaceId: c.workspaceId, source: "SYSTEM", level: "INFO", message: `Competitor @${c.username} ${a}`, payload: { kind: "competitor_alert", competitorId: c.id } } });
    }
  }
}
