import { prisma } from "@/lib/db/client";
import { generate } from "@/lib/growth/ai";
import { analyseProof, getSettings, HOOK_TYPES, worthLearning } from "@/lib/growth/production";
import { resultsSummary } from "@/lib/growth/results";
import { addOpening, honest, readBank } from "./openings";
import { KINDS, LINES } from "./ready-lines";
import { badge, usedHooks } from "./used";
import { cleanText, lagosToday, type Stage } from "./types";

/**
 * The hook bank. Three things side by side: real videos that beat their
 * creator's normal, why each kind of hook works on people, and how this brand
 * says it. Everything here is already saved, so the page opens full and never
 * waits for an AI.
 */

export type Ready = { id: string; line: string; show: string; stage: Stage; type: string; used: boolean; brought?: number | null };
export type Proven = { id: string; said: string; screen: string; shows: string; why: string; type: string; field: string; who: string; url: string; from: string; times: number; views: number; at: string | null; heard: boolean; near: boolean; hot: number; video: string | null };
export type Win = { type: string; posts: number; times: number; verdict: string };
export type BankView = {
  today: Ready[]; ready: Ready[]; proven: Proven[]; wins: Win[]; starred: string[]; total: number; fields: string[];
  score: { posts: number; beat: number; usual: number; best: { said: string; url: string; reach: number; times: number } | null };
};

/**
 * What a brand's own customers would recognise, read from the words of the
 * video. The folder a video was collected under is not enough: "DIY" once put
 * an alphabet song beside a moving company.
 */
const MARKETING = /\b(market(ing|er)\w*|brand\w*|social media|instagram|tiktok|content|reels?|hooks?|algorithm|viral|followers?|engagement|clients?|customers?|sales|sell(ing)?|ads?|advert\w*|campaign|business(es)?|agency|post(s|ing)?|canva|caption|audience|strategy|chatgpt|website)\b/i;
const WORLD: Record<string, RegExp> = {
  ezeelogistics: /\b(mov(e|ed|ing) (house|home|out|in|into|day)|movers?|moving|packing|pack(ed|s)? (up|your|my|a)|carton|cardboard|truck|van|deliver(y|ies|ed|ing)?|courier|dispatch|logistics|shipping|shipment|parcel|cargo|container|warehouse|freight|fedex|dhl|landlord|tenant|apartment|new (house|home)|buying a (house|home)|rent(al)?|organi[sz](e|ed|er|ers|ing)|declutter\w*|furniture|fridge|sofa|wardrobe|storage)\b/i,
  blizsocials: MARKETING, brandwithgrace_ese: MARKETING,
  schoolhub_africa: /\b(school\w*|teachers?|students?|pupils?|class(room|es)?|principal|education|exams?|lesson\w*|homework|parents?|kids|child(ren)?|learn\w*|stud(y|ying)|math\w*|reading|fees)\b/i,
  lumibusiness: /\b(business\w*|customers?|shops?|stores?|sell\w*|sales?|sold|profit|pric(e|es|ing)|cash|money|payments?|pos|invoice|inventory|stock|restaurant|entrepreneur|owner|startup|supermarket|receipt|side hustle)\b/i,
  nigerianhealthcareawards: /\b(health\w*|doctors?|nurses?|hospital|patients?|medic\w*|clinic\w*|surg\w*|pharmac\w*|disease|symptoms?|cancer|diabetes|malaria|blood|heart|award\w*|vaccine|midwife|dentist|treat(ment|ed))\b/i,
  infoblizmedia: /\b(nollywood|nigeria\w*|lagos|naija|celebrit\w*|actors?|actress\w*|movies?|films?|singer|album|news|davido|wizkid|burna|tems|ayra|tiwa|rema|funke|interviews?|netflix|skit|afrobeats?|red carpet)\b/i,
  trivogames: /\b(quiz\w*|trivia|guess\w*|riddles?|puzzles?|facts?|answers?|iq|challenge|game night|board games?|card games?|friends|can you)\b/i,
};
/** For a client added later: the words of its own niche. */
const worldOf = (username: string, s: { niche: string; keywords: string[] }) => WORLD[username] ?? (() => { const w = [...new Set([s.niche, ...s.keywords].join(" ").toLowerCase().match(/[\p{L}]{5,}/gu) ?? [])].filter((x) => !["nigeria", "lagos", "africa", "business", "about"].includes(x)); return w.length ? new RegExp(`\\b(${w.join("|")})`, "i") : null; })();

/** Shop adverts and films ride on budgets, not openings, and hashtags are not words. */
const PAID = /tech tips from|best buy|cvs|official (trailer|video|audio)|\bepisode \d|\bep\.? ?\d|full movie|lyrics|#ad\b|sponsored/i;
/** Real videos, but about places and exams our clients' customers do not know. */
const FAR = /\bindia(n|s)?\b|hindi|\bupsc\b|\bdesi\b|bollywood|\bgk\b|half yearly|pakistan|₹|\d\/-|\bjee\b|\bneet\b|rourkela|kolkata|sabzi|vijaya|pyqs|minecraft|\bgta\b|silent hill/i;
export const tidySaid = (s: string) => s.replace(/#[\p{L}\p{N}_]*|[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, " ").replace(/\s*[|•]\s*[^|•]*$/u, "").replace(/\s+/g, " ").replace(/[\s,.:-]+$/u, "").trim();
export const goodExample = (said: string) => { const t = tidySaid(said), n = t.split(" ").length; return n >= 4 && n <= 26 && !PAID.test(said) && !FAR.test(said) && worthLearning(said); };
export const videoId = (url: string) => /(?:youtube\.com\/(?:shorts\/|watch\?v=|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url)?.[1] ?? null;
/** Views a day since it came out: what people are watching now, not what was big last year. */
export const heat = (views: number, at: Date | null, now = Date.now()) => { if (!at) return 0; const days = Math.max(1, (now - at.getTime()) / 86_400_000); return days <= 30 ? Math.round(views / days) : 0; };

export const readyFor = (username: string, used: Set<string> = new Set()): Ready[] =>
  KINDS.flatMap((k) => (LINES[username]?.[k.id] ?? []).map((raw, i) => { const [line, show, stage] = raw.split("|").map((x) => x.trim()), id = `r:${k.id}:${i}`; return { id, line, show, stage: stage as Stage, type: k.id, used: used.has(id) }; }));

type Marks = { star: string[]; used: string[] };
async function readMarks(ws: string, accountId: string): Promise<Marks> {
  const [row] = await prisma.$queryRaw<{ hooks: unknown }[]>`SELECT hooks FROM growth.hook_runs WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND use_case='marks' ORDER BY created_at DESC LIMIT 1`;
  const m = (Array.isArray(row?.hooks) ? row.hooks[0] : null) as Partial<Marks> | null;
  return { star: m?.star ?? [], used: m?.used ?? [] };
}
export async function mark(ws: string, accountId: string, what: keyof Marks, id: string, on: boolean) {
  const m = await readMarks(ws, accountId), list = m[what].filter((x) => x !== id);
  const json = JSON.stringify([{ ...m, [what]: on ? [id, ...list].slice(0, 300) : list }]);
  const n = await prisma.$executeRaw`UPDATE growth.hook_runs SET hooks=${json}::jsonb WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND use_case='marks'`;
  if (!n) await prisma.$executeRaw`INSERT INTO growth.hook_runs(workspace_id,instagram_account_id,topic,use_case,platform,hooks) VALUES(${ws},${accountId},'Hook bank marks','marks','Instagram',${json}::jsonb)`;
}

type Row = { id: string; source: string; url: string; creator: string; title: string; hook_text: string; on_screen: string; visual: string; hook_type: string; mechanism: string; niche: string; value: number; baseline: number; multiple: number; published_at: Date | null; analysed: boolean; mine: boolean };
export async function bankView(ws: string, acc: { id: string; username: string }): Promise<BankView> {
  const [rows, marks, results, settings] = await Promise.all([
    prisma.$queryRaw<Row[]>`SELECT id::text, source, url, creator, title, hook_text, on_screen, visual, hook_type, mechanism, niche, value::float8 AS value, baseline::float8 AS baseline, multiple::float8 AS multiple, published_at, analysed, (instagram_account_id IS NOT DISTINCT FROM ${acc.id}) AS mine
      FROM growth.hook_proofs WHERE workspace_id=${ws} AND (instagram_account_id=${acc.id} OR instagram_account_id IS NULL) AND multiple >= 2 AND creator NOT LIKE '%(ours)' ORDER BY coalesce(published_at, created_at) DESC LIMIT 2500`,
    readMarks(ws, acc.id), resultsSummary(ws, acc.id).catch(() => null), getSettings(ws, acc.id),
  ]);
  const world = worldOf(acc.username, settings), now = Date.now();
  const all = rows.filter((r) => honest(r) && !FAR.test(`${r.creator} ${r.title}`) && goodExample(r.hook_text || r.title)).map((r): Proven & { rank: number } => {
    const close = (r.mine && r.source === "instagram") || !!world?.test(`${r.title} ${r.hook_text}`), times = Math.min(50, Math.round(r.multiple * 10) / 10), age = r.published_at ? (now - r.published_at.getTime()) / 86_400_000 : 120;
    return {
      id: r.id, said: tidySaid(r.hook_text || r.title), screen: r.on_screen, shows: r.visual, why: r.mechanism, type: r.hook_type, field: r.niche, who: r.creator, url: r.url, from: r.source, times, views: r.value, at: r.published_at?.toISOString() ?? null,
      heard: r.analysed, near: close, hot: r.source === "instagram" ? 0 : heat(r.value, r.published_at, now), video: videoId(r.url),
      rank: (close ? 6 : 0) + (r.analysed ? 3 : 0) + Math.log2(times + 1) - age / 60 + (r.hook_type ? 0.5 : 0),
    };
  }).sort((a, b) => b.rank - a.rank);
  // One creator cannot fill the page.
  const count = new Map<string, number>(), lines = new Set<string>();
  const spread = all.filter((p) => { const k = p.said.toLowerCase(); if (lines.has(k)) return false; lines.add(k); const n = (count.get(p.who) ?? 0) + 1; count.set(p.who, n); return n <= 4; });
  const picked = new Map([...spread.slice(0, 260), ...[...spread].sort((a, b) => b.hot - a.hot).slice(0, 60), ...all.filter((p) => marks.star.includes(p.id))].map((p) => [p.id, p]));
  const proven = [...picked.values()].map((p) => { const { rank, ...rest } = p; void rank; return rest; });
  const best = results?.top[0];
  const plain = readyFor(acc.username, new Set(marks.used)), tried = await usedHooks(ws, acc.id, results?.usual.reach ?? 0, plain.filter((r) => r.used).map((r) => r.line)).catch(() => []), ready = plain.map((r) => ({ ...r, brought: badge(r.line, tried) })), wins: Win[] = (results?.byType ?? []).map((t) => ({ type: t.type, posts: t.posts, times: t.reachVsUsual, verdict: t.verdict }));
  return {
    today: todaysThree(ready, wins), ready, proven, starred: marks.star, total: all.length,
    fields: [...new Set(proven.map((p) => p.field).filter(Boolean))].sort(),
    wins,
    score: { posts: results?.posts ?? 0, beat: results?.top ? await beatUsual(ws, acc.id, results.usual.reach) : 0, usual: results?.usual.reach ?? 0, best: best ? { said: best.opening, url: best.permalink, reach: best.reach, times: best.multiple } : null },
  };
}
async function beatUsual(ws: string, accountId: string, usual: number) {
  if (!usual) return 0;
  const [r] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM growth.post_results WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND published_at >= now() - interval '60 days' AND reach::float8 >= ${usual * 1.2}::float8`;
  return r?.n ?? 0;
}

/** Writes one opening for this brand from one real video, and keeps it. */
export async function adaptProven(ws: string, acc: { id: string; username: string; name: string | null }, proofId: string, brain: unknown) {
  const [p] = await prisma.$queryRaw<Row[]>`SELECT id::text, source, url, creator, title, hook_text, on_screen, visual, hook_type, mechanism, niche, value::float8 AS value, baseline::float8 AS baseline, multiple::float8 AS multiple, published_at, analysed, true AS mine FROM growth.hook_proofs WHERE id=${proofId}::uuid AND workspace_id=${ws}`;
  if (!p) throw new Error("That video is no longer in the bank.");
  const said = tidySaid(p.hook_text || p.title), kind = KINDS.find((k) => k.id === p.hook_type);
  const have = (await readBank(ws, acc.id)).items.slice(0, 20).map((o) => o.line);
  const raw = await generate(`A short video did ${Math.round(p.multiple)}x its creator's normal. It opened with: "${said}"${p.visual ? `. The first second showed: ${p.visual}` : ""}.${p.mechanism ? ` Why it worked: ${p.mechanism}` : kind ? ` It ${kind.plain.toLowerCase()}: ${kind.pull}` : ""}
Write one opening for @${acc.username}${acc.name ? ` (${acc.name})` : ""} that pulls people in for the same reason, inside this brand's own world. THE BRAND: ${JSON.stringify(brain).slice(0, 3000)}
A moment their customer knows, not an advert. Never copy the words. Never invent a number, price, result or quote. Not like these: ${have.map((h) => `"${h}"`).join("; ") || "none"}
Reply with JSON only: {"line": 12 words or fewer, plain Nigerian English,"show": what the camera shows in the first second, filmable on a phone,"type": one of ${JSON.stringify(HOOK_TYPES.map((t) => t.id))},"stage":"reach"|"trust"|"buy","why": one plain sentence on what made theirs work and how ours uses it}`, { json: true, temperature: 0.85, fast: true, timeoutMs: 20_000, deadlineMs: 45_000 });
  let o: Record<string, unknown>;
  try { o = JSON.parse(raw); } catch { throw new Error("The answer came back unreadable. Try again."); }
  return addOpening(ws, acc.id, { line: cleanText(o.line, 160), show: cleanText(o.show, 240), type: String(o.type), stage: String(o.stage), why: cleanText(o.why, 300), proof: { from: p.source === "instagram" ? "rival" : "field", who: p.creator, url: p.url, said, views: p.value, times: p.multiple } });
}

/** Three to use today: what wins for this brand first, never the same three twice in a row. */
export function todaysThree(ready: Ready[], wins: Win[], day = lagosToday()): Ready[] {
  const open = ready.filter((r) => !r.used), strong = wins.filter((w) => w.verdict === "winning").map((w) => w.type), weak = wins.filter((w) => w.verdict === "weak").map((w) => w.type);
  const turn = Math.floor(Date.parse(day) / 86_400_000), roll = <T,>(l: T[]) => (l.length ? [...l.slice(turn % l.length), ...l.slice(0, turn % l.length)] : l);
  // One from what wins for them, then one for each other purpose, each list turning by a step a day.
  const lead = roll(open.filter((r) => strong.includes(r.type)))[0], out: Ready[] = lead ? [lead] : [];
  const add = (l: Ready[]) => { const r = l.find((x) => !out.some((y) => y.type === x.type)); if (r) out.push(r); };
  for (const stage of (["reach", "trust", "buy"] as Stage[]).filter((x) => x !== lead?.stage)) add(roll(open.filter((r) => r.stage === stage && !weak.includes(r.type))));
  while (out.length < 3) { const n = out.length; add(roll(open)); if (out.length === n) break; }
  out.sort((a, b) => ["reach", "trust", "buy"].indexOf(a.stage) - ["reach", "trust", "buy"].indexOf(b.stage));
  return out.slice(0, 3);
}

/**
 * Watches the strongest videos nobody has watched yet, so the bank holds what
 * was really said and why it worked. Only in the early morning in Lagos, when
 * the free AI allowance is about to reset and nobody on the team needs it.
 */
export async function watchBank(now = new Date()): Promise<number> {
  const hour = (now.getUTCHours() + 1) % 24;
  if (hour < 3 || hour > 7) return 0;
  const rows = await prisma.$queryRaw<{ id: string; ws: string; said: string; creator: string; value: number; baseline: number; source: string }[]>`SELECT id::text, workspace_id AS ws, title AS said, creator, value::float8 AS value, baseline::float8 AS baseline, source FROM growth.hook_proofs WHERE source='youtube' AND NOT analysed AND multiple >= 3 ORDER BY (instagram_account_id IS NOT NULL) DESC, published_at DESC NULLS LAST LIMIT 200`;
  let n = 0;
  for (const r of rows.filter((x) => honest(x) && !FAR.test(`${x.creator} ${x.said}`) && goodExample(x.said)).slice(0, 4)) if (await analyseProof(r.ws, r.id).then(() => true).catch(() => false)) n++;
  return n;
}
