import { prisma } from "@/lib/db/client";
import { youtubeAccessToken } from "@/lib/connect/youtube";
import { runEvent, type FlowEvent } from "@/lib/flows/run";
import { attachNext, liveFlows, type LiveFlow } from "@/lib/flows/store";

/** Closed until Google allows comment replies (the youtube.force-ssl permission). */
export const youtubeOpen = () => process.env.YOUTUBE_REPLIES_ENABLED === "true";
const API = "https://www.googleapis.com/youtube/v3";

async function yt<T>(token: string, path: string, params: Record<string, string>, body?: unknown): Promise<T> {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { method: body === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`YouTube: ${d.error?.message ?? res.status}`);
  return d;
}

export async function recentVideos(connectionId: string) {
  const token = await youtubeAccessToken(connectionId);
  const ch = await yt<{ items?: { contentDetails: { relatedPlaylists: { uploads: string } } }[] }>(token, "channels", { part: "contentDetails", mine: "true" });
  const list = ch.items?.[0]?.contentDetails.relatedPlaylists.uploads;
  if (!list) return [];
  const v = await yt<{ items?: { snippet: { title: string; publishedAt: string; resourceId: { videoId: string }; thumbnails?: { medium?: { url: string }; default?: { url: string } } } }[] }>(token, "playlistItems", { part: "snippet", playlistId: list, maxResults: "25" });
  return (v.items ?? []).map((i) => ({ id: i.snippet.resourceId.videoId, label: i.snippet.title, createdAt: i.snippet.publishedAt, permalink: `https://youtu.be/${i.snippet.resourceId.videoId}`, thumb: i.snippet.thumbnails?.medium?.url ?? i.snippet.thumbnails?.default?.url ?? null }));
}

type Thread = { id: string; snippet: { videoId: string; topLevelComment: { id: string; snippet: { textOriginal: string; authorDisplayName: string; authorChannelId?: { value: string }; publishedAt: string } } } };

/** Reads new comments (1 unit) and replies (50 units each), inside the channel's daily limit. */
export async function youtubeTick() {
  if (!youtubeOpen()) return;
  const byChannel = new Map<string, LiveFlow[]>();
  for (const f of await liveFlows("youtube")) byChannel.set(f.connectionId, [...(byChannel.get(f.connectionId) ?? []), f]);
  for (const [conn, flows] of byChannel) {
    try {
      const token = await youtubeAccessToken(conn);
      if (flows.some((f) => f.config.trigger.scope === "next" && !f.config.trigger.postId)) {
        const videos = await recentVideos(conn);
        for (const f of flows) await attachNext(f, videos);
      }
      const [today] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM growth.auto_runs WHERE flow_id = ANY(${flows.map((f) => f.id)}) AND kind='public' AND created_at > date_trunc('day', now())`;
      let left = Math.min(...flows.map((f) => f.config.perDay)) - (today?.n ?? 0);
      const c = await yt<{ items?: Thread[] }>(token, "commentThreads", { part: "snippet", allThreadsRelatedToChannelId: flows[0].targetId, order: "time", maxResults: "50" });
      for (const t of (c.items ?? []).reverse()) {
        if (left <= 0) break;
        const s = t.snippet.topLevelComment.snippet;
        if (s.authorChannelId?.value === flows[0].targetId) continue;
        const at = new Date(s.publishedAt);
        // "Wait a few minutes": leave it for a later round until it is old enough.
        const wait = Math.max(...flows.map((f) => f.config.waitMinutes));
        if (Date.now() - at.getTime() < wait * 60_000) continue;
        const e: FlowEvent = { id: t.id, kind: "comment", text: s.textOriginal, person: s.authorChannelId?.value ?? s.authorDisplayName, name: s.authorDisplayName, postId: t.snippet.videoId, at };
        const acted = await runEvent("youtube", flows[0].targetId, e, {
          privateAllowed: false,
          sendPublic: async (text) => { await yt(token, "comments", { part: "snippet" }, { snippet: { parentId: t.id, textOriginal: text } }); },
          hide: async () => { await fetch(`${API}/comments/setModerationStatus?id=${encodeURIComponent(t.id)}&moderationStatus=heldForReview`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).then((r) => { if (!r.ok) throw new Error(`YouTube: ${r.status}`); }); },
        }, flows);
        if (acted) left--;
      }
      await prisma.$executeRaw`UPDATE growth.auto_flows SET last_error='', checked_at=now() WHERE id = ANY(${flows.map((f) => f.id)})`;
    } catch (x) {
      await prisma.$executeRaw`UPDATE growth.auto_flows SET last_error=${(x instanceof Error ? x.message : "YouTube check failed").slice(0, 300)}, checked_at=now() WHERE id = ANY(${flows.map((f) => f.id)})`;
    }
  }
}
