import { prisma } from "@/lib/db/client";
import { generate, generateFromYoutube } from "@/lib/growth/ai";
import { youtubeAccessToken } from "@/lib/connect/youtube";

/**
 * Blizsocials Production Suite, virality: learn from creators who go viral
 * consistently, not once. A creator only counts when their TYPICAL video
 * (the median of their last 20 uploads) is huge, measured from real numbers.
 * From several of their videos we study what repeats (the format, the hook
 * pattern, the pacing, the ending) and turn it into a playbook the writer uses.
 * The trend radar shows what is climbing fastest in each client's niche this week.
 * Free: YouTube Data API quota and the Gemini free tier.
 */

export const MILLION = 1_000_000;
const MIN_MEDIAN = 100_000; // below this a channel is not "consistently viral"

type Auth = { key?: string; bearer?: string };
export async function youtubeAuth(ws: string): Promise<Auth> {
  if (process.env.YOUTUBE_API_KEY) return { key: process.env.YOUTUBE_API_KEY };
  const yt = await prisma.socialConnection.findFirst({ where: { workspaceId: ws, platform: "youtube" }, orderBy: { updatedAt: "desc" } });
  if (yt) {
    const bearer = await youtubeAccessToken(yt.id).catch(() => undefined);
    if (bearer) return { bearer };
  }
  throw new Error("Connect any YouTube channel on the Clients page (or add a free YOUTUBE_API_KEY) so the Production Suite can read YouTube.");
}

export async function yt<T>(auth: Auth, path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (auth.key) url.searchParams.set("key", auth.key);
  const r = await fetch(url, { headers: auth.bearer ? { Authorization: `Bearer ${auth.bearer}` } : {} });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`YouTube: ${d.error?.message ?? r.status}`);
  return d as T;
}

const seconds = (d = "") => {
  const m = d.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type SampleVideo = { id: string; title: string; views: number; publishedAt: string; seconds: number };
export type Creator = { platform: string; channel_id: string; name: string; handle: string; subscribers: number; median_views: number; hit_rate: number; videos_checked: number; cadence_days: number; sample: SampleVideo[]; playbook: Playbook | { status: string; error?: string } | null; niche: string; updated_at: Date };
export type Playbook = { format: string; repeatable: string[]; hookPattern: string; pacing: string; retention: string[]; ending: string; series: string; whyConsistent: string; adapt: string[]; avoid: string; studied: string[] };

type Channel = { id: string; snippet: { title: string; customUrl?: string }; statistics?: { subscriberCount?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } } };
type Video = { id: string; snippet: { title: string; publishedAt: string; channelId: string; channelTitle: string }; statistics?: { viewCount?: string }; contentDetails?: { duration?: string } };

/** Measures a channel from its last 20 uploads and saves it if its typical video is big. */
async function measure(ws: string, auth: Auth, ch: Channel, niche: string): Promise<boolean> {
  const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) return false;
  const list = await yt<{ items?: Array<{ contentDetails?: { videoId?: string } }> }>(auth, "playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "20" });
  const ids = (list.items ?? []).map((x) => x.contentDetails?.videoId).filter(Boolean) as string[];
  if (ids.length < 8) return false; // not enough history to call anything consistent
  const vids = await yt<{ items?: Video[] }>(auth, "videos", { part: "snippet,statistics,contentDetails", id: ids.join(",") });
  const sample: SampleVideo[] = (vids.items ?? []).map((v) => ({ id: v.id, title: v.snippet.title, views: Number(v.statistics?.viewCount ?? 0), publishedAt: v.snippet.publishedAt, seconds: seconds(v.contentDetails?.duration) }));
  const views = sample.map((s) => s.views);
  const med = median(views);
  if (med < MIN_MEDIAN) return false;
  const hitRate = Math.round((views.filter((v) => v >= MILLION).length / views.length) * 1000) / 10;
  const times = sample.map((s) => new Date(s.publishedAt).getTime()).sort((a, b) => b - a);
  const gaps = times.slice(1).map((t, i) => (times[i] - t) / 86400000);
  const handle = ch.snippet.customUrl ?? "";
  await prisma.$executeRaw`INSERT INTO growth.viral_creators(workspace_id,platform,channel_id,name,handle,subscribers,median_views,hit_rate,videos_checked,cadence_days,sample,niche,updated_at)
    VALUES(${ws},'youtube',${ch.id},${ch.snippet.title.slice(0, 200)},${handle.slice(0, 200)},${Number(ch.statistics?.subscriberCount ?? 0)},${Math.round(med)},${hitRate},${sample.length},${Math.round(median(gaps) * 100) / 100},${JSON.stringify(sample)}::jsonb,${niche.slice(0, 200)},now())
    ON CONFLICT (workspace_id,platform,channel_id) DO UPDATE SET name=EXCLUDED.name, handle=EXCLUDED.handle, subscribers=EXCLUDED.subscribers, median_views=EXCLUDED.median_views, hit_rate=EXCLUDED.hit_rate,
      videos_checked=EXCLUDED.videos_checked, cadence_days=EXCLUDED.cadence_days, sample=EXCLUDED.sample, updated_at=now()`;
  return true;
}

async function channels(auth: Auth, ids: string[]): Promise<Channel[]> {
  const out: Channel[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await yt<{ items?: Channel[] }>(auth, "channels", { part: "snippet,statistics,contentDetails", id: ids.slice(i, i + 50).join(",") });
    out.push(...(r.items ?? []));
  }
  return out;
}

/** Finds creators in a niche whose typical video is big: searches the niche's most-viewed Shorts of the past year and measures each channel. */
export async function discoverCreators(ws: string, terms: string[], niche: string, region = "NG") {
  const auth = await youtubeAuth(ws);
  const since = new Date(Date.now() - 365 * 86400000).toISOString();
  const ids = new Set<string>();
  for (const q of terms.slice(0, 3)) {
    const s = await yt<{ items?: Array<{ snippet?: { channelId?: string } }> }>(auth, "search", { part: "snippet", type: "video", videoDuration: "short", order: "viewCount", maxResults: "50", q, publishedAfter: since, regionCode: region, relevanceLanguage: "en" });
    for (const it of s.items ?? []) if (it.snippet?.channelId) ids.add(it.snippet.channelId);
  }
  let kept = 0;
  for (const ch of await channels(auth, [...ids].slice(0, 30))) if (await measure(ws, auth, ch, niche).catch(() => false)) kept++;
  // Study the biggest new ones first (one at a time in the worker).
  await prisma.$executeRaw`UPDATE growth.viral_creators SET playbook='{"status":"queued"}'::jsonb
    WHERE workspace_id=${ws} AND playbook IS NULL AND channel_id IN (SELECT channel_id FROM growth.viral_creators WHERE workspace_id=${ws} AND playbook IS NULL ORDER BY median_views DESC LIMIT 5)`;
  return { checked: Math.min(ids.size, 30), kept };
}

/** Adds one creator by link, @handle or channel id, measured the same strict way. */
export async function addCreator(ws: string, input: string, niche: string) {
  const auth = await youtubeAuth(ws);
  const v = input.trim();
  const id = v.match(/(UC[\w-]{20,})/)?.[1];
  const handle = v.match(/@([\w.-]+)/)?.[1];
  let ch: Channel | undefined;
  if (id) ch = (await channels(auth, [id]))[0];
  else if (handle) ch = (await yt<{ items?: Channel[] }>(auth, "channels", { part: "snippet,statistics,contentDetails", forHandle: `@${handle}` })).items?.[0];
  else {
    const s = await yt<{ items?: Array<{ id?: { channelId?: string } }> }>(auth, "search", { part: "id", type: "channel", maxResults: "1", q: v });
    const found = s.items?.[0]?.id?.channelId;
    if (found) ch = (await channels(auth, [found]))[0];
  }
  if (!ch) throw new Error("That channel was not found. Paste its YouTube link or @handle.");
  const ok = await measure(ws, auth, ch, niche);
  if (!ok) throw new Error(`${ch.snippet.title} was checked, but their typical video is under ${MIN_MEDIAN.toLocaleString()} views, so they are not consistently viral.`);
  await queueStudy(ws, ch.id);
  return ch.snippet.title;
}

export async function queueStudy(ws: string, channelId: string) {
  await prisma.$executeRaw`UPDATE growth.viral_creators SET playbook='{"status":"queued"}'::jsonb WHERE workspace_id=${ws} AND channel_id=${channelId} AND (playbook IS NULL OR playbook->>'status' IS NOT NULL)`;
}

export async function listCreators(ws: string): Promise<Creator[]> {
  return prisma.$queryRaw<Creator[]>`SELECT platform, channel_id, name, handle, subscribers::float8 AS subscribers, median_views::float8 AS median_views, hit_rate::float8 AS hit_rate, videos_checked, cadence_days::float8 AS cadence_days, sample, playbook, niche, updated_at
    FROM growth.viral_creators WHERE workspace_id=${ws} ORDER BY median_views DESC LIMIT 60`;
}

/**
 * Studies a creator: watches their three biggest and two most typical recent
 * videos, then writes down only what REPEATS across them, because a pattern
 * that repeats across hits is a method, and one that appears once is luck.
 */
export async function studyCreator(ws: string, channelId: string) {
  const [c] = await prisma.$queryRaw<Creator[]>`SELECT channel_id, name, sample, niche, median_views::float8 AS median_views FROM growth.viral_creators WHERE workspace_id=${ws} AND channel_id=${channelId}`;
  if (!c) return;
  const sample = [...(c.sample ?? [])];
  const top = [...sample].sort((a, b) => b.views - a.views).slice(0, 3);
  const med = median(sample.map((s) => s.views));
  const typical = sample.filter((s) => !top.includes(s)).sort((a, b) => Math.abs(a.views - med) - Math.abs(b.views - med)).slice(0, 2);
  const studied = [...top, ...typical];
  const notes: string[] = [];
  for (const v of studied) {
    const url = v.seconds && v.seconds <= 180 ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;
    const raw = await generateFromYoutube(url, `Break down how this video holds attention. Reply with JSON only: {"opening": the exact first line and what is on screen in the first 2 seconds,"format": the repeatable format in one sentence,"beats": the structure as short steps with rough timings,"retention": the devices used to stop people leaving (re-hooks, reveals, pace, sound, text),"ending": how it ends and whether it loops or asks for something,"signature": anything that marks it as this creator's (a phrase, set, character, series name)}`).catch(() => "");
    if (raw) notes.push(`Video "${v.title}" (${v.views.toLocaleString()} views): ${raw}`);
  }
  if (notes.length < 2) throw new Error("Could not watch enough of this creator's videos. Try again later.");
  const raw = await generate(`These are breakdowns of ${notes.length} videos by ${c.name}, whose typical video gets ${Math.round(c.median_views).toLocaleString()} views. Three are their biggest recent hits and two are typical ones.
${notes.join("\n\n")}

Write their playbook: ONLY what repeats across most of these videos (a method), not what appears once (luck). Then say how a Lagos agency client in "${c.niche || "the same niche"}" could apply the method in their own content without copying it.
Reply with JSON only: {"format":string,"repeatable":[string],"hookPattern":string,"pacing":string,"retention":[string],"ending":string,"series": whether they run recurring series or formats and how,"whyConsistent": one paragraph on why this keeps working,"adapt":[3 to 5 concrete ways to apply it],"avoid": what would count as copying}`, { json: true, temperature: 0.3, timeoutMs: 55000, bulk: true });
  let playbook: Playbook;
  try { playbook = JSON.parse(raw) as Playbook; } catch { throw new Error("The playbook came back unusable. Try again."); }
  playbook.studied = studied.map((v) => v.id);
  await prisma.$executeRaw`UPDATE growth.viral_creators SET playbook=${JSON.stringify(playbook)}::jsonb, updated_at=now() WHERE workspace_id=${ws} AND channel_id=${channelId}`;
}

/** Worker: study one queued creator at a time (several video reads each). */
let studying = false;
export async function processStudyQueue() {
  if (studying) return;
  studying = true;
  try {
    const [next] = await prisma.$queryRaw<{ workspace_id: string; channel_id: string }[]>`SELECT workspace_id, channel_id FROM growth.viral_creators WHERE playbook->>'status' = 'queued' ORDER BY updated_at LIMIT 1`;
    if (!next) return;
    await prisma.$executeRaw`UPDATE growth.viral_creators SET playbook='{"status":"studying"}'::jsonb WHERE workspace_id=${next.workspace_id} AND channel_id=${next.channel_id}`;
    await studyCreator(next.workspace_id, next.channel_id).catch(async (e) => {
      const error = (e instanceof Error ? e.message : "Study failed").slice(0, 200);
      await prisma.$executeRaw`UPDATE growth.viral_creators SET playbook=${JSON.stringify({ status: "failed", error })}::jsonb WHERE workspace_id=${next.workspace_id} AND channel_id=${next.channel_id}`;
    });
  } finally {
    studying = false;
  }
}

/** The best studied playbooks, for the writer. */
export async function topPlaybooks(ws: string, limit = 3): Promise<Array<{ name: string; median: number; playbook: Playbook }>> {
  const rows = await prisma.$queryRaw<{ name: string; median_views: number; playbook: Playbook }[]>`SELECT name, median_views::float8 AS median_views, playbook FROM growth.viral_creators
    WHERE workspace_id=${ws} AND playbook IS NOT NULL AND playbook->>'status' IS NULL ORDER BY median_views DESC LIMIT ${limit}`;
  return rows.map((r) => ({ name: r.name, median: r.median_views, playbook: r.playbook }));
}

export type Trend = { id: string; url: string; title: string; channel: string; views: number; hours: number; perHour: number };
/** What is climbing fastest in the niche right now: views per hour on Shorts from the past 7 days. */
export async function trendRadar(ws: string, terms: string[], region = "NG"): Promise<Trend[]> {
  const auth = await youtubeAuth(ws);
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const ids = new Set<string>();
  for (const q of terms.slice(0, 3)) {
    const s = await yt<{ items?: Array<{ id: { videoId?: string } }> }>(auth, "search", { part: "id", type: "video", videoDuration: "short", order: "viewCount", maxResults: "25", q, publishedAfter: since, regionCode: region, relevanceLanguage: "en" });
    for (const it of s.items ?? []) if (it.id.videoId) ids.add(it.id.videoId);
  }
  if (!ids.size) return [];
  const vids = await yt<{ items?: Video[] }>(auth, "videos", { part: "snippet,statistics", id: [...ids].slice(0, 50).join(",") });
  return (vids.items ?? []).map((v) => {
    const views = Number(v.statistics?.viewCount ?? 0);
    const hours = Math.max(1, (Date.now() - new Date(v.snippet.publishedAt).getTime()) / 3600000);
    return { id: v.id, url: `https://www.youtube.com/shorts/${v.id}`, title: v.snippet.title, channel: v.snippet.channelTitle, views, hours: Math.round(hours), perHour: Math.round(views / hours) };
  }).sort((a, b) => b.perHour - a.perHour).slice(0, 15);
}
