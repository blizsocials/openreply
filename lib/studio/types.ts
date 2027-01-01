import type { PlanPost } from "@/lib/growth/plan-drafts";
import type { Script } from "@/lib/growth/production";

/**
 * Content studio: what the screens, the planner and the API agree on.
 * Everything here is pure (no database, no AI), so it can be tested.
 */

export type Stage = "reach" | "trust" | "buy";
export const STAGES: { id: Stage; name: string; does: string }[] = [
  { id: "reach", name: "Find new people", does: "Posts strangers watch and send on" },
  { id: "trust", name: "Build trust", does: "Posts that make them believe you" },
  { id: "buy", name: "Bring enquiries", does: "Posts that ask for the next step" },
];
export const stageName = (s?: string) => STAGES.find((x) => x.id === s)?.name ?? "";

export const GOALS: { id: string; name: string; mix: [number, number, number]; ask: string }[] = [
  { id: "enquiries", name: "Get more enquiries", mix: [35, 35, 30], ask: "What should people ask about?" },
  { id: "launch", name: "Launch something", mix: [40, 25, 35], ask: "What is launching, and when?" },
  { id: "offer", name: "Sell an offer", mix: [30, 30, 40], ask: "What is the offer, and when does it end?" },
  { id: "grow", name: "Reach new people", mix: [60, 30, 10], ask: "Who do we want to reach?" },
  { id: "trust", name: "Earn trust", mix: [25, 60, 15], ask: "What do people doubt before they buy?" },
  { id: "event", name: "Fill an event", mix: [40, 25, 35], ask: "What is the event, where and when?" },
];
export const goalById = (id?: string) => GOALS.find((g) => g.id === id) ?? GOALS[0];

/** What the team can really make this month. A plan nobody can film is not a plan. */
export const MAKES: { id: string; name: string; rule: string }[] = [
  { id: "face", name: "Client talks on camera", rule: "the client can talk to camera" },
  { id: "phone", name: "Phone videos at their place", rule: "phone videos can be filmed at their business, with staff, products or customers who agree" },
  { id: "photos", name: "Real photos", rule: "real photos of their work, team or products" },
  { id: "design", name: "Designs only", rule: "designed carousels, graphics and text videos made at a desk" },
];

export type StudioPost = PlanPost & {
  /** One line from the strategist, before the post is written. */
  idea?: string;
  stage?: Stage;
  why?: string;
  sendTo?: string;
  hookType?: string;
  hooks?: string[];
  moment?: string;
  written?: boolean;
  /** Ticked on the shoot list. */
  filmed?: boolean;
  script?: Script;
  scriptScore?: number;
  /** growth.hook_drafts id, so results know which opening was used. */
  draftId?: string;
  /** The Schedule post made from it. */
  postId?: string;
};

export type Strategy = {
  kind?: "strategy";
  source: "strategist" | "ai";
  name: string;
  bigIdea: string;
  message?: string;
  audience: string;
  whyNow: string;
  goal?: string;
  learned?: string[];
  needs?: string[];
  kpis: { metric: string; target: string }[];
  weeks: { focus: string; posts?: unknown[] }[];
  pitch: string;
  watchOut: string[];
  makes?: string[];
  /** False until the team sends it. Older plans have no value and count as sent. */
  shared?: boolean;
  sharedAt?: string;
  preparedBy?: "studio";
};

export type Brain = {
  summary?: string; audience?: string; offers?: string[]; pillars?: string[]; tone?: string[]; dos?: string[]; donts?: string[]; phrases?: string[]; sampleCaption?: string;
  /** What keeps their customer up at night, in the customer's words. */
  problems?: string[];
  /** Why people hesitate before they pay. */
  objections?: string[];
  /** Only real, checked facts. The writer may use these and nothing else. */
  proof?: string[];
  /** What we can film or photograph. Ids from MAKES. */
  makes?: string[];
};

/** What the studio still needs to know before the writing can sound like this client. */
export const BRAIN_PARTS: { id: keyof Brain; label: string; gain: string }[] = [
  { id: "summary", label: "Who they are", gain: "so every post starts from the right business" },
  { id: "audience", label: "Who buys from them", gain: "so posts speak to one real person" },
  { id: "offers", label: "What they sell", gain: "so posts can ask for a sale" },
  { id: "problems", label: "What their customers struggle with", gain: "so openings name something people feel" },
  { id: "objections", label: "Why people hesitate", gain: "so posts answer the doubt before it is asked" },
  { id: "proof", label: "Real proof", gain: "so posts can use true numbers and stories" },
  { id: "tone", label: "How they sound", gain: "so nobody can tell we wrote it" },
  { id: "makes", label: "What we can film", gain: "so the plan can really be made" },
];
const filled = (v: unknown) => (Array.isArray(v) ? v.some((x) => String(x).trim()) : typeof v === "string" && v.trim().length > 0);
export function brainGaps(b: Brain | null | undefined) {
  const missing = BRAIN_PARTS.filter((p) => !filled(b?.[p.id]));
  return { missing, known: BRAIN_PARTS.length - missing.length, of: BRAIN_PARTS.length };
}

// ---------------------------------------------------------------------------
// Dates: the computer picks real days, never the AI.
// ---------------------------------------------------------------------------

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** Today in Lagos, "YYYY-MM-DD". */
export const lagosToday = (now = new Date()) => isoDay(new Date(now.getTime() + 3_600_000));
export const monthKeyOf = (day: string) => day.slice(0, 7);
export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export const monthName = (month: string, withYear = false) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
const plusDays = (day: string, n: number) => isoDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000));
/** Monday of the week a day falls in. */
export const mondayOf = (day: string) => plusDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/** Which weekdays to use (Monday is 0), spread out, for a given number of posts a week. */
const SPREAD: Record<number, number[]> = { 1: [2], 2: [1, 3], 3: [1, 3, 5], 4: [0, 2, 3, 5], 5: [0, 1, 2, 3, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

export type Slot = { date: string; time: string; week: number };
export type Times = { /** Hours that did best for this client, best first. */ hours: number[]; /** Weekdays that did best (Monday is 0). */ days: number[] };

/** Posting days for a month, from the day after tomorrow when the month has already started. */
export function monthSlots(month: string, perWeek: number, opts: { today?: string; times?: Times } = {}): Slot[] {
  const today = opts.today ?? lagosToday();
  const first = `${month}-01`, earliest = plusDays(today, 2);
  const start = first > earliest ? first : earliest;
  const n = Math.min(7, Math.max(1, Math.round(perWeek)));
  let days = SPREAD[n];
  // Make room for the client's best day when it is not already in the rhythm.
  const best = opts.times?.days[0];
  if (best !== undefined && n < 6 && !days.includes(best)) {
    // Slide the whole week along until it lands on that day, so the posts stay just as far apart.
    days = [1, 6, 2, 5, 3, 4].map((k) => days.map((d) => (d + k) % 7).sort((x, y) => x - y)).find((l) => l.includes(best)) ?? days;
  }
  const hours = opts.times?.hours.length ? opts.times.hours : [18, 12, 19];
  const out: Slot[] = [];
  const weeks: string[] = [];
  for (let d = start; monthKeyOf(d) === month; d = plusDays(d, 1)) {
    const wd = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
    if (!days.includes(wd)) continue;
    const mon = mondayOf(d);
    if (!weeks.includes(mon)) weeks.push(mon);
    out.push({ date: d, time: `${String(hours[out.length % hours.length]).padStart(2, "0")}:00`, week: weeks.indexOf(mon) });
  }
  return out;
}

/** Moves a slot onto a special day, if one is in the same week and nobody is there yet. */
export function slotForDay(slots: Slot[], index: number, day: string): Slot[] {
  const s = slots[index];
  if (!s || s.date === day) return slots;
  if (slots.some((x) => x.date === day) || monthKeyOf(day) !== monthKeyOf(s.date) || day < slots[0].date) return slots;
  return slots.map((x, i) => (i === index ? { ...x, date: day, week: slots.find((y) => mondayOf(y.date) === mondayOf(day))?.week ?? x.week } : x));
}

/** The weeks of a plan as the screen shows them, in order, each with the positions of its posts. */
export function planWeeks(posts: { date?: string; time?: string }[]): { start: string; end: string; posts: number[] }[] {
  const by = new Map<string, number[]>();
  posts.forEach((p, i) => { if (!p.date) return; const m = mondayOf(p.date); by.set(m, [...(by.get(m) ?? []), i]); });
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([start, ix]) => ({
    start, end: plusDays(start, 6),
    posts: ix.sort((a, b) => `${posts[a].date}${posts[a].time}`.localeCompare(`${posts[b].date}${posts[b].time}`)),
  }));
}

// ---------------------------------------------------------------------------
// Where a post has got to
// ---------------------------------------------------------------------------

export type Live = { status: string; permalink: string | null; thumb: string | null; reach: number | null; hasMedia: boolean; scheduledAt: string };
export type Step = "idea" | "written" | "changes" | "liked" | "schedule" | "ready" | "live" | "failed";
export const STEP_NAME: Record<Step, string> = { idea: "Idea", written: "Written", changes: "Client wants a change", liked: "Client likes it", schedule: "Needs its media", ready: "Scheduled", live: "Live", failed: "Did not go out" };

export function stepOf(p: StudioPost, live?: Live, feedback?: { reaction?: string }): Step {
  if (live) {
    if (live.status === "PUBLISHED") return "live";
    if (live.status === "FAILED") return "failed";
    if (live.status === "DRAFT") return live.hasMedia ? "written" : "schedule";
    return "ready";
  }
  if (feedback?.reaction === "change") return "changes";
  if (p.written === false) return "idea";
  return feedback?.reaction === "like" ? "liked" : "written";
}

// ---------------------------------------------------------------------------
// Checks a senior editor would make before anyone reads it
// ---------------------------------------------------------------------------

const TIRED = /\b(in today's (fast[- ]paced |digital )?world|unlock (the|your)|elevate your|take your \w+ to the next level|game[- ]?changer|look no further|dive in(to)?|are you tired of|say goodbye to|we've got you covered|revolutioni[sz]e|in the ever[- ]evolving|seamless(ly)?|stay tuned|happy new month)\b/i;
const numbersIn = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, ""));

/** What is wrong with a written post, in words the writer can act on. Empty means it can be shown. */
export function editorNotes(p: StudioPost, facts: string, others: string[] = []): string[] {
  const notes: string[] = [];
  const hook = (p.hook ?? "").trim(), body = `${hook}\n${p.caption ?? ""}`;
  if (!hook) notes.push("There is no opening line.");
  if (hook.split(/\s+/).length > 14) notes.push("The opening line is too long. Keep it to 12 words.");
  const tired = body.match(TIRED)?.[0];
  if (tired) notes.push(`"${tired}" is a tired phrase. Say it the way a person would.`);
  const allowed = new Set(numbersIn(`${facts} ${p.date ?? ""} ${p.time ?? ""}`));
  const made = [...new Set(numbersIn(body.replace(/\[[^\]]*\]/g, "")))].filter((n) => !allowed.has(n) && !(Number(n) <= 12 && Number.isInteger(Number(n))) && !/^20\d\d$/.test(n));
  if (made.length) notes.push(`${made.join(", ")} is not in the facts. Remove it or put a [bracket] for the client to fill.`);
  if (!(p.cta ?? "").trim()) notes.push("It does not ask for anything. End with one clear next step.");
  const same = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").slice(0, 3).join(" ");
  if (hook && others.some((o) => same(o) === same(hook))) notes.push("Another post this month opens the same way.");
  return notes;
}

/** A story about a real job needs a real job behind it. Said to the team, never to the AI. */
export const needsProof = (p: StudioPost) => /customer story|before and after/i.test(p.pillar ?? "");

/** Shares of a plan by what each post is for, as whole percentages. */
export function mixOf(posts: StudioPost[]): { id: Stage; name: string; count: number; pct: number }[] {
  const known = posts.filter((p) => p.stage);
  return STAGES.map((s) => { const count = known.filter((p) => p.stage === s.id).length; return { id: s.id, name: s.name, count, pct: known.length ? Math.round((count / known.length) * 100) : 0 }; });
}

/** The caption without the opening line, which is kept on its own and put back when the post is made. */
export function withoutHook(caption: string, hook: string) {
  const c = caption.trim(), h = hook.trim().replace(/[.!?]+$/, "");
  return h.length > 3 && c.toLowerCase().startsWith(h.toLowerCase()) ? c.slice(h.length).replace(/^[.!?"”\s]+/, "") || c : c;
}
export const cleanText = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s?[\u2014]\s?/g, ", ").replace(/\u2013/g, " to ").replace(/[ \t]+\n/g, "\n").trim().slice(0, max) : "");
export const cleanList = (v: unknown, each: number, max: number) => (Array.isArray(v) ? v.map((x) => cleanText(x, each)).filter(Boolean).slice(0, max) : []);
