import { searchesFor } from "@/lib/studio/searches";
import { onceADay } from "@/lib/growth/once";
import { prisma } from "@/lib/db/client";
import { generate, generateFromYoutube } from "@/lib/growth/ai";
import { youtubeAccessToken } from "@/lib/connect/youtube";
import { topPlaybooks } from "@/lib/growth/virality";

/**
 * Blizsocials Production Suite: hooks and full video scripts built on evidence,
 * not taste. Three sources of proof feed every draft:
 *  1. Outliers: videos and posts that beat their own creator's normal numbers
 *     by 3x or more, found in each client's niche (YouTube Data API, Instagram
 *     Business Discovery through Competitor watch, links the team adds).
 *  2. The team's own frameworks (Diana's hook research and anything added).
 *  3. Our own results (step 2: per-post numbers feed back in).
 * Every draft is then checked against rules taken from the platforms' own
 * guidance and from published research on attention, curiosity and sharing.
 * All free: YouTube Data API quota, Instagram Business Discovery, Gemini free tier.
 */

// ---------------------------------------------------------------------------
// The science: every rule the writer follows and the checker scores, with its source.
// ---------------------------------------------------------------------------

export type Principle = { id: string; name: string; rule: string; why: string; source: string; url: string };

export const PRINCIPLES: Principle[] = [
  { id: "first3", name: "Say it in the first 3 seconds", rule: "The topic and the promise are clear within the first 3 seconds; the first spoken line is 12 words or fewer.", why: "TikTok's research found more than 63% of its highest click-through videos showed the key message within the first three seconds.", source: "TikTok creative best practices", url: "https://ads.tiktok.com/help/article/creative-best-practices" },
  { id: "text", name: "Readable on-screen text", rule: "On-screen text in the opening is 10 words or fewer.", why: "TikTok recommends 5 to 10 words per second of on-screen text, and many viewers watch with the sound off.", source: "TikTok creative best practices", url: "https://ads.tiktok.com/help/article/creative-best-practices" },
  { id: "gap", name: "Open a curiosity gap, close it late", rule: "The opening poses one specific question the viewer wants answered; the answer lands in the last third.", why: "Curiosity is the feeling of a gap between what we know and what we want to know, and it pulls attention until the gap closes (Loewenstein's information-gap theory, 1994).", source: "Loewenstein, The Psychology of Curiosity (1994)", url: "https://www.pbs.org/wgbh/nova/article/how-to-stimulate-curiosity/" },
  { id: "butTherefore", name: "But and therefore, never and then", rule: "Every beat follows the last with a 'but' (a turn) or a 'therefore' (a consequence), never a flat 'and then'.", why: "The South Park creators' rule: beats joined by 'and then' are boring; 'but' and 'therefore' give cause, tension and a story.", source: "Trey Parker and Matt Stone, NYU", url: "https://www.cheatsheet.com/entertainment/south-park-trey-parker-and-matt-stone-1-rule.html/" },
  { id: "rehook", name: "Re-hook before attention dips", rule: "A new reason to stay (a reveal, a number, a twist, a new visual) at least every 8 seconds, with the stakes rising.", why: "MrBeast's production guide plans re-engagement points and stair-steps the stakes so viewers never hit a flat stretch.", source: "How to Succeed in MrBeast Production (2024)", url: "https://www.tubefilter.com/2024/09/17/mrbeast-internal-production-guide-leaked-key-points/" },
  { id: "show", name: "Show, then tell", rule: "After the hook, stop promising and start showing: the visual carries the proof.", why: "MrBeast's guide: after the opening, move from hype to execution and show people instead of telling them.", source: "How to Succeed in MrBeast Production (2024)", url: "https://larryjordan.com/articles/social-media-production-tips-from-mrbeast/" },
  { id: "arousal", name: "A high-energy emotion", rule: "The script aims at awe, excitement, amusement or urgent concern, not a flat or sad mood.", why: "Analysis of thousands of articles found content that evokes high-arousal emotions (awe, anger, anxiety) is shared more, and low-arousal sadness less.", source: "Berger and Milkman, What Makes Online Content Viral (2012)", url: "https://faculty.wharton.upenn.edu/wp-content/uploads/2011/11/Virality.pdf" },
  { id: "peakEnd", name: "A peak and a strong ending", rule: "One clearly marked peak moment, and the final line is the strongest or most satisfying.", why: "People remember an experience mostly by its most intense moment and its end, not its length (Kahneman's peak-end rule).", source: "Fredrickson and Kahneman (1993)", url: "https://bear.warrington.ufl.edu/brenner/mar7588/Papers/fredr-kahneman-jpsp1993.pdf" },
  { id: "send", name: "A reason to send it", rule: "There is a specific person the viewer would send this to, and why.", why: "Instagram's head says sends per reach correlate with reach more than anything else, especially for reaching new people.", source: "Adam Mosseri via Social Media Today", url: "https://www.socialmediatoday.com/news/instagram-chief-post-share-rates-key-driver-reach/" },
  { id: "loop", name: "End where it can loop", rule: "The last line flows back into the first, or ends on a beat that invites a rewatch.", why: "Watch time, completion and replays are the strongest signals on TikTok; on YouTube Shorts, average viewed above 100% means people are rewatching.", source: "Hootsuite TikTok algorithm guide; CoSchedule", url: "https://blog.hootsuite.com/tiktok-algorithm/" },
  { id: "original", name: "Original, not copied", rule: "Model the proven pattern, never copy its words; the hook must not reuse most of the source's wording.", why: "Instagram stops recommending accounts that mostly post content they did not create or meaningfully change.", source: "Instagram: Rewarding original creators", url: "https://creators.instagram.com/blog/rewarding-original-creators-on-instagram" },
  { id: "truth", name: "No invented claims", rule: "Every number, price, result or quote comes from the client's brief or voice notes.", why: "Made-up claims damage the client's trust and can breach advertising rules; Blizsocials never invents facts.", source: "Blizsocials house rule", url: "" },
];

export const HOOK_TYPES: { id: string; name: string; meaning: string }[] = [
  { id: "curiosity", name: "Curiosity gap", meaning: "Shows part of something and withholds the rest" },
  { id: "contrarian", name: "Contrarian", meaning: "Says the common belief is wrong" },
  { id: "result", name: "Specific result", meaning: "Leads with a concrete outcome or number" },
  { id: "callout", name: "Callout", meaning: "Names exactly who this is for" },
  { id: "mistake", name: "Mistake or warning", meaning: "Points at an error the viewer may be making" },
  { id: "story", name: "In the middle of a story", meaning: "Opens mid-action, with stakes" },
  { id: "howto", name: "How-to promise", meaning: "Promises a clear method" },
  { id: "list", name: "List or countdown", meaning: "Numbers the value ahead" },
  { id: "question", name: "Question", meaning: "Asks something the viewer needs answered" },
  { id: "contrast", name: "Before and after", meaning: "Shows a change or comparison" },
  { id: "demo", name: "Visual first", meaning: "An image or action that stops the scroll on its own" },
  { id: "proof", name: "Social proof", meaning: "Leads with what others did, said or achieved" },
];
const TYPE_IDS = HOOK_TYPES.map((t) => t.id);

/**
 * What the video is for. Each use case carries a structure the writer follows,
 * the hook types that suit it and the formula it comes from.
 */
export type UseCase = { id: string; name: string; goal: string; structure: string; hooks: string[]; origin: string };
export const USE_CASES: UseCase[] = [
  { id: "educate", name: "Quick tip or how-to", goal: "Saves and follows", structure: "Hook with the outcome, then the steps shown on screen one by one, a re-hook before the last step, end with the result and a loop.", hooks: ["howto", "result", "list"], origin: "How-to promise, the most saved format" },
  { id: "myth", name: "Myth buster", goal: "Shares and comments", structure: "State the common belief, BUT show why it is wrong with proof, THEREFORE give the better way, end on the reversal line.", hooks: ["contrarian", "mistake"], origin: "Contrarian structure" },
  { id: "pas", name: "Problem and solution", goal: "Leads and enquiries", structure: "Problem the viewer feels, agitate what it costs them, then the solution shown working, end with one clear next step.", hooks: ["callout", "mistake", "question"], origin: "Problem, Agitate, Solve (classic direct-response copywriting formula)" },
  { id: "bab", name: "Before and after", goal: "Proof and sales", structure: "Show the after first for a split second, go back to the before, reveal the bridge (what changed), land on the full after.", hooks: ["contrast", "result", "demo"], origin: "Before, After, Bridge (classic copywriting formula)" },
  { id: "testimonial", name: "Customer story", goal: "Trust and sales", structure: "Open on the customer's moment of the result, rewind to their problem, the turning point with our product, their words, the outcome.", hooks: ["proof", "story"], origin: "Social proof" },
  { id: "launch", name: "Product or service launch", goal: "Awareness and first sales", structure: "Tease the reveal, the problem it ends, the reveal, three proof points shown, how to get it and by when.", hooks: ["curiosity", "demo", "result"], origin: "Launch sequence: tease, reveal, proof, offer" },
  { id: "offer", name: "Offer or promo", goal: "Sales this week", structure: "The offer value in the first line, who it is for, what they get shown, the deadline as the re-hook, how to claim.", hooks: ["callout", "result"], origin: "Offer-led direct response" },
  { id: "event", name: "Event promo or countdown", goal: "Registrations and attendance", structure: "The moment people will not want to miss, why this year is different, what happens shown fast, the date and how to book.", hooks: ["curiosity", "story", "callout"], origin: "Fear of missing out, high-arousal anticipation" },
  { id: "bts", name: "Behind the scenes", goal: "Trust and connection", structure: "Open mid-action, what nobody sees, the hard part, BUT how it gets done, the finished result as the peak.", hooks: ["story", "demo", "curiosity"], origin: "Show the process, the effort heuristic" },
  { id: "founder", name: "Founder or personal story", goal: "Loyalty and authority", structure: "Open at the lowest or highest moment, the stakes, the turn (BUT), the lesson, a line people repeat.", hooks: ["story", "contrarian"], origin: "Narrative arc with stakes" },
  { id: "faq", name: "Answer a real question", goal: "Trust and leads", structure: "Show the real question (comment or DM), answer in one line, prove it, one extra tip as a bonus, invite the next question.", hooks: ["question", "callout"], origin: "Reply-to-comment format" },
  { id: "list", name: "List or countdown", goal: "Saves and watch time", structure: "Promise the number, deliver each item fast, save the best for last and say so early (open loop).", hooks: ["list", "curiosity"], origin: "Numbered list with the best last" },
  { id: "comparison", name: "This or that", goal: "Comments", structure: "Two options side by side, test each, a surprise winner, ask which they pick.", hooks: ["contrast", "question"], origin: "Comparison format" },
  { id: "dayinlife", name: "Day in the life", goal: "Connection and follows", structure: "Time-stamped moments, each a new mini reveal, the hardest moment, the win at the end.", hooks: ["story", "demo"], origin: "Day-in-the-life format" },
  { id: "trend", name: "Jump on a trend", goal: "Reach to new people", structure: "Use the trend's recognisable first second, twist it into the client's world by beat two, payoff that only this brand could make.", hooks: ["demo", "curiosity"], origin: "Trend adaptation (original twist, never a copy)" },
  { id: "challenge", name: "Start a challenge or series", goal: "Participation and repeat views", structure: "Name the challenge or series, show one round done, the rules in one line, invite people to try or come back for part 2.", hooks: ["curiosity", "callout", "demo"], origin: "Participation mechanic, recurring series" },
  { id: "announcement", name: "Big news or award", goal: "Pride and shares", structure: "The news in the first line, why it matters to the viewer, the people behind it, what happens next.", hooks: ["result", "proof"], origin: "News-led announcement" },
  { id: "ugc", name: "Creator-style review", goal: "Trust and sales", structure: "Unboxing or first use in hand, honest first reaction, the one thing that surprised them, the verdict.", hooks: ["demo", "proof", "story"], origin: "UGC review format" },
  { id: "hiring", name: "Hiring or community call", goal: "Applications and sign-ups", structure: "Call out exactly who, what they get, what the work looks like shown, how to apply and the deadline.", hooks: ["callout"], origin: "Direct callout" },
  { id: "explainer", name: "Explain something hard simply", goal: "Authority and saves", structure: "The confusing thing in one line, a simple everyday comparison, the real explanation shown, why it matters to them.", hooks: ["question", "curiosity"], origin: "Analogy-led explainer" },
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Proof = { template?: string } & { id: string; source: string; url: string; creator: string; title: string; hook_text: string; on_screen: string; visual: string; hook_type: string; mechanism: string; metric: string; value: number; baseline: number; multiple: number; published_at: Date | null; analysed: boolean };
export type Framework = { id: string; name: string; pattern: string; example: string; source: string };
export type Hook = { spoken: string; onScreen: string; visual: string; type: string; modelledOn?: string; framework?: string; why: string };
export type Beat = { time: string; purpose: string; spoken: string; onScreen: string; visual: string; link: string; technique: string };
export type Script = { title: string; lengthSeconds: number; emotion: string; openLoop: { question: string; closedAtBeat: number }; peakBeat: number; beats: Beat[]; ending: string; sendReason: string; caption: string };
export type Check = { id: string; name: string; pass: boolean; note: string; weight: number };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const words = (s: string) => (s.match(/[\p{L}\p{N}']+/gu) ?? []).map((w) => w.toLowerCase());
const median = (xs: number[]) => {
  const s = [...xs].filter((x) => x > 0).sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const parseJson = <T>(raw: string): T => {
  try { return JSON.parse(raw) as T; } catch { throw new Error("The AI answer was not usable. Try again."); }
};
/** Share of the draft's words that also appear in the source: high means copying. */
export function overlap(a: string, b: string) {
  const A = new Set(words(a).filter((w) => w.length > 3));
  const B = new Set(words(b).filter((w) => w.length > 3));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / A.size;
}
/** Numbers in a draft that the brief never gave: a sign of an invented claim. */
export function inventedNumbers(text: string, facts: string) {
  const allowed = new Set((facts.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]$/, "")));
  return [...new Set((text.match(/\d[\d,.]*%?/g) ?? []).map((n) => n.replace(/[,.]$/, "")))].filter((n) => !allowed.has(n.replace(/%$/, "")) && !/^(1|2|3|4|5|6|7|8|9|10)$/.test(n));
}

// ---------------------------------------------------------------------------
// Settings, library, frameworks
// ---------------------------------------------------------------------------

export async function getSettings(ws: string, account: string) {
  const [row] = await prisma.$queryRaw<{ niche: string; keywords: string[]; region: string }[]>`SELECT niche, keywords, region FROM growth.hook_settings WHERE workspace_id=${ws} AND instagram_account_id=${account}`;
  return row ?? { niche: "", keywords: [], region: "NG" };
}
export async function saveSettings(ws: string, account: string, niche: string, keywords: string[], region: string) {
  await prisma.$executeRaw`INSERT INTO growth.hook_settings(workspace_id,instagram_account_id,niche,keywords,region,updated_at) VALUES(${ws},${account},${niche},${keywords},${region},now())
    ON CONFLICT (workspace_id,instagram_account_id) DO UPDATE SET niche=EXCLUDED.niche, keywords=EXCLUDED.keywords, region=EXCLUDED.region, updated_at=now()`;
}
const LATIN = /^[\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A6\p{Extended_Pictographic}\uFE0F\u200D]*$/u;
const ENGLISH = /\b(the|you|your|this|that|what|how|why|is|are|my|i|to|of|for|and|when|don't|never|stop|if|we|abeg|una|dey|wetin|no|in|with)\b/i;
/** Is this really an opening a person could learn from, or a title full of hashtags or in a language our clients do not use? */
export function worthLearning(said: string): boolean {
  const plain = said.replace(/#\S+/g, " ").replace(/[\p{Extended_Pictographic}\uFE0F\u200D|]/gu, " ").trim();
  return LATIN.test(said) && plain.split(/\s+/).length >= 4 && ENGLISH.test(plain) && !/\b(aap|hai|kya|karo|mein|hain|yeh)\b/i.test(plain);
}
export async function listProofs(ws: string, account: string, limit = 60): Promise<Proof[]> {
  return prisma.$queryRaw<Proof[]>`SELECT id, source, url, creator, title, hook_text, on_screen, visual, hook_type, mechanism, template, metric, value::float8 AS value, baseline::float8 AS baseline, multiple::float8 AS multiple, published_at, analysed
    FROM growth.hook_proofs WHERE workspace_id=${ws} AND instagram_account_id=${account} ORDER BY multiple DESC, created_at DESC LIMIT ${limit}`;
}
export async function listFrameworks(ws: string): Promise<Framework[]> {
  return prisma.$queryRaw<Framework[]>`SELECT id, name, pattern, example, source FROM growth.hook_frameworks WHERE workspace_id=${ws} ORDER BY created_at`;
}
export async function addFramework(ws: string, f: { name: string; pattern: string; example: string; source: string }) {
  await prisma.$executeRaw`INSERT INTO growth.hook_frameworks(workspace_id,name,pattern,example,source) VALUES(${ws},${f.name.slice(0, 120)},${f.pattern.slice(0, 1500)},${f.example.slice(0, 1000)},${f.source.slice(0, 300)})`;
}

async function saveProof(ws: string, account: string | null, p: { source: string; url: string; creator: string; title: string; hook_text: string; metric: string; value: number; baseline: number; published_at: Date | null; hook_type?: string; niche?: string }) {
  const multiple = p.baseline > 0 ? Math.round((p.value / p.baseline) * 100) / 100 : 0;
  await prisma.$executeRaw`INSERT INTO growth.hook_proofs(workspace_id,instagram_account_id,source,url,creator,title,hook_text,hook_type,metric,value,baseline,multiple,published_at,niche)
    VALUES(${ws},${account},${p.source},${p.url.slice(0, 600)},${p.creator.slice(0, 200)},${p.title.slice(0, 600)},${p.hook_text.slice(0, 600)},${p.hook_type ?? ""},${p.metric},${Math.round(p.value)},${Math.round(p.baseline)},${multiple},${p.published_at},${(p.niche ?? "").slice(0, 80)})
    ON CONFLICT (workspace_id,url) DO UPDATE SET value=EXCLUDED.value, baseline=EXCLUDED.baseline, multiple=EXCLUDED.multiple,
      niche=CASE WHEN growth.hook_proofs.niche='' THEN EXCLUDED.niche ELSE growth.hook_proofs.niche END`;
}

/** Proof the team found themselves (a TikTok, a Reel), with the numbers they saw. */
export async function addManualProof(ws: string, account: string, p: { url: string; creator: string; hookText: string; views: number; typicalViews: number; platform: string }) {
  if (!/^https?:\/\//.test(p.url)) throw new Error("Paste the full link to the video.");
  if (!p.hookText.trim()) throw new Error("Write what is said or shown in the first seconds.");
  if (!(p.views > 0 && p.typicalViews > 0)) throw new Error("Add the video's views and the creator's usual views, so we can see how far above normal it did.");
  await saveProof(ws, account, { source: ["tiktok", "instagram", "youtube"].includes(p.platform) ? p.platform : "manual", url: p.url, creator: p.creator, title: "", hook_text: p.hookText, metric: "views", value: p.views, baseline: p.typicalViews, published_at: null });
}

// ---------------------------------------------------------------------------
// Collectors
// ---------------------------------------------------------------------------

const MIN_MULTIPLE = 3;

/** YouTube Shorts in the client's niche that did 3x or more their channel's usual views. */
export async function collectYoutube(ws: string, account: string): Promise<{ added: number; note?: string }> {
  const [s, acc] = await Promise.all([getSettings(ws, account), prisma.instagramAccount.findUnique({ where: { id: account }, select: { username: true } })]);
  const terms = searchesFor(acc?.username) ?? [s.niche, ...s.keywords].map((t) => t.trim()).filter(Boolean).slice(0, 3);
  if (!terms.length) return { added: 0, note: "Add the client's niche and a few keywords first." };
  return collectYoutubeTerms(ws, account, terms, s.region || "NG", s.niche);
}

/** Shorts for any search terms that did 3x or more their channel's usual views. account null = the shared Hook Bank. */
export async function collectYoutubeTerms(ws: string, account: string | null, terms: string[], region: string | null, niche: string): Promise<{ added: number; note?: string }> {
  let auth: { key?: string; bearer?: string } = {};
  if (process.env.YOUTUBE_API_KEY) auth = { key: process.env.YOUTUBE_API_KEY };
  else {
    const yt = await prisma.socialConnection.findFirst({ where: { workspaceId: ws, platform: "youtube" }, orderBy: { updatedAt: "desc" } });
    if (yt) auth = { bearer: await youtubeAccessToken(yt.id).catch(() => undefined) };
  }
  if (!auth.key && !auth.bearer) return { added: 0, note: "Connect any YouTube channel on Clients (or add a free YOUTUBE_API_KEY) so the library can search YouTube." };

  const get = async <T,>(path: string, params: Record<string, string>): Promise<T> => {
    const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (auth.key) url.searchParams.set("key", auth.key);
    const r = await fetch(url, { headers: auth.bearer ? { Authorization: `Bearer ${auth.bearer}` } : {} });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`YouTube: ${d.error?.message ?? r.status}`);
    return d as T;
  };
  const isoDuration = (d: string) => {
    const m = d.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 9999;
  };

  type V = { id: string; snippet: { title: string; channelId: string; channelTitle: string; publishedAt: string }; statistics?: { viewCount?: string }; contentDetails?: { duration: string } };
  const since = new Date(Date.now() - 120 * 86400000).toISOString();
  const found = new Map<string, V>();
  for (const q of terms) {
    const search = await get<{ items?: Array<{ id: { videoId?: string } }> }>("search", { part: "id", type: "video", videoDuration: "short", order: "viewCount", maxResults: "25", q, publishedAfter: since, relevanceLanguage: "en", ...(region ? { regionCode: region } : {}) });
    const ids = (search.items ?? []).map((i) => i.id.videoId).filter(Boolean) as string[];
    if (!ids.length) continue;
    const vids = await get<{ items?: V[] }>("videos", { part: "snippet,statistics,contentDetails", id: ids.join(",") });
    for (const v of vids.items ?? []) if (isoDuration(v.contentDetails?.duration ?? "") <= 180) found.set(v.id, v);
  }
  if (!found.size) return { added: 0, note: "YouTube returned no Shorts for these keywords. Try broader ones." };

  // Each channel's normal: the median views of its last 15 uploads.
  const channels = [...new Set([...found.values()].map((v) => v.snippet.channelId))].slice(0, 40);
  const baseline = new Map<string, number>();
  for (let i = 0; i < channels.length; i += 50) {
    const ch = await get<{ items?: Array<{ id: string; contentDetails?: { relatedPlaylists?: { uploads?: string } } }> }>("channels", { part: "contentDetails", id: channels.slice(i, i + 50).join(",") });
    for (const c of ch.items ?? []) {
      const uploads = c.contentDetails?.relatedPlaylists?.uploads;
      if (!uploads) continue;
      const list = await get<{ items?: Array<{ contentDetails?: { videoId?: string } }> }>("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "15" }).catch(() => ({ items: [] }));
      const ids = (list.items ?? []).map((x) => x.contentDetails?.videoId).filter(Boolean) as string[];
      if (ids.length < 5) continue; // too few videos to know what "normal" is
      const stats = await get<{ items?: V[] }>("videos", { part: "statistics", id: ids.join(",") }).catch(() => ({ items: [] as V[] }));
      baseline.set(c.id, median((stats.items ?? []).map((x) => Number(x.statistics?.viewCount ?? 0))));
    }
  }

  let added = 0;
  for (const v of found.values()) {
    const views = Number(v.statistics?.viewCount ?? 0);
    const base = baseline.get(v.snippet.channelId) ?? 0;
    // A channel with a handful of viewers makes any video look like a miracle, and a title of hashtags teaches nothing.
    if (base < 1000 || views < 20_000 || views / base < MIN_MULTIPLE || !worthLearning(v.snippet.title)) continue;
    await saveProof(ws, account, { source: "youtube", url: `https://www.youtube.com/shorts/${v.id}`, creator: v.snippet.channelTitle, title: v.snippet.title, hook_text: "", metric: "views", value: views, baseline: base, published_at: new Date(v.snippet.publishedAt), niche });
    added++;
  }
  return { added, note: added ? undefined : "No Short beat its channel's normal by 3x this time. The library only keeps real outliers." };
}

/** Competitor posts (Competitor watch) that got 3x or more their usual likes. */
export async function collectInstagram(ws: string, account: string): Promise<{ added: number }> {
  // Only this client's competitors: unassigned ones would pollute every client's library.
  const competitors = await prisma.competitor.findMany({ where: { workspaceId: ws, instagramAccountId: account }, select: { id: true, username: true } });
  let added = 0;
  type M = { caption?: string; like_count?: number; comments_count?: number; timestamp: string; permalink: string; media_product_type?: string };
  for (const c of competitors) {
    const snap = await prisma.competitorSnapshot.findFirst({ where: { competitorId: c.id }, orderBy: { date: "desc" } });
    if (!snap || !snap.avgLikes) continue;
    const recent = ((snap.topPosts as { recent?: M[] } | null)?.recent ?? []);
    const base = median(recent.map((m) => m.like_count ?? 0)) || snap.avgLikes;
    for (const m of recent) {
      const likes = m.like_count ?? 0;
      if (likes < 50 || likes / base < MIN_MULTIPLE) continue;
      const firstLine = (m.caption ?? "").split(/\n/).map((l) => l.trim()).find(Boolean) ?? "";
      await saveProof(ws, account, { source: "instagram", url: m.permalink, creator: `@${c.username}`, title: (m.caption ?? "").slice(0, 300), hook_text: firstLine.slice(0, 300), metric: "likes", value: likes, baseline: base, published_at: new Date(m.timestamp), niche: (await getSettings(ws, account)).niche });
      added++;
    }
  }
  return { added };
}

/** Gemini watches the opening of a public YouTube video and records how it hooks. */
export async function analyseProof(ws: string, id: string) {
  const [p] = await prisma.$queryRaw<Proof[]>`SELECT id, source, url, title FROM growth.hook_proofs WHERE workspace_id=${ws} AND id=${id}::uuid`;
  if (!p) throw new Error("Proof not found");
  if (p.source !== "youtube") throw new Error("Only YouTube videos can be watched automatically. For other platforms, write the opening in yourself.");
  const raw = await generateFromYoutube(p.url, `You are studying why this short video beat its creator's normal views. Look only at the first 5 seconds, then the overall structure.
Reply with JSON only: {"spoken": the exact words spoken in the first 5 seconds (or "" if none),"onScreen": the exact on-screen text in the first 5 seconds,"visual": what the viewer sees in the first second, in one sentence,"type": one of ${JSON.stringify(TYPE_IDS)},"mechanism": in one sentence, the psychological reason the opening stops the scroll,"structure": in one sentence, how the rest keeps people watching (re-hooks, the payoff, the ending)}`);
  const a = parseJson<{ spoken?: string; onScreen?: string; visual?: string; type?: string; mechanism?: string; structure?: string }>(raw);
  const type = TYPE_IDS.includes(a.type ?? "") ? a.type! : "";
  await prisma.$executeRaw`UPDATE growth.hook_proofs SET hook_text=${(a.spoken || a.onScreen || p.title).slice(0, 600)}, on_screen=${(a.onScreen ?? "").slice(0, 300)}, visual=${(a.visual ?? "").slice(0, 600)}, hook_type=${type},
    mechanism=${[a.mechanism, a.structure].filter(Boolean).join(" ").slice(0, 600)}, analysed=true WHERE id=${id}::uuid AND workspace_id=${ws}`;
}

/** Worker job: refresh each client's library once a day and read a few new videos. */
export async function refreshProductionLibraries() {
  const rows = await prisma.$queryRaw<{ workspace_id: string; instagram_account_id: string }[]>`SELECT workspace_id, instagram_account_id FROM growth.hook_settings WHERE niche <> '' OR cardinality(keywords) > 0`;
  for (const r of rows) await onceADay(`library:${r.instagram_account_id}`, async () => {
    const trouble = await collectYoutube(r.workspace_id, r.instagram_account_id).then(() => null, (e: unknown) => e ?? new Error("YouTube did not answer"));
    await collectInstagram(r.workspace_id, r.instagram_account_id).catch(() => null);
    const todo = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM growth.hook_proofs WHERE workspace_id=${r.workspace_id} AND instagram_account_id=${r.instagram_account_id} AND source='youtube' AND NOT analysed AND baseline >= 1000 ORDER BY published_at DESC NULLS LAST LIMIT 3`;
    for (const t of todo) await analyseProof(r.workspace_id, t.id).catch(() => null);
    if (trouble) throw trouble;
  });
}

// ---------------------------------------------------------------------------
// Writer
// ---------------------------------------------------------------------------

function principlesText() {
  return PRINCIPLES.map((p, i) => `${i + 1}. ${p.name}: ${p.rule}`).join("\n");
}
async function playbookText(ws: string) {
  const books = await topPlaybooks(ws, 3).catch(() => []);
  if (!books.length) return "none studied yet";
  return books.map((b) => `- ${b.name} (typical video ${Math.round(b.median).toLocaleString()} views): format ${b.playbook.format}; hook pattern ${b.playbook.hookPattern}; pacing ${b.playbook.pacing}; retention ${(b.playbook.retention ?? []).join(", ")}; ending ${b.playbook.ending}`).join("\n");
}
function proofText(proofs: Proof[]) {
  return proofs.map((p) => `[${p.id}] ${p.multiple}x normal ${p.metric} (${p.source}, ${p.creator}). Opening: "${p.hook_text || p.title}"${p.on_screen ? ` On screen: "${p.on_screen}".` : ""}${p.visual ? ` Visual: ${p.visual}.` : ""}${p.hook_type ? ` Type: ${p.hook_type}.` : ""}${p.mechanism ? ` Why: ${p.mechanism}` : ""}`).join("\n");
}

export type WriteInput = { ws: string; account: string; username: string; topic: string; platform: string; lengthSeconds: number; facts: string; voice: Record<string, unknown> | null; useCase?: string; ownWinners?: string };
const describeUseCase = (id?: string) => { const u = USE_CASES.find((x) => x.id === id); return u ? `Use case: ${u.name} (goal: ${u.goal}). Structure to follow: ${u.structure} Hook types that suit it: ${u.hooks.join(", ")}.` : ""; };

export async function writeHooks(input: WriteInput): Promise<{ hooks: Array<Hook & { score: number; checks: Check[] }>; proofsUsed: Proof[] }> {
  const proofs = (await listProofs(input.ws, input.account, 40)).filter((p) => p.hook_text || p.title).slice(0, 14);
  const frameworks = await listFrameworks(input.ws);
  const raw = await generate(`You are the head writer of a short-form video studio. Write 5 different opening hooks for a ${input.platform} video for @${input.username}.
Topic: ${input.topic}
${describeUseCase(input.useCase)}
Facts you may use (the ONLY numbers, prices, results or quotes allowed): ${input.facts || "none given, so use no numbers or claims"}
Brand voice: ${input.voice ? JSON.stringify(input.voice).slice(0, 1500) : "not set; warm, human, Nigerian English where natural"}

PROOF: openings that beat their creator's normal numbers. Model their PATTERN (the psychology), never their words:
${proofs.length ? proofText(proofs) : "No proof collected yet for this niche; rely on the principles and frameworks."}

PLAYBOOKS of creators whose TYPICAL video is huge (methods that repeat across their hits):
${await playbookText(input.ws)}

THIS CLIENT'S OWN RESULTS (their real posts, last 60 days; lean towards hook types that win here):
${input.ownWinners || "no results measured yet"}

TRUSTED TEMPLATES from the Hook Library (each proven by 3 or more outliers and still working in the last 60 days):
${await trustedTemplatesText(input.ws)}

FRAMEWORKS from our own research:
${frameworks.length ? frameworks.map((f) => `- ${f.name}: ${f.pattern}${f.example ? ` (e.g. ${f.example})` : ""}`).join("\n") : "none added yet"}

PRINCIPLES every hook must meet:
${principlesText()}

Make the 5 hooks use 5 different types from ${JSON.stringify(TYPE_IDS)}. The spoken line is 12 words or fewer and makes the topic clear at once. On-screen text is 10 words or fewer.
Reply with JSON only: {"hooks":[{"spoken":string,"onScreen":string,"visual": what the viewer sees in the first second,"type": one of the types,"modelledOn": the proof id in brackets you followed, or "","framework": the framework name used, or "","why": one sentence on the psychology}]}`, { json: true, temperature: 0.9, timeoutMs: 75000, deadlineMs: 90000 });
  const parsedHooks = parseJson<unknown>(raw) as { hooks?: Hook[] } | Hook[];
  const hooks = ((Array.isArray(parsedHooks) ? parsedHooks : parsedHooks.hooks ?? []) as Hook[]).filter((h) => h && typeof h.spoken === "string" && h.spoken.trim()).slice(0, 5);
  if (!hooks.length) throw new Error("The AI did not return any hooks. Try again.");
  const byId = new Map(proofs.map((p) => [p.id, p]));
  const judged = await judgeHooks(hooks, input).catch(() => null);
  return {
    hooks: hooks.map((h, i) => {
      const checks = checkHook(h, input.facts, byId.get((h.modelledOn ?? "").replace(/[[\]]/g, "")), judged?.[i]);
      return { ...h, checks, score: scoreOf(checks) };
    }).sort((a, b) => b.score - a.score),
    proofsUsed: proofs,
  };
}

export async function writeScript(input: WriteInput & { hook: Hook }): Promise<{ script: Script; score: number; checks: Check[]; revised?: boolean }> {
  const started = Date.now();
  const raw = await generate(`Write the full ${input.lengthSeconds}-second ${input.platform} script for @${input.username}, starting with this approved hook.
Hook: spoken "${input.hook.spoken}", on screen "${input.hook.onScreen}", visual: ${input.hook.visual}
Topic: ${input.topic}
${describeUseCase(input.useCase)}
Facts you may use (the ONLY numbers, prices, results or quotes allowed): ${input.facts || "none, so use no numbers or claims"}
Brand voice: ${input.voice ? JSON.stringify(input.voice).slice(0, 1500) : "warm, human, Nigerian English where natural"}

PLAYBOOKS of creators whose TYPICAL video is huge; borrow their structure and pacing, never their words:
${await playbookText(input.ws)}

Follow every principle:
${principlesText()}

How to apply them:
- Beat 1 is the hook above, unchanged. It opens ONE curiosity question; answer it in the last third, not before.
- Join every beat to the one before with "but" (a turn) or "therefore" (a consequence). Put that joining word in "link".
- Add a re-hook at least every 8 seconds (a reveal, a number from the facts, a twist, a new visual) and raise the stakes each time. Name it in "technique".
- After the hook, show rather than tell: the visual proves each point.
- Pick one high-energy target emotion (awe, excitement, amusement, urgent concern).
- Mark the single peak beat. Make the final line the strongest, and let it loop back to the opening or invite a rewatch.
- Speak at most about 2.6 words per second in total so it never feels rushed.
- Never invent facts. No em dashes or en dashes.
Reply with JSON only: {"title":string,"lengthSeconds":number,"emotion":string,"openLoop":{"question":string,"closedAtBeat": index of the beat that answers it},"peakBeat": index,"beats":[{"time":"0-3s","purpose":string,"spoken":string,"onScreen":string,"visual":string,"link":"" for the first beat, else "but" or "therefore","technique":string}],"ending": how it ends and loops,"sendReason": who the viewer would send this to and why,"caption":string}`, { json: true, temperature: 0.75, timeoutMs: 75000, deadlineMs: 90000 });
  const script = parseJson<Script>(raw);
  if (!Array.isArray(script.beats) || !script.beats.length) throw new Error("The script came back empty. Try again.");
  const judged = await judgeScript(script, input).catch(() => null);
  const checks = checkScript(script, input.facts, judged);
  const first = { script, checks, score: scoreOf(checks) };
  // Under 85: one targeted rewrite that fixes exactly the failed checks, kept only if it scores higher.
  if (first.score >= 85 || Date.now() - started > 50_000) return first;
  const failed = checks.filter((c) => !c.pass).map((c) => `- ${c.name}: ${c.note} (${rule(c.id).rule})`).join("\n");
  try {
    const raw2 = await generate(`Rewrite this ${input.lengthSeconds}-second script so it passes these failed checks, keeping beat 1 (the hook) exactly as it is and keeping everything that already works.
Failed checks:
${failed}
Facts you may use (the ONLY numbers or claims allowed): ${input.facts || "none"}
Script: ${JSON.stringify(script)}
Reply with JSON only, in exactly the same shape as the script.`, { json: true, temperature: 0.5, timeoutMs: 40000, deadlineMs: Math.max(15000, 95000 - (Date.now() - started)) });
    const script2 = parseJson<Script>(raw2);
    if (!Array.isArray(script2.beats) || !script2.beats.length) return first;
    const judged2 = await judgeScript(script2, input).catch(() => null);
    const checks2 = checkScript(script2, input.facts, judged2);
    const second = { script: script2, checks: checks2, score: scoreOf(checks2), revised: true };
    return second.score > first.score ? second : first;
  } catch {
    return first;
  }
}

// ---------------------------------------------------------------------------
// Checker: rules first, then an independent AI critic at low temperature.
// ---------------------------------------------------------------------------

type HookJudgement = { clearIn3s: boolean; specific: boolean; curiosity: boolean; sendable: boolean; note: string };
type ScriptJudgement = { payoffDelivered: boolean; highArousal: boolean; specific: boolean; sendable: boolean; showsNotTells: boolean; note: string };

async function judgeHooks(hooks: Hook[], input: WriteInput): Promise<HookJudgement[]> {
  const raw = await generate(`You are a strict critic, not the writer. For each opening hook of a ${input.platform} video about "${input.topic}", judge honestly.
${hooks.map((h, i) => `${i}. spoken: "${h.spoken}" | on screen: "${h.onScreen}" | visual: ${h.visual}`).join("\n")}
For each: clearIn3s (would a stranger know the topic and why to stay within 3 seconds?), specific (names a concrete thing, person, place or outcome, not vague), curiosity (opens a question the viewer wants answered), sendable (a real person would send this to someone specific).
Reply with JSON only: {"judgements":[{"clearIn3s":bool,"specific":bool,"curiosity":bool,"sendable":bool,"note": one short sentence on the biggest weakness}]}`, { json: true, temperature: 0.1, timeoutMs: 20000, deadlineMs: 22000, bulk: true });
  const pj = parseJson<unknown>(raw) as { judgements?: HookJudgement[] } | HookJudgement[];
  return Array.isArray(pj) ? pj : pj.judgements ?? [];
}

async function judgeScript(script: Script, input: WriteInput): Promise<ScriptJudgement> {
  const raw = await generate(`You are a strict critic, not the writer. Judge this ${input.platform} script about "${input.topic}".
${JSON.stringify({ openLoop: script.openLoop, beats: script.beats.map((b) => ({ spoken: b.spoken, visual: b.visual })), ending: script.ending })}
payoffDelivered: is the opening question clearly answered by the end? highArousal: does it create awe, excitement, amusement or urgent concern rather than a flat mood? specific: concrete, not generic advice? sendable: would someone send it to a named friend? showsNotTells: do the visuals prove the points?
Reply with JSON only: {"payoffDelivered":bool,"highArousal":bool,"specific":bool,"sendable":bool,"showsNotTells":bool,"note": one sentence on the biggest weakness}`, { json: true, temperature: 0.1, timeoutMs: 20000, deadlineMs: 22000, bulk: true });
  return parseJson<ScriptJudgement>(raw);
}

const rule = (id: string) => PRINCIPLES.find((p) => p.id === id)!;
const c = (id: string, pass: boolean, note: string, weight: number): Check => ({ id, name: rule(id).name, pass, note, weight });

export function checkHook(h: Hook, facts: string, proof: Proof | undefined, j: HookJudgement | undefined): Check[] {
  const n = words(h.spoken).length;
  const t = words(h.onScreen).length;
  const invented = inventedNumbers(`${h.spoken} ${h.onScreen}`, facts);
  const copy = proof ? overlap(`${h.spoken} ${h.onScreen}`, `${proof.hook_text} ${proof.on_screen}`) : 0;
  const checks: Check[] = [
    c("first3", n > 0 && n <= 12 && (j ? j.clearIn3s : true), n > 12 ? `${n} words; cut to 12 or fewer.` : j && !j.clearIn3s ? `Topic not clear fast enough. ${j.note}` : "Clear and short enough.", 25),
    c("text", t > 0 && t <= 10, t === 0 ? "Add on-screen text for sound-off viewers." : t > 10 ? `${t} words on screen; cut to 10.` : "Readable.", 10),
    c("gap", j ? j.curiosity : true, j && !j.curiosity ? "Does not open a question the viewer needs answered." : "Opens a question.", 20),
    c("send", j ? j.sendable && j.specific : true, j && !j.specific ? "Too vague; name a concrete thing or outcome." : j && !j.sendable ? "No obvious person to send it to." : "Specific and sendable.", 15),
    c("original", copy < 0.6, copy >= 0.6 ? "Too close to the source's wording; keep the pattern, change the words." : "Original wording.", 10),
    c("truth", invented.length === 0 && !/[\u2013\u2014]/.test(h.spoken + h.onScreen), invented.length ? `Uses ${invented.join(", ")}, which is not in the brief.` : "No invented claims.", 20),
  ];
  return checks;
}

export function checkScript(s: Script, facts: string, j: ScriptJudgement | null): Check[] {
  const beats = s.beats ?? [];
  const spoken = beats.map((b) => b.spoken).join(" ");
  const len = Number(s.lengthSeconds) || 30;
  const wps = words(spoken).length / len;
  const flat = beats.slice(1).filter((b) => !/^(but|therefore|so)$/i.test((b.link ?? "").trim()) || /^(and then|then)\b/i.test(b.spoken.trim()));
  const rehooks = beats.filter((b) => /re-?hook|reveal|twist|interrupt|number|stakes|surprise/i.test(b.technique ?? "")).length;
  const needRehooks = Math.max(1, Math.floor(len / 8) - 1);
  const closeAt = Number(s.openLoop?.closedAtBeat);
  const lateClose = Number.isFinite(closeAt) && closeAt >= Math.floor(beats.length * 0.6);
  const invented = inventedNumbers(`${spoken} ${beats.map((b) => b.onScreen).join(" ")} ${s.caption ?? ""}`, facts);
  const first = beats[0];
  return [
    c("first3", !!first && words(first.spoken).length <= 12, first ? `Opening line has ${words(first.spoken).length} words.` : "No opening beat.", 12),
    c("gap", !!s.openLoop?.question && lateClose && (j ? j.payoffDelivered : true), !s.openLoop?.question ? "No curiosity question opened." : !lateClose ? "The question is answered too early; move the payoff to the last third." : j && !j.payoffDelivered ? "The question is never clearly answered." : `Opens "${s.openLoop.question}" and pays it off late.`, 15),
    c("butTherefore", flat.length === 0, flat.length ? `${flat.length} beat(s) follow with "and then" instead of but or therefore.` : "Every beat turns or follows.", 12),
    c("rehook", rehooks >= needRehooks, `${rehooks} re-hook(s) for ${len} seconds; ${needRehooks} needed.`, 12),
    c("show", j ? j.showsNotTells : true, j && !j.showsNotTells ? "Too much telling; make the visuals carry the proof." : "Visuals prove the points.", 8),
    c("arousal", j ? j.highArousal : true, j && !j.highArousal ? `Target "${s.emotion}" lands flat; raise the energy.` : `Aims at ${s.emotion || "a high-energy emotion"}.`, 10),
    c("peakEnd", Number.isFinite(Number(s.peakBeat)) && !!s.ending, s.ending ? "Peak and ending marked." : "Mark the peak and write a strong ending.", 8),
    c("send", !!s.sendReason && (j ? j.sendable && j.specific : true), j && !j.specific ? "Too generic to send." : s.sendReason ? `Send reason: ${s.sendReason}` : "No reason to send it.", 10),
    c("loop", /loop|rewatch|back to|first line|start/i.test(s.ending ?? ""), "The ending should flow back into the opening or invite a rewatch.", 5),
    c("truth", invented.length === 0 && wps <= 3 && !/[\u2013\u2014]/.test(spoken), invented.length ? `Uses ${invented.join(", ")}, which is not in the brief.` : wps > 3 ? `${wps.toFixed(1)} words a second is rushed; trim the script.` : "No invented claims; comfortable pace.", 8),
  ];
}

export const scoreOf = (checks: Check[]) => {
  const total = checks.reduce((s, x) => s + x.weight, 0) || 1;
  return Math.round((checks.reduce((s, x) => s + (x.pass ? x.weight : 0), 0) / total) * 100);
};

/** One saved draft, for the Schedule page's "Use in Schedule" prefill. */
export async function getDraft(ws: string, account: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await prisma.$queryRaw<{ id: string; topic: string; platform: string; hook: Hook; script: Script | null; score: number }[]>`SELECT id::text, topic, platform, hook, script, score FROM growth.hook_drafts WHERE workspace_id=${ws} AND instagram_account_id=${account} AND id=${id}::uuid`;
  return row ?? null;
}

export async function saveDraft(ws: string, account: string, topic: string, platform: string, hook: Hook, script: Script | null, score: number) {
  const [row] = await prisma.$queryRaw<{ id: string }[]>`INSERT INTO growth.hook_drafts(workspace_id,instagram_account_id,topic,platform,hook,script,score) VALUES(${ws},${account},${topic.slice(0, 600)},${platform},${JSON.stringify(hook)}::jsonb,${script ? JSON.stringify(script) : null}::jsonb,${score}) RETURNING id`;
  return row?.id;
}
export async function listDrafts(ws: string, account: string) {
  return prisma.$queryRaw<{ id: string; topic: string; platform: string; hook: Hook; script: Script | null; score: number; created_at: Date }[]>`SELECT id, topic, platform, hook, script, score, created_at FROM growth.hook_drafts WHERE workspace_id=${ws} AND instagram_account_id=${account} ORDER BY created_at DESC LIMIT 20`;
}

// ---------------------------------------------------------------------------
// Hook Library: proven openings grouped by type, trusted only when several
// independent outliers used them and they are still working recently.
// ---------------------------------------------------------------------------

const TRUSTED_MIN = 3;
const STILL_WORKING_DAYS = 60;

/** Turns each proven opening into a reusable fill-in template and classifies it. */
export async function templatize(ws: string) {
  // Watched openings first; otherwise the video's title, which on Shorts is usually its on-screen hook.
  const rows = await prisma.$queryRaw<{ id: string; hook_text: string; on_screen: string; hook_type: string }[]>`SELECT id::text, coalesce(nullif(hook_text,''), title) AS hook_text, on_screen, hook_type FROM growth.hook_proofs
    WHERE workspace_id=${ws} AND template='' AND (hook_text<>'' OR title<>'') ORDER BY analysed DESC, multiple DESC LIMIT 40`;
  if (!rows.length) return 0;
  const raw = await generate(`Each line is the opening of a video that beat its creator's normal views by 3x or more. For each, write a reusable fill-in template that keeps the psychological pattern and replaces the specifics with [brackets], and classify its hook type as one of ${JSON.stringify(TYPE_IDS)}.
${rows.map((r, i) => `${i}. "${r.hook_text}"${r.on_screen ? ` (on screen: "${r.on_screen}")` : ""}`).join("\n")}
Reply with JSON only: {"items":[{"i":number,"template":string,"type":string}]}`, { json: true, temperature: 0.2, timeoutMs: 45000, deadlineMs: 50000, bulk: true });
  // Accept either {"items":[...]} or a bare array; fall back to list order when "i" is missing.
  const parsed = parseJson<unknown>(raw) as { items?: unknown[]; templates?: unknown[] } | unknown[];
  const items = (Array.isArray(parsed) ? parsed : parsed.items ?? parsed.templates ?? []) as { i?: number | string; template?: string; type?: string }[];
  let n = 0;
  for (const [pos, it] of items.entries()) {
    const idx = it.i === undefined || it.i === "" ? pos : Number(it.i);
    const row = rows[idx];
    if (!row || !it.template) continue;
    const type = row.hook_type || (TYPE_IDS.includes(it.type ?? "") ? (it.type as string) : "");
    await prisma.$executeRaw`UPDATE growth.hook_proofs SET template=${it.template.slice(0, 300)}, hook_type=${type} WHERE id=${row.id}::uuid AND workspace_id=${ws}`;
    n++;
  }
  return n;
}

export type LibraryEntry = { type: string; name: string; meaning: string; proven: number; niches: string[]; medianMultiple: number; latest: string | null; stillWorking: boolean; trusted: boolean; standard: boolean; templates: { text: string; niches: string[]; multiple: number }[]; examples: { hook: string; creator: string; url: string; multiple: number; published: string | null; source: string; niche: string; watched: boolean }[] };

export async function hookLibrary(ws: string, nicheFilter = ""): Promise<LibraryEntry[]> {
  const rows = await prisma.$queryRaw<{ hook_type: string; hook_text: string; title: string; template: string; creator: string; url: string; multiple: number; published_at: Date | null; source: string; niche: string; analysed: boolean }[]>`SELECT hook_type, hook_text, title, template, creator, url, multiple::float8 AS multiple, published_at, source, niche, analysed
    FROM growth.hook_proofs WHERE workspace_id=${ws} AND multiple >= 3 AND (source NOT IN ('youtube','tiktok') OR (baseline >= 1000 AND value >= 20000)) AND hook_type <> '' AND (${nicheFilter} = '' OR niche = ${nicheFilter}) ORDER BY multiple DESC LIMIT 3000`;
  const recent = Date.now() - STILL_WORKING_DAYS * 86400000, clean = rows.filter((r) => worthLearning(r.hook_text || r.title));
  return HOOK_TYPES.map((t) => {
    const ex = clean.filter((r) => r.hook_type === t.id);
    const dates = ex.map((r) => r.published_at?.getTime() ?? 0).filter(Boolean);
    const latest = dates.length ? Math.max(...dates) : 0;
    const creators = new Set(ex.map((r) => r.creator));
    const niches = [...new Set(ex.map((r) => r.niche).filter(Boolean))] as string[];
    const stillWorking = latest >= recent;
    const trusted = ex.length >= TRUSTED_MIN && creators.size >= 2 && stillWorking;
    const byTemplate = new Map<string, { niches: Set<string>; multiples: number[] }>();
    for (const r of ex) {
      if (!r.template) continue;
      const k = byTemplate.get(r.template) ?? { niches: new Set<string>(), multiples: [] };
      if (r.niche) k.niches.add(r.niche);
      k.multiples.push(r.multiple);
      byTemplate.set(r.template, k);
    }
    return {
      type: t.id, name: t.name, meaning: t.meaning, proven: ex.length, niches,
      medianMultiple: Math.round(median(ex.map((r) => r.multiple * 100))) / 100,
      latest: latest ? new Date(latest).toISOString() : null,
      stillWorking, trusted,
      // A standard rule: trusted, and proven in 3 or more different niches.
      standard: trusted && niches.length >= 3,
      templates: [...byTemplate.entries()].map(([text, v]) => ({ text, niches: [...v.niches], multiple: Math.round(median(v.multiples.map((m) => m * 100))) / 100 }))
        .sort((a, b) => b.multiple - a.multiple).slice(0, 40),
      examples: ex.slice(0, 8).map((r) => ({ hook: r.hook_text || r.title, creator: r.creator, url: r.url, multiple: r.multiple, published: r.published_at ? r.published_at.toISOString() : null, source: r.source, niche: r.niche, watched: r.analysed })),
    };
  }).sort((a, b) => Number(b.standard) - Number(a.standard) || Number(b.trusted) - Number(a.trusted) || b.proven - a.proven);
}

async function trustedTemplatesText(ws: string) {
  const lib = (await hookLibrary(ws).catch(() => [])).filter((e) => e.trusted && e.templates.length);
  if (!lib.length) return "none trusted yet";
  return lib.slice(0, 8).map((e) => `- ${e.name}${e.standard ? " [standard across " + e.niches.length + " niches]" : ""} (${e.proven} outliers, median ${e.medianMultiple}x): ${e.templates.slice(0, 3).map((t) => t.text).join(" | ")}`).join("\n");
}

/** Watches the openings of the strongest unread videos for a client, then templates them. Stops before the time limit. */
export async function analyseBatch(ws: string, account: string, budgetMs = 95_000) {
  const started = Date.now();
  const todo = await prisma.$queryRaw<{ id: string }[]>`SELECT id::text FROM growth.hook_proofs WHERE workspace_id=${ws} AND instagram_account_id=${account} AND source='youtube' AND NOT analysed ORDER BY multiple DESC LIMIT 6`;
  let analysed = 0;
  for (const t of todo) {
    if (Date.now() - started > budgetMs - 30_000) break;
    if (await analyseProof(ws, t.id).then(() => true).catch(() => false)) analysed++;
  }
  const templated = Date.now() - started < budgetMs - 20_000 ? await templatize(ws).catch(() => 0) : 0;
  return { analysed, templated, remaining: Math.max(0, todo.length - analysed) };
}

// ---------------------------------------------------------------------------
// Hook Bank: proof collected across many niches, so hook rules are proven to
// work beyond one industry. Shared by every client (instagram_account_id null).
// ---------------------------------------------------------------------------

export const BANK_NICHES: { id: string; terms: string[] }[] = [
  { id: "business", terms: ["small business tips", "entrepreneur advice"] },
  { id: "marketing", terms: ["marketing tips", "social media growth"] },
  { id: "money", terms: ["personal finance tips", "how to save money"] },
  { id: "food", terms: ["food recipe", "street food"] },
  { id: "fitness", terms: ["workout tips", "fitness motivation"] },
  { id: "beauty", terms: ["skincare routine", "makeup tutorial"] },
  { id: "fashion", terms: ["outfit ideas", "fashion tips"] },
  { id: "tech", terms: ["tech tips", "phone hacks"] },
  { id: "ai", terms: ["AI tools", "ChatGPT tips"] },
  { id: "education", terms: ["study tips", "learn something new"] },
  { id: "health", terms: ["health tips doctor", "nurse explains"] },
  { id: "faith", terms: ["christian motivation", "bible story"] },
  { id: "motivation", terms: ["motivational speech", "life advice"] },
  { id: "relationships", terms: ["relationship advice", "dating tips"] },
  { id: "parenting", terms: ["parenting tips", "mum life"] },
  { id: "comedy", terms: ["skit comedy", "funny skit nigeria"] },
  { id: "entertainment", terms: ["celebrity news", "movie facts"] },
  { id: "sports", terms: ["football skills", "sports facts"] },
  { id: "realestate", terms: ["real estate tips", "house tour"] },
  { id: "travel", terms: ["travel tips", "travel vlog"] },
  { id: "logistics", terms: ["delivery driver life", "shipping business"] },
  { id: "careers", terms: ["career advice", "job interview tips"] },
  { id: "diy", terms: ["DIY hacks", "home organisation"] },
  { id: "gaming", terms: ["gaming tips", "trivia quiz"] },
];

export async function collectBank(ws: string, nicheIds: string[]) {
  const done: Record<string, number> = {};
  let trouble: unknown = null;
  for (const id of nicheIds) {
    const n = BANK_NICHES.find((x) => x.id === id);
    if (!n) continue;
    const r = await collectYoutubeTerms(ws, null, n.terms, "NG", n.id).catch((e) => { trouble = e; return null; });
    if (r) done[id] = r.added;
  }
  // Nothing at all came back: say so, so the daily job tries again instead of calling the day done.
  if (trouble && !Object.keys(done).length) throw trouble;
  return done;
}

export async function bankStats(ws: string) {
  return prisma.$queryRaw<{ niche: string; proofs: number; watched: number }[]>`SELECT niche, count(*)::int AS proofs, count(*) FILTER (WHERE analysed)::int AS watched FROM growth.hook_proofs
    WHERE workspace_id=${ws} AND niche <> '' GROUP BY niche ORDER BY 2 DESC`;
}

/** Fields close enough to our clients to learn from. The others stay in the bank but no longer use up free searches. */
const DAILY_NICHES = ["business", "marketing", "education", "health", "food", "logistics", "entertainment", "comedy", "money", "ai", "faith", "relationships", "careers", "parenting", "realestate", "motivation"];

/** Worker: refresh 4 fields a day (all of them every 4 days) and watch 8 openings. */
export async function refreshBank() {
  const day = Math.floor(Date.now() / 86400000);
  const ids = Array.from({ length: 4 }, (_, i) => DAILY_NICHES[(day * 4 + i) % DAILY_NICHES.length]);
  const workspaces = await prisma.$queryRaw<{ workspace_id: string }[]>`SELECT DISTINCT workspace_id FROM growth.hook_settings`;
  for (const w of workspaces) await onceADay(`bank:${w.workspace_id}`, async () => {
    const trouble = await collectBank(w.workspace_id, ids).then(() => null, (e: unknown) => e ?? new Error("nothing came back"));
    const todo = await prisma.$queryRaw<{ id: string }[]>`SELECT id::text FROM growth.hook_proofs WHERE workspace_id=${w.workspace_id} AND instagram_account_id IS NULL AND source='youtube' AND NOT analysed AND baseline >= 1000 ORDER BY published_at DESC NULLS LAST LIMIT 8`;
    for (const t of todo) await analyseProof(w.workspace_id, t.id).catch(() => null);
    if (trouble) throw trouble;
  });
}

// Saved history so earlier results stay available.
export async function saveRun(ws: string, account: string, topic: string, useCase: string, platform: string, hooks: unknown[]) {
  await prisma.$executeRaw`INSERT INTO growth.hook_runs(workspace_id,instagram_account_id,topic,use_case,platform,hooks) VALUES(${ws},${account},${topic.slice(0, 600)},${useCase},${platform},${JSON.stringify(hooks)}::jsonb)`;
}
export async function listRuns(ws: string, account: string) {
  return prisma.$queryRaw<{ id: string; topic: string; use_case: string; platform: string; hooks: unknown[]; created_at: Date }[]>`SELECT id::text, topic, use_case, platform, hooks, created_at FROM growth.hook_runs WHERE workspace_id=${ws} AND instagram_account_id=${account} AND use_case <> 'bank' ORDER BY created_at DESC LIMIT 15`;
}
export async function saveScan(ws: string, account: string, terms: string[], results: unknown[]) {
  await prisma.$executeRaw`INSERT INTO growth.trend_scans(workspace_id,instagram_account_id,terms,results) VALUES(${ws},${account},${terms},${JSON.stringify(results)}::jsonb)`;
}
export async function listScans(ws: string, account: string) {
  return prisma.$queryRaw<{ id: string; terms: string[]; results: unknown[]; created_at: Date }[]>`SELECT id::text, terms, results, created_at FROM growth.trend_scans WHERE workspace_id=${ws} AND instagram_account_id=${account} ORDER BY created_at DESC LIMIT 10`;
}
