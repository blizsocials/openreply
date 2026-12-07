import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials competitor watch: any public Instagram business or creator
 * account, looked up free through Instagram's Business Discovery with one of
 * our clients' accounts. Checked daily; the history builds from day one.
 */

type BdMedia = { id: string; caption?: string; like_count?: number; comments_count?: number; timestamp: string; media_type: string; media_product_type?: string; permalink: string; media_url?: string; thumbnail_url?: string };
type Bd = { username: string; name?: string; profile_picture_url?: string; followers_count?: number; media_count?: number; biography?: string; website?: string; media?: { data: BdMedia[] } };

async function lookupVia(workspaceId: string, username: string): Promise<Bd> {
  const accounts = await prisma.instagramAccount.findMany({ where: { workspaceId, provider: "META" }, select: { instagramId: true, accessToken: true } });
  const user = await prisma.socialConnection.findFirst({ where: { workspaceId, platform: "meta_ads" }, orderBy: { updatedAt: "desc" } });
  const fields = `business_discovery.username(${username}){username,name,profile_picture_url,followers_count,media_count,biography,website,media.limit(30){id,caption,like_count,comments_count,timestamp,media_type,media_product_type,permalink,media_url,thumbnail_url}}`;
  let lastErr = "No connected Instagram account can look this up";
  for (const a of accounts) {
    for (const token of [user ? decryptToken(user.accessToken) : null, decryptToken(a.accessToken)].filter(Boolean) as string[]) {
      const url = `https://graph.facebook.com/${getMetaGraphApiVersion()}/${a.instagramId}?fields=${encodeURIComponent(fields)}&access_token=${token}`;
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (d.business_discovery) return d.business_discovery as Bd;
      lastErr = d.error?.error_user_msg || d.error?.message || lastErr;
      if (/does not exist|cannot be found|not a business/i.test(lastErr)) throw new Error(`@${username} was not found, or it is a personal account. Only business and creator accounts can be watched.`);
    }
  }
  throw new Error(lastErr);
}

const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);

export async function refreshCompetitor(id: string) {
  const c = await prisma.competitor.findUnique({ where: { id } });
  if (!c) return null;
  try {
    const bd = await lookupVia(c.workspaceId, c.username);
    const media = bd.media?.data ?? [];
    const weekAgo = Date.now() - 7 * 86400000;
    const recent = media.slice(0, 12);
    const avg = (k: "like_count" | "comments_count") => (recent.length ? recent.reduce((s, m) => s + (m[k] ?? 0), 0) / recent.length : 0);
    const top = [...media].sort((a, b) => (b.like_count ?? 0) + (b.comments_count ?? 0) * 3 - ((a.like_count ?? 0) + (a.comments_count ?? 0) * 3)).slice(0, 6);
    await prisma.competitor.update({ where: { id }, data: { name: bd.name ?? "", avatarUrl: bd.profile_picture_url ?? null, followers: bd.followers_count ?? null, mediaCount: bd.media_count ?? null, lastPostAt: media[0] ? new Date(media[0].timestamp) : null, lastCheckedAt: new Date(), error: null } });
    await prisma.competitorSnapshot.upsert({
      where: { competitorId_date: { competitorId: id, date: today() } },
      update: { followers: bd.followers_count ?? 0, mediaCount: bd.media_count ?? 0, postsLast7: media.filter((m) => new Date(m.timestamp).getTime() >= weekAgo).length, avgLikes: avg("like_count"), avgComments: avg("comments_count"), topPosts: { recent: media, top } as object },
      create: { competitorId: id, date: today(), followers: bd.followers_count ?? 0, mediaCount: bd.media_count ?? 0, postsLast7: media.filter((m) => new Date(m.timestamp).getTime() >= weekAgo).length, avgLikes: avg("like_count"), avgComments: avg("comments_count"), topPosts: { recent: media, top } as object },
    });
    return true;
  } catch (e) {
    await prisma.competitor.update({ where: { id }, data: { error: e instanceof Error ? e.message.slice(0, 300) : "Lookup failed", lastCheckedAt: new Date() } });
    return false;
  }
}

/** Daily: refresh every competitor, then flag big moves (new posting burst, viral post, follower jump). */
export async function refreshAllCompetitors() {
  const list = await prisma.competitor.findMany({ where: { OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(Date.now() - 20 * 3600000) } }] }, take: 60 });
  for (const c of list) {
    const prev = await prisma.competitorSnapshot.findFirst({ where: { competitorId: c.id, date: { lt: today() } }, orderBy: { date: "desc" } });
    const ok = await refreshCompetitor(c.id);
    if (!ok || !prev) continue;
    const now = await prisma.competitorSnapshot.findUnique({ where: { competitorId_date: { competitorId: c.id, date: today() } } });
    if (!now) continue;
    const alerts: string[] = [];
    const growth = now.followers - prev.followers;
    if (prev.followers && growth / prev.followers >= 0.02 && growth >= 200) alerts.push(`gained ${growth.toLocaleString()} followers since the last check`);
    const recent = ((now.topPosts as { recent?: BdMedia[] } | null)?.recent ?? []).filter((m) => Date.now() - new Date(m.timestamp).getTime() < 36 * 3600000);
    const viral = recent.find((m) => (m.like_count ?? 0) >= Math.max(50, now.avgLikes * 3));
    if (viral) alerts.push(`has a post doing ${Math.round((viral.like_count ?? 0) / Math.max(1, now.avgLikes))}x their usual likes: ${viral.permalink}`);
    if (recent.length >= 3) alerts.push(`posted ${recent.length} times in the last day and a half`);
    for (const a of alerts) {
      await prisma.operationalEvent.create({ data: { workspaceId: c.workspaceId, source: "SYSTEM", level: "INFO", message: `Competitor @${c.username} ${a}`, payload: { kind: "competitor_alert", competitorId: c.id } } });
    }
  }
}
