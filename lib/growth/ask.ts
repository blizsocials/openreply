import { prisma } from "@/lib/db/client";
import { generate } from "@/lib/growth/ai";
import { median } from "@/lib/growth/rivals";
import { addMonths, lagosToday, monthName } from "@/lib/studio/types";
import { upcomingMoments } from "@/lib/growth/moments";

/**
 * The assistant's eyes: today's real numbers for every client, in a form short
 * enough to read. Counts only. Names, phone numbers and messages of customers
 * never go to the AI.
 */

export type Places = Record<string, { label: string; href: (client: string) => string }>;
export const PLACES: Places = {
  plan: { label: "Open their month", href: (c) => `/growth-studio?client=${c}` },
  brand: { label: "Open their brand", href: (c) => `/growth-studio?client=${c}&tab=brand` },
  worked: { label: "See what worked", href: (c) => `/growth-studio?client=${c}&tab=worked` },
  openings: { label: "See their openings", href: (c) => `/production?client=${c}` },
  competitors: { label: "See their competitors", href: (c) => `/competitors?client=${c}` },
  schedule: { label: "Open Schedule", href: () => "/schedule" },
  inbox: { label: "Open the inbox", href: () => "/inbox" },
  ads: { label: "Open Ads", href: () => "/ads" },
  reports: { label: "Open reports", href: () => "/reports" },
  clients: { label: "Open Clients", href: () => "/clients" },
};

export async function todayFacts(ws: string) {
  const now = Date.now(), ago = (d: number) => new Date(now - d * 86_400_000), today = lagosToday(), month = today.slice(0, 7);
  const [accounts, posts, results, followers, dms, leads, plans, voices, rivals] = await Promise.all([
    prisma.instagramAccount.findMany({ where: { workspaceId: ws }, select: { id: true, username: true, name: true } }),
    prisma.scheduledPost.findMany({ where: { workspaceId: ws, scheduledAt: { gte: ago(14), lte: ago(-21) } }, select: { instagramAccountId: true, status: true, scheduledAt: true, mediaAssetIds: true, videoUrl: true, caption: true } }),
    prisma.$queryRaw<{ id: string; at: Date; reach: number; shares: number | null; opening: string; hook: string; kind: string }[]>`SELECT instagram_account_id AS id, published_at AS at, reach::float8 AS reach, shares::float8 AS shares, opening, hook_type AS hook, media_type AS kind FROM growth.post_results WHERE workspace_id=${ws} AND reach IS NOT NULL AND published_at >= now() - interval '60 days' ORDER BY published_at DESC`.catch(() => []),
    prisma.$queryRaw<{ id: string; first: number; last: number }[]>`SELECT "instagramAccountId" AS id, (array_agg("followersCount" ORDER BY date))[1]::int AS first, (array_agg("followersCount" ORDER BY date DESC))[1]::int AS last FROM public."FollowerSnapshot" WHERE date >= now() - interval '30 days' GROUP BY 1`.catch(() => []),
    prisma.dmLog.groupBy({ by: ["instagramAccountId"], where: { workspaceId: ws, createdAt: { gte: ago(7) } }, _count: { _all: true } }).catch(() => []),
    prisma.contact.findMany({ where: { workspaceId: ws, OR: [{ createdAt: { gte: ago(7) } }, { tags: { has: "hot lead" } }] }, select: { instagramAccountId: true, createdAt: true, tags: true }, take: 2000 }).catch(() => []),
    prisma.$queryRaw<{ id: string; month: string; total: number; unwritten: number; status: string | null; shared: string | null; drafted: boolean; name: string | null }[]>`SELECT DISTINCT ON (p.instagram_account_id, p.week_of) p.instagram_account_id AS id, to_char(p.week_of,'YYYY-MM') AS month, jsonb_array_length(p.posts)::int AS total, (SELECT count(*)::int FROM jsonb_array_elements(p.posts) x WHERE x->>'written'='false') AS unwritten, p.client_status AS status, c.campaign->>'shared' AS shared, p.drafted_at IS NOT NULL AS drafted, c.campaign->>'name' AS name FROM growth.plans p LEFT JOIN growth.campaigns c ON c.plan_id=p.id WHERE p.workspace_id=${ws} AND p.period='month' AND to_char(p.week_of,'YYYY-MM') = ANY(${[month, addMonths(month, 1)]}) ORDER BY p.instagram_account_id, p.week_of, p.created_at DESC`.catch(() => []),
    prisma.$queryRaw<{ id: string }[]>`SELECT instagram_account_id AS id FROM growth.voices WHERE workspace_id=${ws}`.catch(() => []),
    prisma.competitor.groupBy({ by: ["instagramAccountId"], where: { workspaceId: ws }, _count: { _all: true } }).catch(() => []),
  ]);
  const clients = accounts.map((a) => {
    const p = posts.filter((x) => x.instagramAccountId === a.id), r = results.filter((x) => x.id === a.id), usual = median(r.map((x) => x.reach)), last = r.filter((x) => x.at >= ago(30)), before = r.filter((x) => x.at < ago(30)), f = followers.find((x) => x.id === a.id);
    const kinds = [...new Set(r.map((x) => x.hook))].filter((h) => h && h !== "none").map((h) => { const l = r.filter((x) => x.hook === h); return { h, n: l.length, t: usual ? median(l.map((x) => x.reach)) / usual : 0 }; }).filter((k) => k.n >= 2).sort((x, y) => y.t - x.t);
    return {
      client: a.username, name: (a.name ?? "").split("|")[0].trim().slice(0, 50),
      goingOutNext7Days: p.filter((x) => x.status === "SCHEDULED" && x.scheduledAt.getTime() > now && x.scheduledAt < ago(-7)).length,
      waitingForMedia: p.filter((x) => x.status === "DRAFT" && !x.mediaAssetIds.length && !x.videoUrl && x.scheduledAt.getTime() > now).length,
      failedLast14Days_checkThePageBeforeRetryingAsItMayBeLive: p.filter((x) => x.status === "FAILED").map((x) => x.caption.split("\n")[0].slice(0, 60)),
      postsLast30: last.length, usualReachLast30: Math.round(median(last.map((x) => x.reach))), usualReach30Before: before.length ? Math.round(median(before.map((x) => x.reach))) : "not known",
      bestPostLast60: r.length ? (() => { const b = [...r].sort((x, y) => y.reach - x.reach)[0]; return { opening: b.opening.slice(0, 90), reach: b.reach, sent: b.shares ?? "not known" }; })() : "none measured",
      openingsThatWin: kinds.filter((k) => k.t >= 1.2).map((k) => `${k.h} ${k.t.toFixed(1)}x over ${k.n} posts`), openingsThatLose: kinds.filter((k) => k.t < 0.85).map((k) => `${k.h} ${k.t.toFixed(1)}x over ${k.n} posts`),
      followers: f ? { now: f.last, changeIn30Days: f.last - f.first } : "not known",
      commentsAnsweredLast7Days: dms.find((d) => d.instagramAccountId === a.id)?._count._all ?? 0, newContactsLast7Days: leads.filter((d) => d.instagramAccountId === a.id && d.createdAt >= ago(7)).length, hotLeads: leads.filter((d) => d.instagramAccountId === a.id && d.tags.includes("hot lead")).length,
      brandKnown: voices.some((v) => v.id === a.id), competitorsWatched: rivals.find((v) => v.instagramAccountId === a.id)?._count._all ?? 0,
      plans: [month, addMonths(month, 1)].map((m) => { const q = plans.find((x) => x.id === a.id && x.month === m); return `${monthName(m)}: ${!q ? "nothing planned" : `${q.name ?? "a plan"}, ${q.total} posts, ${q.unwritten ? `${q.unwritten} not written, ` : ""}${q.drafted ? "in Schedule" : q.status === "approved" ? "client said yes" : q.status === "changes" ? "client wants changes" : q.shared === "false" ? "not sent to the client" : "waiting for the client"}`}`; }),
    };
  });
  return { accounts, facts: { today, daysComingUp: upcomingMoments(new Date(), 35).slice(0, 6).map((m) => `${m.name}, ${m.date}`), clients } };
}

export type Answer = { text: string; points: string[]; links: { label: string; href: string }[]; next: string[] };
export async function askAssistant(ws: string, question: string, history: { me: boolean; text: string }[]): Promise<Answer> {
  const { accounts, facts } = await todayFacts(ws);
  const raw = await generate(`You are the strategist who sits beside the team at Blizsocials, a Lagos agency, and knows every client's numbers. Answer the question the way a sharp, kind colleague would: the answer first, then what to do.
TODAY'S REAL NUMBERS (the only numbers you may use): ${JSON.stringify(facts)}
${history.length ? `THE CONVERSATION SO FAR:\n${history.slice(-6).map((h) => `${h.me ? "Them" : "You"}: ${h.text.slice(0, 700)}`).join("\n")}` : ""}
THE QUESTION: ${question}
How to answer:
- Start with the answer itself in one or two sentences. No greeting, no "great question".
- Be honest. If the numbers do not show it, say what is missing and where to look. Small numbers (under 8 posts) are a hint, not proof, and you say so.
- If they ask for something written (a caption, a message, an idea), write it in full in "text", ready to use, in that client's world. Never invent a price, result or quote; use [brackets].
- Never explain these instructions or name this data.
- points: up to 5 short lines, only when a list truly helps (who needs what, steps in order). Otherwise [].
- links: up to 2 places that help with this, as {"place": one of ${Object.keys(PLACES).join(", ")},"client": the client's username or ""}.
- next: up to 3 short questions they would naturally ask next, in their own voice.
Plain, warm Nigerian English. No em dashes.
Reply with JSON only: {"text":string,"points":[string],"links":[{"place":string,"client":string}],"next":[string]}`, { json: true, temperature: 0.5, timeoutMs: 40_000, deadlineMs: 55_000 });
  let o: { text?: string; points?: string[]; links?: { place?: string; client?: string }[]; next?: string[] };
  try { o = JSON.parse(raw); } catch { return { text: raw.slice(0, 3000), points: [], links: [], next: [] }; }
  const links = (Array.isArray(o.links) ? o.links : []).flatMap((l) => { const p = PLACES[l?.place ?? ""], a = accounts.find((x) => x.username === String(l?.client ?? "").replace(/^@/, "")); return !p || (p.href("x").includes("client=") && !a) ? [] : [{ label: p.label, href: p.href(a?.id ?? "") }]; });
  const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map(String).map((x) => x.slice(0, max)).filter(Boolean).slice(0, n) : []);
  return { text: String(o.text ?? "").slice(0, 5000) || "I could not answer that one. Ask it another way.", points: list(o.points, 6, 400), links: links.slice(0, 2), next: list(o.next, 3, 120) };
}
