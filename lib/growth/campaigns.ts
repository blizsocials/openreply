import { prisma } from "@/lib/db/client";
import { generate } from "./ai";
import type { PlanPost } from "./plan-drafts";

/**
 * Monthly campaign ideas per client (Content studio, Campaigns). Every idea
 * costs the client nothing and is built from tools Blizsocials already runs:
 * Rewards pages, comment to DM keywords with Mercy, collabs, trial reels, the
 * client portal, email and WhatsApp. Strategist picks (written by hand) come
 * first; the AI suggests the rest. A chosen campaign becomes that month's
 * content plan, which then flows into Schedule as drafts like any plan.
 */

/** The Rewards page a campaign needs, in the shape the Rewards builder accepts. */
export type RewardsSetup = {
  type: "Waitlist" | "Event" | "Offer" | "Spin wheel" | "Mystery box" | "Quiz" | "Reward menu" | "Feedback" | "Referral" | "Loyalty" | "Advocates";
  title: string;
  copy: string;
  days: number;
  reward?: string;
  question?: string;
  options?: string[];
  answers?: string[];
  fields?: string[];
  collect?: ("name" | "phone" | "company")[];
};

export type Campaign = {
  source: "strategist" | "ai";
  name: string;
  bigIdea: string;
  whyNow: string;
  audience: string;
  freeForClient: string;
  mechanics: string[];
  tools: { tool: string; setup: string }[];
  kpis: { metric: string; target: string }[];
  weeks: { focus: string; posts: PlanPost[] }[];
  pitch: string;
  watchOut: string[];
  /** The Rewards page to create for it, if it uses one. */
  rewards?: RewardsSetup;
  /** Set once the Rewards draft has been created. */
  rewardsCampaignId?: string;
};

export const CAMPAIGN_STATUSES = ["suggested", "chosen", "running", "done", "dropped"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Moments a Nigerian (and UK) audience is already thinking about, by month. */
const MOMENTS: Record<number, string> = {
  1: "New year planning and resolutions, schools resume for second term, \"January is long\" (money is tight after December), businesses set yearly goals.",
  2: "Valentine's Day (14 Feb) gifting and dining, Black History Month in the US, love and appreciation themes.",
  3: "International Women's Day (8 Mar), Mothering Sunday (UK date, also widely marked in Nigeria), end of first quarter, Easter may fall in late March or April.",
  4: "Easter (check the date), schools on break, Ramadan or Eid may fall around here (check the date), second quarter planning.",
  5: "Workers' Day (1 May), Children's Day (27 May), Democracy Day lead up, mid year sales.",
  6: "Democracy Day (12 June), Father's Day (third Sunday), half year review, schools' third term exams.",
  7: "Mid year, back to basics, summer holiday plans for diaspora audiences, end of school year.",
  8: "Long school holiday, summer coaching and camps, back to school preparation late in the month.",
  9: "Back to school (new session), September reset, third quarter push.",
  10: "Independence Day (1 Oct), Breast Cancer Awareness Month, Halloween for international audiences.",
  11: "Black Friday and Cyber Monday, end of year planning, Detty December lead up.",
  12: "Christmas, Detty December, end of year giving, reviews of the year, New Year's Eve.",
};

const TOOLKIT = `THE FREE TOOLKIT (build every campaign only from these; never suggest paid tools or ad spend)
- Rewards pages: Waitlist, Event, Offer, Spin wheel, Mystery box, Quiz (one question, each answer gives its own result), Reward menu, Feedback, Referral, Loyalty (stamps), Advocates. They collect name, phone and business details.
- Comment to DM: a keyword under a post (e.g. comment GUIDE) sends a link or resource by DM automatically, and Mercy, the AI sales assistant, follows up.
- Collabs: one post published on up to 3 accounts at once (the client and partners, creators or their own customers), so every audience sees it.
- Trial reels: a Reel shown to non-followers first, to test hooks before sharing the winner with followers.
- Client portal and approvals, email campaigns and WhatsApp broadcasts to opted-in contacts, UGC creator calls and ambassador tracking links, competitor watch and the trending now list.`;

/** What the AI is asked to write: one call, three campaigns. */
export function campaignPrompt(args: { username: string; name?: string | null; monthLabel: string; month: number; voice: unknown; brief: string; working: string }): string {
  return `You are a social media strategist with 20 years' experience running organic campaigns for brands in Lagos, Nigeria, and the UK. Plan THREE different campaigns for @${args.username}${args.name ? ` (${args.name})` : ""} for ${args.monthLabel}.

THE GOAL
Lift sends per reach, watch time and real conversations, not vanity likes. Instagram ranks first on watch time, likes per reach and sends per reach, and sends matter most for reaching people who do not follow the account yet.

THE RULES
- Every campaign costs the client ₦0. Our cost may only be our team's time or one in-house studio session.
- Never invent prices, results, awards, partners, quotes, dates or facts about the business. Use [square brackets] for anything the team must fill in.
- Give people a reason to SEND each post to a specific person ("send this to a friend who...").
- Build from the toolkit below, and name the exact settings for each tool.
- Each campaign runs 4 weeks with 3 posts a week (12 posts), each with a date in ${args.monthLabel}, a Lagos time, a pillar, a format (Reel, Carousel, Photo or Story), a hook as the first line, a short caption in the brand voice, what to shoot or design, 3 hashtags, a call to action and the goal of the post.
- No em dashes or en dashes anywhere. Warm, human Nigerian English.

${TOOLKIT}

MOMENTS THIS MONTH: ${MOMENTS[args.month] ?? "none"}
BRAND VOICE: ${JSON.stringify(args.voice ?? {}).slice(0, 4000)}
WHAT IS WORKING ON THEIR PAGE: ${args.working || "not enough data yet"}
NOTES FROM THE TEAM: ${args.brief || "none"}

Reply with JSON only:
{"campaigns":[{"name":string,"bigIdea":string (2 to 3 sentences),"whyNow":string,"audience":string,"freeForClient":string,"mechanics":[string] (4 to 7 steps),"tools":[{"tool":string,"setup":string}],"kpis":[{"metric":string,"target":string}] (3 to 5, with sends per reach first),"weeks":[{"focus":string,"posts":[{"date":"YYYY-MM-DD","time":"HH:MM","pillar":string,"format":string,"hook":string,"caption":string,"visual":string,"hashtags":[string],"cta":string,"goal":string}]}] (exactly 4 weeks),"pitch":string (a WhatsApp message to the client offering the campaign, warm and short),"watchOut":[string],"rewards":null or {"type":one of Waitlist|Event|Offer|Spin wheel|Mystery box|Quiz|Reward menu|Feedback|Referral|Loyalty|Advocates,"title":string (max 60 chars),"copy":string (max 220 chars, what the customer does and gets),"days":number (how long it runs),"reward":string (required for Offer, Feedback, Referral, Loyalty, Advocates),"question":string (Quiz only),"options":[string] (2 to 6, for Spin wheel, Mystery box, Quiz, Reward menu),"answers":[string] (Quiz only: the result shown for each option, same order, all different),"fields":[string] (up to 2 extra questions)}}]}`;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u2013\u2014]/g, ",").trim().slice(0, max) : "");
const arr = <T,>(v: unknown, map: (x: unknown) => T | null, max: number): T[] => (Array.isArray(v) ? v.map(map).filter((x): x is T => x !== null).slice(0, max) : []);

/** Turn an AI answer into safe campaigns; posts outside the month are dropped. */
export function normaliseCampaigns(raw: unknown, monthKey: string): Campaign[] {
  const list = (raw as { campaigns?: unknown })?.campaigns;
  return arr(list, (c) => {
    const o = (c ?? {}) as Record<string, unknown>;
    const name = str(o.name, 80);
    if (!name) return null;
    const weeks = arr(o.weeks, (w) => {
      const wo = (w ?? {}) as Record<string, unknown>;
      const posts = arr(wo.posts, (p) => {
        const po = (p ?? {}) as Record<string, unknown>;
        const date = str(po.date, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 7) !== monthKey) return null;
        return {
          date, time: /^\d{1,2}:\d{2}$/.test(str(po.time, 5)) ? str(po.time, 5) : "12:00", pillar: str(po.pillar, 40), format: str(po.format, 20) || "Reel",
          hook: str(po.hook, 200), caption: str(po.caption, 1500), visual: str(po.visual, 400),
          hashtags: arr(po.hashtags, (h) => str(h, 40).replace(/^#/, "") || null, 5), cta: str(po.cta, 120), goal: str(po.goal, 120),
        } satisfies PlanPost;
      }, 7);
      return posts.length ? { focus: str(wo.focus, 160), posts } : null;
    }, 5);
    if (!weeks.length) return null;
    return {
      source: "ai",
      name,
      bigIdea: str(o.bigIdea, 800), whyNow: str(o.whyNow, 500), audience: str(o.audience, 300), freeForClient: str(o.freeForClient, 300),
      mechanics: arr(o.mechanics, (m) => str(m, 400) || null, 8),
      tools: arr(o.tools, (t) => { const to = (t ?? {}) as Record<string, unknown>; return str(to.tool, 60) ? { tool: str(to.tool, 60), setup: str(to.setup, 400) } : null; }, 6),
      kpis: arr(o.kpis, (k) => { const ko = (k ?? {}) as Record<string, unknown>; return str(ko.metric, 80) ? { metric: str(ko.metric, 80), target: str(ko.target, 80) } : null; }, 6),
      weeks,
      pitch: str(o.pitch, 800),
      watchOut: arr(o.watchOut, (m) => str(m, 300) || null, 5),
      ...(rewardsFrom(o.rewards) ? { rewards: rewardsFrom(o.rewards)! } : {}),
    } satisfies Campaign;
  }, 3);
}

const REWARD_TYPES = ["Waitlist", "Event", "Offer", "Spin wheel", "Mystery box", "Quiz", "Reward menu", "Feedback", "Referral", "Loyalty", "Advocates"] as const;

/** A Rewards setup from the AI, or null when it is missing or unusable. */
export function rewardsFrom(v: unknown): RewardsSetup | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const type = REWARD_TYPES.find((t) => t === o.type);
  const title = str(o.title, 60), copy = str(o.copy, 220);
  if (!type || !title || !copy) return null;
  const days = Math.min(90, Math.max(1, Math.round(Number(o.days) || 30)));
  const list = (x: unknown, max: number) => arr(x, (y) => str(y, 160) || null, max);
  return {
    type, title, copy, days,
    ...(str(o.reward, 160) ? { reward: str(o.reward, 160) } : {}),
    ...(str(o.question, 200) ? { question: str(o.question, 200) } : {}),
    ...(list(o.options, 6).length ? { options: list(o.options, 6) } : {}),
    ...(list(o.answers, 6).length ? { answers: list(o.answers, 6) } : {}),
    ...(arr(o.fields, (y) => str(y, 60) || null, 2).length ? { fields: arr(o.fields, (y) => str(y, 60) || null, 2) } : {}),
    collect: ["name", "phone", "company"],
  };
}

/** All posts of a campaign, in date order, as one content plan. */
export function campaignPosts(c: Campaign): PlanPost[] {
  return c.weeks.flatMap((w) => w.posts).filter((p) => p.date).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time).localeCompare(String(b.time)));
}

export function monthLabel(monthKey: string) {
  return new Date(`${monthKey}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Ask the AI for this month's three campaign ideas and keep them. */
export async function suggestCampaigns(ws: string, acc: { id: string; username: string; name?: string | null }, monthKey: string, brief = "", opts: { bulk?: boolean } = {}): Promise<number> {
  const [voice] = await prisma.$queryRaw<{ profile: unknown }[]>`SELECT profile FROM growth.voices WHERE workspace_id=${ws} AND instagram_account_id=${acc.id}`;
  const working = await whatsWorking(acc.id);
  const raw = await generate(
    campaignPrompt({ username: acc.username, name: acc.name, monthLabel: monthLabel(monthKey), month: Number(monthKey.slice(5, 7)), voice: voice?.profile, brief, working }),
    { json: true, temperature: 0.8, timeoutMs: 90000, deadlineMs: 110000, bulk: opts.bulk }
  );
  let parsed: unknown;
  try { parsed = JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim()); } catch { throw new Error("The campaign ideas came back unreadable. Try again."); }
  const ideas = normaliseCampaigns(parsed, monthKey);
  if (!ideas.length) throw new Error("No usable campaign ideas came back. Try again, or add a note for the AI.");
  for (const c of ideas) {
    await prisma.$executeRaw`INSERT INTO growth.campaigns(workspace_id,instagram_account_id,month,status,campaign) VALUES(${ws},${acc.id},${`${monthKey}-01`}::date,'suggested',${JSON.stringify(c)}::jsonb)`;
  }
  return ideas.length;
}

/** A short line on what has worked on this account lately (real results only). */
async function whatsWorking(accountId: string): Promise<string> {
  const rows = await prisma.$queryRaw<{ kind: string; reach: number; sends: number; n: number }[]>`
    SELECT CASE WHEN hook_type <> '' THEN media_type || ' with a ' || hook_type || ' hook' ELSE media_type END AS kind,
      AVG(reach)::float8 AS reach, (SUM(COALESCE(shares,0))::float8 * 1000 / NULLIF(SUM(reach),0))::float8 AS sends, COUNT(*)::int AS n
    FROM growth.post_results
    WHERE instagram_account_id=${accountId} AND reach IS NOT NULL AND published_at > now() - interval '90 days'
    GROUP BY 1 HAVING COUNT(*) >= 2 ORDER BY 2 DESC LIMIT 6`.catch(() => [] as { kind: string; reach: number; sends: number; n: number }[]);
  if (!rows.length) return "";
  return rows.map((r) => `${r.kind || "post"}: ${Math.round(r.reach)} accounts reached on average, ${(r.sends ?? 0).toFixed(1)} sends per 1,000 reached (${r.n} posts)`).join("; ");
}

/** The month after Lagos's current month, "YYYY-MM". */
export function nextMonthKey(now = new Date()): string {
  const l = new Date(now.getTime() + 3600_000);
  const d = new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth() + 1, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * Hourly: from the 20th of each month, make sure every client with a brand
 * voice has campaign ideas waiting for next month (one client per run, so the
 * free AI tier is never flooded).
 */
export async function refreshMonthlyCampaigns(now = new Date()): Promise<number> {
  const lagosDay = new Date(now.getTime() + 3600_000).getUTCDate();
  if (lagosDay < 20) return 0;
  const monthKey = nextMonthKey(now);
  const [due] = await prisma.$queryRaw<{ workspace_id: string; id: string; username: string; name: string | null }[]>`
    SELECT v.workspace_id, a.id, a.username, a.name FROM growth.voices v JOIN public."InstagramAccount" a ON a.id = v.instagram_account_id
    WHERE NOT EXISTS (SELECT 1 FROM growth.campaigns c WHERE c.instagram_account_id = a.id AND c.month = ${`${monthKey}-01`}::date AND COALESCE(c.campaign->>'kind','') <> 'strategy')
    ORDER BY v.updated_at DESC LIMIT 1`;
  if (!due) return 0;
  await suggestCampaigns(due.workspace_id, due, monthKey, "", { bulk: false }).catch(async () => {
    // Remember the attempt so one failing client never blocks the others.
    await prisma.$executeRaw`INSERT INTO growth.campaigns(workspace_id,instagram_account_id,month,status,campaign) VALUES(${due.workspace_id},${due.id},${`${monthKey}-01`}::date,'dropped',${JSON.stringify({ source: "ai", name: "Could not generate", weeks: [] })}::jsonb)`;
  });
  return 1;
}
