import { prisma } from "@/lib/db/client";
import { generate } from "@/lib/growth/ai";
import { onceADay } from "@/lib/growth/once";
import { analyseProof, getSettings, HOOK_TYPES, listFrameworks, worthLearning } from "@/lib/growth/production";
import { brainOf, evidenceText, gather } from "./evidence";
import { cleanText, lagosToday, type Stage } from "./types";

/**
 * Openings bank: first lines written for one brand, each resting on something
 * that really worked (the client's own post, a rival's, or a video that beat
 * its creator's normal). It replaces the shared Hook Library, which offered
 * the same fill-in templates to everybody. Every day a few new ones arrive,
 * old untouched ones leave, and what the team turns down teaches the next day.
 *
 * Kept as one growth.hook_runs row per client (use_case 'bank').
 */

export type Opening = {
  id: string; line: string; show: string; type: string; stage: Stage; why: string;
  proof: { from: "own" | "rival" | "field"; who: string; url: string; said: string; views: number; times: number } | null;
  added: string; state: "live" | "used" | "no"; reason?: string;
};
export const LIVE_MAX = 30, FRESH_DAYS = 30, DAILY = 6;

type Row = { id: string; source: string; url: string; creator: string; said: string; on_screen: string; hook_type: string; niche: string; value: number; baseline: number; multiple: number; published_at: Date | null; analysed: boolean; mine: boolean };

/** A channel nobody watched makes any video look like a miracle, so small channels do not count. */
export const honest = (r: { value: number; baseline: number; source: string }) => (r.source === "youtube" || r.source === "tiktok" ? r.baseline >= 1000 && r.value >= 20_000 : r.baseline >= 5 && r.value >= 10);

/** Candidates for one client: their own best first, then rivals and their field, then other fields. */
async function candidates(ws: string, accountId: string, seen: Set<string>): Promise<Row[]> {
  const rows = await prisma.$queryRaw<Row[]>`SELECT id::text, source, url, creator, coalesce(nullif(hook_text,''), title) AS said, on_screen, hook_type, niche, value::float8 AS value, baseline::float8 AS baseline, multiple::float8 AS multiple, published_at, analysed,
      (instagram_account_id IS NOT DISTINCT FROM ${accountId}) AS mine
    FROM growth.hook_proofs WHERE workspace_id=${ws} AND (instagram_account_id=${accountId} OR instagram_account_id IS NULL) AND multiple >= 2
      AND (published_at IS NULL OR published_at >= now() - interval '150 days')
    ORDER BY (instagram_account_id IS NOT NULL) DESC, coalesce(published_at, created_at) DESC LIMIT 900`;
  const good = rows.filter((r) => !seen.has(r.url) && honest(r) && worthLearning(r.said));
  // The day decides where in the shared pile to look, so two days never offer the same list.
  const shared = good.filter((r) => !r.mine), turn = Math.floor(Date.parse(lagosToday()) / 86_400_000);
  const start = shared.length ? (turn * 23) % shared.length : 0;
  return [...good.filter((r) => r.mine).slice(0, 20), ...[...shared.slice(start), ...shared.slice(0, start)].slice(0, 26)];
}

export async function readBank(ws: string, accountId: string): Promise<{ items: Opening[]; updatedAt: Date | null }> {
  const [row] = await prisma.$queryRaw<{ hooks: Opening[]; created_at: Date }[]>`SELECT hooks, created_at FROM growth.hook_runs WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND use_case='bank' ORDER BY created_at DESC LIMIT 1`;
  return { items: Array.isArray(row?.hooks) ? row.hooks : [], updatedAt: row?.created_at ?? null };
}
async function writeBank(ws: string, accountId: string, items: Opening[], touched: boolean) {
  const json = JSON.stringify(items);
  const n = touched
    ? await prisma.$executeRaw`UPDATE growth.hook_runs SET hooks=${json}::jsonb, created_at=now() WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND use_case='bank'`
    : await prisma.$executeRaw`UPDATE growth.hook_runs SET hooks=${json}::jsonb WHERE workspace_id=${ws} AND instagram_account_id=${accountId} AND use_case='bank'`;
  if (!n) await prisma.$executeRaw`INSERT INTO growth.hook_runs(workspace_id,instagram_account_id,topic,use_case,platform,hooks) VALUES(${ws},${accountId},'Openings bank','bank','Instagram',${json}::jsonb)`;
}

/** Yesterday's pile, tidied: untouched ones leave after 30 days, and a short memory of refusals stays. */
export function tidy(items: Opening[], today: string): Opening[] {
  const age = (o: Opening) => (Date.parse(today) - Date.parse(o.added)) / 86_400_000;
  return [...items.filter((o) => o.state === "live" && age(o) < FRESH_DAYS), ...items.filter((o) => o.state === "used" && age(o) < 120), ...items.filter((o) => o.state === "no").slice(0, 30)];
}

export async function markOpening(ws: string, accountId: string, id: string, state: Opening["state"], reason = "") {
  const { items } = await readBank(ws, accountId);
  if (!items.some((o) => o.id === id)) throw new Error("That opening is no longer in the bank.");
  await writeBank(ws, accountId, items.map((o) => (o.id === id ? { ...o, state, ...(reason ? { reason: reason.slice(0, 160) } : {}) } : o)), false);
}

/** True when a line is mostly somebody's existing first words again. */
export function sameWords(line: string, said: string) {
  const words = (x: string) => x.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3);
  const a = words(line), b = new Set(words(said.slice(0, 160)));
  return a.length >= 3 && a.filter((w) => b.has(w)).length / a.length >= 0.7;
}

/** Picks out what the second reader kept. An unreadable answer keeps nothing but never throws. */
export function keptBy(raw: string, n: number): Set<number> | null {
  try {
    const k = (JSON.parse(raw) as { keep?: unknown }).keep;
    return Array.isArray(k) ? new Set(k.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < n)) : null;
  } catch { return null; }
}
/** A different reader, who did not write them and is not trying to be kind. */
async function secondReader(username: string, brain: unknown, lines: string[]): Promise<Set<number> | null> {
  if (!lines.length) return new Set();
  const raw = await generate(`You check first lines written for @${username} before a client sees them. Be strict: turning away half is normal.
THE BRAND: ${JSON.stringify(brain).slice(0, 3500)}
LINES:
${lines.map((l, i) => `${i}. ${l}`).join("\n")}
Throw a line out if any of these is true:
- It says something happened, was seen, was done or was spent, by the brand or anybody, and the brand's facts do not say so. "We saw a 72 year old woman today" and "How we ran ads for a vendor in Ikeja" are out unless the facts say it.
- It belongs to another kind of account. Ask: would this exact business post this? An awards body does not post a doctor's first day at work. A marketing agency does not explain how banks earn money.
- A customer of this brand would not see themselves, or something they want, in it.
- It promises what the brand does not sell, attacks somebody, or frightens people.
- The words are clumsy, or a Nigerian would not say them.
Reply with JSON only: {"keep":[the numbers of the lines worth posting, best first]}`, { json: true, fast: true, temperature: 0.1, timeoutMs: 20_000, deadlineMs: 30_000 }).catch(() => "");
  return keptBy(raw, lines.length);
}

/** Writes new openings for one client. Returns how many passed. */
export async function growBank(ws: string, accountId: string, want = DAILY): Promise<{ added: number; note?: string }> {
  const acc = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId: ws }, select: { id: true, username: true, name: true } });
  if (!acc) throw new Error("Client not found");
  const known = await brainOf(ws, accountId);
  if (!known) return { added: 0, note: "Fill in their brand first, so the openings sound like them." };
  const today = lagosToday(), bank = tidy((await readBank(ws, accountId)).items, today), live = bank.filter((o) => o.state === "live");
  const seen = new Set(bank.map((o) => o.proof?.url).filter(Boolean) as string[]);
  const [pile, e, settings, ours] = await Promise.all([candidates(ws, accountId, seen), gather(ws, accountId, today.slice(0, 7)), getSettings(ws, accountId), listFrameworks(ws)]);
  const refused = bank.filter((o) => o.state === "no").slice(0, 12), used = bank.filter((o) => o.state === "used").slice(0, 12);
  const raw = await generate(`You write the first line of posts for @${acc.username}${acc.name ? ` (${acc.name})` : ""}. Field: ${settings.niche || "see the brand"}.
THE BRAND: ${JSON.stringify(known.brain).slice(0, 4500)}
WHAT WE KNOW FROM THEIR PAGE:
${evidenceText(e)}
${ours.length ? `OUR OWN PATTERNS: ${ours.slice(0, 10).map((f) => `${f.name}: ${f.pattern}`).join(" | ").slice(0, 1800)}` : ""}
OPENINGS THAT BEAT THEIR CREATOR'S NORMAL (number, how far above normal, whose, the words):
${pile.map((r, i) => `${i}. ${Math.min(99, Math.round(r.multiple))}x | ${r.mine && r.source === "instagram" ? "same field" : r.niche || r.source} | "${r.said.replace(/\s+/g, " ").slice(0, 170)}"${r.on_screen ? ` (on screen: "${r.on_screen.slice(0, 80)}")` : ""}`).join("\n") || "none yet"}
${refused.length ? `THE TEAM TURNED THESE DOWN, so do not write anything like them: ${refused.map((o) => `"${o.line}"${o.reason ? ` (${o.reason})` : ""}`).join("; ")}` : ""}
${used.length ? `THE TEAM USED THESE, so this is their taste: ${used.map((o) => `"${o.line}"`).join("; ")}` : ""}
ALREADY IN THE BANK, do not repeat: ${live.map((o) => `"${o.line}"`).join("; ") || "none"}

Write ${want + 6} openings. First understand WHY an example stopped people (a gap, a mistake, a number, a familiar scene, a confession), then make that same pull happen inside this client's own world. Most examples will not suit this brand: skip them.
Every opening must pass all of these:
- It names something real from this client's world: a place, object, habit, fear, sentence or moment their customer would recognise. If a competitor in another city could post it unchanged, throw it away.
- It can be said aloud in one breath, 12 words or fewer, in plain Nigerian English. No slang the brand does not use.
- It makes the viewer need the next sentence, and the client could honestly deliver that next sentence.
- It is new. Never reword a line from their page: their best posts show the pull that works, not the words to reuse.
- It shows, it does not advertise. Weak: "Looking for a trusted mover in Lagos?" Strong: "The generator key is always in the last carton you open." Weak lines ask if somebody has a problem or say we are good. Strong lines put the customer inside a moment they know. At most one in four may be a question.
- No invented numbers, prices, results or quotes. Use [brackets] only for something the client knows and we do not.
- Spread them across finding new people (reach), earning belief (trust) and asking for business (buy), and use different types.
For each give: line; show (what the camera or design shows in the first second, filmable on a phone); type (one of ${JSON.stringify(HOOK_TYPES.map((t) => t.id))}); stage (reach, trust or buy); why (one plain sentence: what it does to this customer); from (the number of the example you learned from, or -1).
Reply with JSON only: {"openings":[{"line":string,"show":string,"type":string,"stage":string,"why":string,"from":number}]}`, { json: true, temperature: 0.9, fast: true, timeoutMs: 30_000, deadlineMs: 48_000 });
  let made: { line?: string; show?: string; type?: string; stage?: string; why?: string; from?: number }[] = [];
  try { made = (JSON.parse(raw) as { openings?: typeof made }).openings ?? []; } catch { throw new Error("The openings came back unreadable. Try again."); }
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  const have = new Set(bank.map((o) => key(o.line)));
  const facts = JSON.stringify(known.brain);
  const fresh: Opening[] = [];
  for (const [i, m] of made.entries()) {
    const line = cleanText(m.line, 160).replace(/^["“]|["”]$/g, "");
    if (!line || have.has(key(line)) || line.split(/\s+/).length > 16) continue;
    const nums = (line.replace(/\[[^\]]*\]/g, "").match(/\d[\d,]*/g) ?? []).filter((n) => Number(n.replace(/,/g, "")) > 10 && !facts.includes(n));
    if (nums.length) continue;
    if (pile.some((r) => r.mine && sameWords(line, r.said))) continue;
    have.add(key(line));
    const p = pile[Number(m.from)];
    const own = !!p && p.creator.endsWith("(ours)");
    fresh.push({
      id: `${Date.now().toString(36)}${i}`, line, show: cleanText(m.show, 240), type: HOOK_TYPES.some((t) => t.id === m.type) ? m.type! : "curiosity",
      stage: m.stage === "trust" || m.stage === "buy" ? m.stage : "reach", why: cleanText(m.why, 240), added: today, state: "live",
      proof: p ? { from: own ? "own" : p.source === "instagram" ? "rival" : "field", who: p.creator.replace(" (ours)", ""), url: p.url, said: p.said.replace(/\s+/g, " ").slice(0, 200), views: p.value, times: p.multiple } : null,
    });
  }
  // If the second reader could not answer, nothing unchecked is shown: it is simply tried again later.
  const good = await secondReader(acc.username, known.brain, fresh.map((o) => o.line));
  if (!good) return { added: 0, note: "We could not check the lines just now. Try again in a minute." };
  const passed = [...good].map((i) => fresh[i]).slice(0, want);
  fresh.length = 0; fresh.push(...passed);
  if (!fresh.length) return { added: 0, note: "Nothing good enough came back. Try again in a minute." };
  // Newest first, and never so many that nobody reads them.
  const keep = [...fresh, ...live].slice(0, LIVE_MAX);
  await writeBank(ws, accountId, [...keep, ...bank.filter((o) => o.state !== "live")], true);
  return { added: fresh.length };
}

/** Daily: a few new openings for every client with a brand, after watching a few of the videos they may learn from. */
export async function refreshOpenings() {
  const clients = await prisma.$queryRaw<{ workspace_id: string; instagram_account_id: string }[]>`SELECT v.workspace_id, v.instagram_account_id FROM growth.voices v JOIN public."InstagramAccount" a ON a.id=v.instagram_account_id`;
  for (const c of clients) await onceADay(`openings:${c.instagram_account_id}`, async () => {
    const unread = await prisma.$queryRaw<{ id: string; said: string; value: number; baseline: number; source: string }[]>`SELECT id::text, title AS said, value::float8 AS value, baseline::float8 AS baseline, source FROM growth.hook_proofs
      WHERE workspace_id=${c.workspace_id} AND instagram_account_id=${c.instagram_account_id} AND source='youtube' AND NOT analysed ORDER BY published_at DESC NULLS LAST LIMIT 30`;
    for (const p of unread.filter((x) => honest(x) && worthLearning(x.said)).slice(0, 2)) await analyseProof(c.workspace_id, p.id).catch(() => null);
    const first = !(await readBank(c.workspace_id, c.instagram_account_id)).items.length;
    const r = await growBank(c.workspace_id, c.instagram_account_id, first ? 12 : DAILY);
    if (!r.added) throw new Error(r.note ?? "no openings");
  });
}

/** One opening made from a competitor's post the team picked. */
export async function addOpening(ws: string, accountId: string, o: { line: string; show: string; type: string; stage: string; why: string; proof: Opening["proof"] }): Promise<Opening> {
  if (!o.line) throw new Error("Nothing good enough came back. Try again.");
  const today = lagosToday(), items = tidy((await readBank(ws, accountId)).items, today);
  const made: Opening = { ...o, id: `${Date.now().toString(36)}r`, type: HOOK_TYPES.some((t) => t.id === o.type) ? o.type : "curiosity", stage: o.stage === "trust" || o.stage === "buy" ? o.stage : "reach", added: today, state: "live" };
  await writeBank(ws, accountId, [made, ...items], false);
  return made;
}
