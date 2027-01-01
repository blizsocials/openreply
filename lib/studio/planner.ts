import { prisma } from "@/lib/db/client";
import { generate } from "@/lib/growth/ai";
import { picksFor } from "@/lib/growth/campaign-picks";
import { onceADay } from "@/lib/growth/once";
import { HOOK_TYPES, USE_CASES } from "@/lib/growth/production";
import { brainOf, evidenceText, gather, type Evidence } from "./evidence";
import { readBank } from "./openings";
import { addMonths, cleanList, cleanText, editorNotes, goalById, lagosToday, MAKES, monthName, monthSlots, slotForDay, type Brain, type Slot, type Stage, type Strategy, type StudioPost, withoutHook } from "./types";

/**
 * The month planner works the way a strategist does. First it decides: one
 * goal, one idea, what each week is for and one job for every post. Only then
 * is each week written, in the client's voice, and every post is read back
 * against the facts before anybody sees it. Dates come from the calendar and
 * the client's own best times, never from the AI.
 */

export type PlanAsk = { goal: string; notes: string; perWeek: number; makes: string[] };
type Acc = { id: string; username: string; name: string | null };
const FORMATS = ["Reel", "Carousel", "Photo", "Story"];
const readJson = <T,>(raw: string): T => { try { return JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim()) as T; } catch { throw new Error("The answer came back unreadable. Try again."); } };
/** Reads the posts out of an answer. One broken post must not cost us the others, so each is also tried on its own. */
export function postsIn(raw: string): Written[] {
  try { const o = JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim()) as { posts?: Written[] } | Written[]; const list = Array.isArray(o) ? o : o.posts; if (Array.isArray(list)) return list; } catch { /* read them one by one below */ }
  const found: Written[] = [];
  const from = raw.indexOf("[") + 1;
  let depth = 0, start = -1, quoted = false;
  for (let i = from; i < raw.length; i++) {
    const c = raw[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === "{") { if (!depth++) start = i; }
    else if (c === "}" && depth && !--depth) { try { found.push(JSON.parse(raw.slice(start, i + 1)) as Written); } catch { /* this one is lost */ } }
  }
  return found;
}
/** Asks for posts and, if the answer is unusable, asks once more. */
async function askPosts(prompt: string, opts: Parameters<typeof generate>[1]): Promise<Written[]> {
  const first = postsIn(await generate(prompt, opts));
  return first.length ? first : postsIn(await generate(prompt, { ...opts, fast: true, temperature: 0.6 }));
}
const factsOf = (b: Brain, notes: string) => [b.proof, b.offers, b.summary, b.sampleCaption, notes].flat().filter(Boolean).join("\n");

const CRAFT = `HOW WE WORK
- People scroll past brands and stop for themselves. Start from a moment in the customer's day, not from the business.
- A post earns reach when somebody sends it to one particular person, so know who that person is before writing.
- Trust comes before asking. Ask plainly, once, and only where the post has earned it.
- One idea in a post. If it needs "and", it is two posts.
- Say true things. No invented numbers, prices, results, awards, quotes, customers or dates. If only the client knows it, put it in [square brackets].
- Never describe a job, customer or event as if it happened unless it is in the facts. A before and after, a customer story or a past job is a frame for the client's own: write [customer's area], [what they said], [the real photo] where the truth goes.
- Nobody opens with a greeting, the brand's name, "Did you know" or the day of the week.
- Plain, warm Nigerian English. No em dashes. No slang unless the brand uses it. Never "no wahala".`;

/** Step one: the thinking. Returns the strategy and one brief for every posting day. */
export async function decideMonth(acc: Acc, month: string, ask: PlanAsk, brain: Brain, e: Evidence, slots: Slot[], liked: string[]): Promise<{ strategy: Strategy; slots: Slot[]; posts: StudioPost[] }> {
  const goal = goalById(ask.goal), makes = MAKES.filter((m) => (ask.makes.length ? ask.makes : brain.makes ?? []).includes(m.id));
  const weeks = [...new Set(slots.map((s) => s.week))];
  const raw = await generate(`You are the senior strategist at a Lagos agency, planning ${monthName(month, true)} for @${acc.username}${acc.name ? ` (${acc.name})` : ""}. The team will make exactly what you decide and the client will read it, so it has to be right for this business and no other.

THE BRAND: ${JSON.stringify(brain).slice(0, 5500)}
WHAT WE KNOW FROM THEIR PAGE:
${evidenceText(e)}
WHAT THE TEAM TOLD US ABOUT THIS MONTH: ${ask.notes || "nothing special is happening"}
THE ONE GOAL: ${goal.name}. Aim for about ${goal.mix[0]}% of posts to find new people (reach), ${goal.mix[1]}% to build trust (trust), ${goal.mix[2]}% to bring enquiries (buy).
WHAT WE CAN REALLY MAKE: ${makes.length ? makes.map((m) => m.rule).join("; ") : "designed carousels and graphics, and simple phone videos"}. Never plan anything outside this.
DAYS THEIR PEOPLE WILL BE THINKING ABOUT (use one only if it truly belongs to this business, otherwise ignore it): ${e.moments.map((m) => `${m.id} = ${m.name}, ${m.date}`).join("; ") || "none"}
${liked.length ? `OPENINGS THE TEAM LIKES FOR THEM: ${liked.slice(0, 10).map((l) => `"${l}"`).join("; ")}` : ""}
POST SHAPES YOU CAN USE: ${USE_CASES.map((u) => u.name).join(", ")}.

${CRAFT}

POSTING DAYS (number, date, week):
${slots.map((s, i) => `${i}: ${new Date(`${s.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}, week ${s.week + 1}`).join("\n")}

Decide the month:
- name: what we call this month's idea, 2 to 5 words, something the client would repeat. Not a slogan.
- bigIdea: 2 sentences. The belief we want to change or the feeling we want to own, and how the month does it.
- message: the one sentence people should remember by the end.
- audience: one real person we are talking to, in one sentence, with their situation.
- whyNow: one sentence on why this is right for this month.
- learned: 2 or 3 short sentences on what their own numbers told you and what you did about it. Use only the numbers above. If there are none, say what this month will find out.
- weeks: exactly ${weeks.length}, each with focus: what that week moves forward, in under 12 words. The weeks must build on each other.
- posts: exactly one for every posting day number. For each: day (the number), stage (reach, trust or buy), format (Reel, Carousel, Photo or Story), shape (from the list), idea (one specific sentence: the scene, the point and what makes it theirs), moment (the day's id, or ""). No two posts may make the same point. Vary formats and shapes.
- needs: up to 4 things only the client can give us for this month (a photo, a price, a name, permission), each as a short request.
- kpis: 3 measures with a target. Base targets on the usual reach above; if there is none, write "set after week one".
- watchOut: up to 2 risks for the team.
- pitch: a short, warm WhatsApp message to the client introducing the month, under 60 words, no greeting card language.
Reply with JSON only: {"name":string,"bigIdea":string,"message":string,"audience":string,"whyNow":string,"learned":[string],"weeks":[{"focus":string}],"posts":[{"day":number,"stage":string,"format":string,"shape":string,"idea":string,"moment":string}],"needs":[string],"kpis":[{"metric":string,"target":string}],"watchOut":[string],"pitch":string}`, { json: true, temperature: 0.85, timeoutMs: 70_000, deadlineMs: 100_000 });
  const o = readJson<Record<string, unknown>>(raw);
  const briefs = (Array.isArray(o.posts) ? o.posts : []) as Record<string, unknown>[];
  if (briefs.length < Math.ceil(slots.length * 0.6)) throw new Error("The plan came back half finished. Try again.");
  let placed = slots;
  const posts: StudioPost[] = [];
  for (const [i] of slots.entries()) {
    const b = briefs.find((x) => Number(x.day) === i) ?? briefs[i];
    const idea = cleanText(b?.idea, 400);
    if (!idea) continue;
    const m = e.moments.find((x) => x.id === b?.moment);
    if (m) placed = slotForDay(placed, i, m.date);
    const stage = (["reach", "trust", "buy"] as Stage[]).find((s) => s === b?.stage) ?? "trust";
    posts.push({ date: placed[i].date, time: placed[i].time, format: FORMATS.find((f) => f === b?.format) ?? "Carousel", stage, pillar: cleanText(b?.shape, 40), idea, hook: "", caption: "", written: false, ...(m ? { moment: m.name } : {}) });
  }
  if (!posts.length) throw new Error("The plan came back empty. Try again.");
  const strategy: Strategy = {
    kind: "strategy", source: "ai", shared: false, goal: goal.id, makes: ask.makes,
    name: cleanText(o.name, 80) || monthName(month), bigIdea: cleanText(o.bigIdea, 800), message: cleanText(o.message, 240), audience: cleanText(o.audience, 300), whyNow: cleanText(o.whyNow, 400),
    learned: cleanList(o.learned, 300, 3), needs: cleanList(o.needs, 200, 4), watchOut: cleanList(o.watchOut, 300, 2), pitch: cleanText(o.pitch, 700),
    kpis: (Array.isArray(o.kpis) ? (o.kpis as Record<string, unknown>[]) : []).map((k) => ({ metric: cleanText(k?.metric, 80), target: cleanText(String(k?.target ?? ""), 80) })).filter((k) => k.metric).slice(0, 4),
    weeks: weeks.map((_, i) => ({ focus: cleanText((o.weeks as Record<string, unknown>[] | undefined)?.[i]?.focus, 160) })),
  };
  return { strategy, slots: placed, posts };
}

type Written = { n?: number; hook?: string; caption?: string; visual?: string; hashtags?: string[]; cta?: string; goal?: string; why?: string; sendTo?: string; hookType?: string; hooks?: string[] };
function finish(p: StudioPost, w: Written): StudioPost {
  // A line somebody picked from the bank is kept word for word.
  const hook = p.written === false && p.hook ? p.hook : cleanText(w.hook, 200).replace(/^["“]|["”]$/g, "");
  return {
    ...p, written: true,
    hook, caption: withoutHook(cleanText(w.caption, 1500), hook), visual: cleanText(w.visual, 600), cta: cleanText(w.cta, 160), goal: cleanText(w.goal, 160),
    hashtags: cleanList(w.hashtags, 40, 5).map((h) => h.replace(/^#/, "").replace(/\s+/g, "")), why: cleanText(w.why, 300), sendTo: cleanText(w.sendTo, 160),
    hookType: HOOK_TYPES.some((t) => t.id === w.hookType) ? w.hookType : undefined,
    hooks: cleanList(w.hooks, 200, 3),
  };
}
const SHAPE = `{"n":number,"hook":string,"caption":string,"visual":string,"hashtags":[string],"cta":string,"goal":string,"why":string,"sendTo":string,"hookType":string,"hooks":[string,string,string]}`;
const ASKS = `For each post write:
- hook: the first line, 12 words or fewer. It names something this customer recognises and makes the next line necessary.
- caption: carries on from the hook without repeating it. Short connected paragraphs (60 to 130 words) that keep the promise of the hook, then the one next step. Sounds like a person from this business talking.
- visual: for a Reel, what to film shot by shot (3 to 5 shots, phone only, with the words on screen for the first shot). For a Carousel, what each slide says (5 to 8 slides, first slide is the hook). For a Photo, the exact photo. For a Story, the frames and the sticker.
- cta: the one thing to do next, in a few words.
- goal: the number this post is meant to move.
- why: one plain sentence to the team on why this will work on this customer.
- sendTo: the person somebody would send this to.
- hookType: one of ${JSON.stringify(HOOK_TYPES.map((t) => t.id))}.
- hooks: three other openings for the same post, each pulling in a different way.
- hashtags: 3, specific to the place or the trade. Never #love, #instagood or #explore.`;

/** Step two: writes a few posts from their briefs, reads them back, and fixes what an editor would send back. */
export async function writePosts(acc: Acc, brain: Brain, e: Evidence, strategy: Strategy | null, notes: string, posts: StudioPost[], which: number[], extra = ""): Promise<Map<number, StudioPost>> {
  const todo = which.filter((i) => posts[i]), facts = factsOf(brain, notes);
  const brief = (i: number) => { const p = posts[i]; return `n ${i}. ${p.date}, ${p.format}, for ${p.stage === "reach" ? "finding new people" : p.stage === "buy" ? "bringing enquiries" : "building trust"}${p.pillar ? `, shape: ${p.pillar} (${USE_CASES.find((u) => u.name === p.pillar)?.structure ?? ""})` : ""}${p.moment ? `, for ${p.moment}` : ""}. ${p.idea || p.hook}`; };
  const base = `You are the head writer at a Lagos agency, writing for @${acc.username}${acc.name ? ` (${acc.name})` : ""}.
THE BRAND: ${JSON.stringify(brain).slice(0, 5000)}
THE MONTH: ${strategy ? `${strategy.name}. ${strategy.bigIdea} What people should remember: ${strategy.message ?? ""} We are talking to: ${strategy.audience}` : "one-off posts"}
TRUE FACTS YOU MAY USE (nothing else may appear as a number, price, result or quote): ${facts.slice(0, 2500) || "none given"}
WHAT WORKS ON THEIR PAGE: ${e.wins.map((w) => w.name).join(", ") || "not known yet"}. ${e.best.length ? `Their own best openings: ${e.best.map((b) => `"${b.opening}"`).join("; ")}.` : ""}
${e.questions.length ? `Real things people ask them: ${e.questions.slice(0, 5).map((q) => `"${q}"`).join("; ")}` : ""}

${CRAFT}`;
  const out = new Map<number, StudioPost>();
  const got = await askPosts(`${base}

THE POSTS TO WRITE
${todo.map(brief).join("\n")}
${extra ? `\nWHAT WE WERE ASKED TO CHANGE: ${extra}` : ""}
OTHER POSTS THIS MONTH, so you do not repeat them: ${posts.filter((_, i) => !todo.includes(i)).map((p) => p.hook || p.idea).filter(Boolean).map((x) => `"${String(x).slice(0, 90)}"`).join("; ") || "none"}

${ASKS}
Reply with JSON only: {"posts":[${SHAPE}]}`, { json: true, temperature: 0.9, ...(todo.length > 1 ? { fast: true } : {}), timeoutMs: 50_000, deadlineMs: 75_000 });
  for (const [at, i] of todo.entries()) { const w = got.find((x) => Number(x.n) === i) ?? (got.length === todo.length ? got[at] : undefined); if (w?.hook && w.caption) out.set(i, finish(posts[i], w)); }
  if (!out.size) throw new Error("The writing came back empty. Try again.");
  // The editor's read: rules first, then one rewrite of only what failed.
  const sent: { i: number; notes: string[] }[] = [];
  for (const [i, p] of out) { const n = editorNotes(p, facts, [...posts.filter((_, j) => j !== i).map((x) => x.hook ?? ""), ...[...out].filter(([j]) => j !== i).map(([, x]) => x.hook ?? "")].filter(Boolean)); if (n.length) sent.push({ i, notes: n }); }
  if (sent.length) {
    try {
      const fixed = postsIn(await generate(`${base}

The editor sent these posts back. Fix exactly what is listed and keep everything else that already works.
${sent.map((s) => `n ${s.i}: ${JSON.stringify({ hook: out.get(s.i)!.hook, caption: out.get(s.i)!.caption, visual: out.get(s.i)!.visual, cta: out.get(s.i)!.cta })}\nEditor: ${s.notes.join(" ")}`).join("\n")}

${ASKS}
Reply with JSON only: {"posts":[${SHAPE}]}`, { json: true, temperature: 0.6, fast: true, timeoutMs: 30_000, deadlineMs: 32_000 }));
      for (const s of sent) {
        const w = fixed.find((x) => Number(x.n) === s.i) ?? (fixed.length === sent.length ? fixed[sent.indexOf(s)] : undefined);
        if (!w?.hook || !w.caption) continue;
        const better = finish(posts[s.i], w);
        if (editorNotes(better, facts).length <= s.notes.length) out.set(s.i, better);
      }
    } catch { /* the first version stands; its notes show on the post */ }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Keeping it
// ---------------------------------------------------------------------------

/** Writes one post back without touching the others, so several weeks can be written at once. */
export const savePost = (ws: string, planId: string, index: number, post: StudioPost) =>
  prisma.$executeRaw`UPDATE growth.plans SET posts=jsonb_set(posts, ARRAY[${String(index)}]::text[], ${JSON.stringify(post)}::jsonb) WHERE id=${planId}::uuid AND workspace_id=${ws} AND jsonb_array_length(posts) > ${index}`;

export async function createMonth(ws: string, acc: Acc, month: string, ask: PlanAsk, by?: "studio"): Promise<{ planId: string }> {
  const known = await brainOf(ws, acc.id);
  if (!known) throw new Error("Fill in their brand first, so the month sounds like them.");
  const e = await gather(ws, acc.id, month);
  const slots = monthSlots(month, ask.perWeek, { times: e.times });
  if (!slots.length) throw new Error("This month is almost over. Plan the next one.");
  const liked = (await readBank(ws, acc.id).catch(() => ({ items: [] }))).items.filter((o) => o.state !== "no").map((o) => o.line);
  const { strategy, posts } = await decideMonth(acc, month, ask, known.brain, e, slots, liked);
  if (by) strategy.preparedBy = by;
  const [plan] = await prisma.$queryRaw<{ id: string }[]>`INSERT INTO growth.plans(workspace_id,instagram_account_id,week_of,brief,posts,period) VALUES(${ws},${acc.id},${`${month}-01`}::date,${ask.notes.slice(0, 2000)},${JSON.stringify(posts)}::jsonb,'month') RETURNING id::text`;
  await prisma.$executeRaw`INSERT INTO growth.campaigns(workspace_id,instagram_account_id,month,status,campaign,plan_id) VALUES(${ws},${acc.id},${`${month}-01`}::date,'chosen',${JSON.stringify(strategy)}::jsonb,${plan.id}::uuid)`;
  return { planId: plan.id };
}

export async function readPlan(ws: string, accountId: string, planId: string) {
  const [row] = await prisma.$queryRaw<{ id: string; week_of: Date; brief: string; posts: StudioPost[]; campaign: Strategy | null }[]>`SELECT p.id::text, p.week_of, p.brief, p.posts, c.campaign FROM growth.plans p LEFT JOIN LATERAL (SELECT campaign FROM growth.campaigns WHERE plan_id=p.id LIMIT 1) c ON true WHERE p.id=${planId}::uuid AND p.workspace_id=${ws} AND p.instagram_account_id=${accountId}`;
  return row ?? null;
}

/** Writes the posts at these positions and saves each one. Used for a week, or for one post with a note. */
export async function writeInto(ws: string, acc: Acc, planId: string, which: number[], extra = ""): Promise<number> {
  const [plan, known] = await Promise.all([readPlan(ws, acc.id, planId), brainOf(ws, acc.id)]);
  if (!plan) throw new Error("That plan is no longer here.");
  const e = await gather(ws, acc.id, plan.week_of.toISOString().slice(0, 7));
  const made = await writePosts(acc, known?.brain ?? {}, e, plan.campaign, plan.brief, plan.posts, which, extra);
  for (const [i, p] of made) await savePost(ws, planId, i, p);
  return made.size;
}

/**
 * Hourly, one client at a time: nobody should open the studio to an empty
 * month. From the 22nd next month is prepared; in the first week, a month that
 * was missed is. It stays private until the team sends it.
 */
export async function prepareMonths(now = new Date()): Promise<number> {
  const day = lagosToday(now), d = Number(day.slice(8)), month = d >= 22 ? addMonths(day.slice(0, 7), 1) : d <= 7 ? day.slice(0, 7) : "";
  if (!month) return 0;
  const waiting = await prisma.$queryRaw<{ workspace_id: string; id: string; username: string; name: string | null; profile: Brain }[]>`
    SELECT v.workspace_id, a.id, a.username, a.name, v.profile FROM growth.voices v JOIN public."InstagramAccount" a ON a.id=v.instagram_account_id
    WHERE NOT EXISTS (SELECT 1 FROM growth.plans p WHERE p.instagram_account_id=a.id AND p.period='month' AND p.week_of=${`${month}-01`}::date)
      AND NOT EXISTS (SELECT 1 FROM growth.campaigns c WHERE c.instagram_account_id=a.id AND c.month=${`${month}-01`}::date AND c.campaign->>'name'='Studio could not prepare')
    ORDER BY v.updated_at DESC LIMIT 20`;
  // One written by hand for this client and month is better than one from the AI, and it is already on the page.
  for (const due of waiting.filter((w) => !picksFor(w, month).length)) {
  const acc = { id: due.id, username: due.username, name: due.name };
  const ran = await onceADay(`month:${due.id}:${month}`, async () => {
    const { planId } = await createMonth(due.workspace_id, acc, month, { goal: "enquiries", notes: "", perWeek: 3, makes: due.profile?.makes ?? [] }, "studio");
    const plan = await readPlan(due.workspace_id, due.id, planId);
    const all = plan?.posts.map((_, i) => i) ?? [];
    for (let i = 0; i < all.length; i += 4) await writeInto(due.workspace_id, acc, planId, all.slice(i, i + 4)).catch(() => 0);
  });
  if (ran) return 1;
  }
  return 0;
}
