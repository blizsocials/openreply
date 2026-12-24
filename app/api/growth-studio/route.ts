import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { aiReady, generate } from "@/lib/growth/ai";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { draftsFromPlan, nextMonthStart } from "@/lib/growth/plan-drafts";

export const dynamic = "force-dynamic";
// A month of posts takes the AI longer to write than a week.
export const maxDuration = 120;

/**
 * Growth Studio: a brand voice kept per client, a weekly content plan written in
 * that voice, and a listening digest of what people say in the client's comments.
 * Nothing here publishes: plans are drafts staff copy into Schedule with media.
 */

type Voice = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const json = (raw: string) => { try { return JSON.parse(raw); } catch { throw new Error("The AI answer was not usable. Try again."); } };

async function account(ws: string, id: string) {
  if (!id) return null;
  return prisma.instagramAccount.findFirst({ where: { id, workspaceId: ws }, select: { id: true, username: true, name: true } });
}
async function voiceOf(ws: string, id: string) {
  const [row] = await prisma.$queryRaw<{ profile: Voice; updated_at: Date }[]>`SELECT profile, updated_at FROM growth.voices WHERE workspace_id=${ws} AND instagram_account_id=${id}`;
  return row ?? null;
}
async function captions(id: string) {
  const posts = await prisma.scheduledPost.findMany({ where: { instagramAccountId: id, caption: { not: "" } }, orderBy: { scheduledAt: "desc" }, take: 25, select: { caption: true } });
  return posts.map((p: { caption: string }) => p.caption.slice(0, 600));
}

export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const id = req.nextUrl.searchParams.get("client") ?? "";
    const acc = await account(ws, id);
    if (!acc) return ok({ voice: null, plans: [], aiReady: aiReady() });
    const voice = await voiceOf(ws, acc.id);
    const plans = await prisma.$queryRaw<{ id: string; week_of: Date; brief: string; posts: unknown; created_at: Date }[]>`
      SELECT id, week_of, brief, posts, created_at, period, client_status, client_note, decided_at, drafted_at, post_feedback FROM growth.plans WHERE workspace_id=${ws} AND instagram_account_id=${acc.id} ORDER BY created_at DESC LIMIT 6`;
    return ok({ voice, plans, aiReady: aiReady() });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return bad("Expected JSON");
    const acc = await account(ws, text(body.client, 40));
    if (!acc) return bad("Choose a client first.");
    const action = text(body.action, 20);

    if (action === "saveVoice") {
      const p = body.profile;
      if (!p || typeof p !== "object" || Array.isArray(p) || JSON.stringify(p).length > 12000) return bad("Brand voice is too long.");
      await prisma.$executeRaw`INSERT INTO growth.voices(workspace_id,instagram_account_id,profile,updated_at) VALUES(${ws},${acc.id},${JSON.stringify(p)}::jsonb,now())
        ON CONFLICT (workspace_id,instagram_account_id) DO UPDATE SET profile=EXCLUDED.profile, updated_at=now()`;
      return ok({ saved: true });
    }
    if (!aiReady()) return bad("Add GEMINI_API_KEY in Vercel to use Growth Studio's AI.", 503);

    if (action === "learn") {
      const notes = text(body.notes, 1500);
      const past = await captions(acc.id);
      if (!past.length && !notes) return bad("No captions yet for this client. Write a few lines about the business in the notes box, then try again.");
      const raw = await generate(`Build the brand voice profile for the Instagram account @${acc.username}${acc.name ? " (" + acc.name + ")" : ""}, a client of a Lagos social media agency.
Staff notes about the business: ${notes || "none"}
Their recent captions, newest first:
${past.map((c: string, i: number) => `${i + 1}. ${c}`).join("\n") || "none"}
Only describe what the captions and notes support; never invent prices, awards or facts.
Reply with JSON only: {"summary":string (2 sentences: who they are and what they sell),"audience":string,"offers":[string],"pillars":[string] (3 to 5 content pillars),"tone":[string] (3 to 5 words),"dos":[string],"donts":[string],"phrases":[string] (words or phrases they actually use),"sampleCaption":string}`, { json: true, temperature: 0.4, timeoutMs: 45000 });
      const profile = json(raw);
      await prisma.$executeRaw`INSERT INTO growth.voices(workspace_id,instagram_account_id,profile,updated_at) VALUES(${ws},${acc.id},${JSON.stringify(profile)}::jsonb,now())
        ON CONFLICT (workspace_id,instagram_account_id) DO UPDATE SET profile=EXCLUDED.profile, updated_at=now()`;
      return ok({ voice: { profile, updated_at: new Date() } });
    }

    if (action === "plan") {
      const voice = await voiceOf(ws, acc.id);
      if (!voice) return bad("Set up this client's brand voice first, so the plan sounds like them.");
      const brief = text(body.brief, 2000);
      const period = body.period === "month" ? "month" : "week";
      if (period === "week") {
        const start = new Date();
        start.setDate(start.getDate() + ((8 - start.getDay()) % 7 || 7));
        const weekOf = start.toISOString().slice(0, 10);
        const raw = await generate(`Plan next week's Instagram content (Monday ${weekOf} to Sunday) for @${acc.username}.
Brand voice: ${JSON.stringify(voice.profile)}
What is happening this week (from staff): ${brief || "nothing special, keep the usual rhythm"}
Rules: 7 posts, one a day. Mix formats (at least 2 reels, 1 carousel). Every post maps to one of their pillars, opens with a scroll-stopping hook in the first line, sounds exactly like the brand voice, ends with one clear call to action, and never invents prices, discounts, testimonials or facts not in the voice or brief. Best posting times for a Lagos audience.
Reply with JSON only: {"posts":[{"day":"Monday","date":"YYYY-MM-DD","time":"HH:MM","pillar":string,"format":"Reel"|"Carousel"|"Photo"|"Story","hook":string,"caption":string,"visual":string (what to shoot or design),"hashtags":[string],"cta":string,"goal":string}]}`, { json: true, temperature: 0.85, timeoutMs: 55000 });
        const posts = json(raw)?.posts;
        if (!Array.isArray(posts) || !posts.length) return bad("The AI plan was empty. Try again.");
        const [plan] = await prisma.$queryRaw<{ id: string }[]>`INSERT INTO growth.plans(workspace_id,instagram_account_id,week_of,brief,posts,period) VALUES(${ws},${acc.id},${weekOf}::date,${brief},${JSON.stringify(posts.slice(0, 7))}::jsonb,'week') RETURNING id`;
        return ok({ id: plan.id, weekOf, period, posts: posts.slice(0, 7) });
      }
      // A month: next calendar month, at the rhythm the team chose.
      const perWeek = Math.min(7, Math.max(2, Math.round(Number(body.perWeek) || 4)));
      const monthOf = nextMonthStart();
      const first = new Date(`${monthOf}T00:00:00Z`);
      const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
      const days = last.getUTCDate();
      const total = Math.min(31, Math.round((perWeek * days) / 7));
      const monthName = first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
      const raw = await generate(`Plan ${monthName}'s Instagram content (${monthOf} to ${last.toISOString().slice(0, 10)}) for @${acc.username}.
Brand voice: ${JSON.stringify(voice.profile)}
What is happening this month (from staff): ${brief || "nothing special, keep the usual rhythm"}
Rules: exactly ${total} posts, about ${perWeek} a week, spread evenly across the month (no two on the same day). Mix formats across every week (reels, carousels, photos). Rotate through their pillars so each week covers several. Every post opens with a scroll-stopping hook in the first line, sounds exactly like the brand voice, ends with one clear call to action, and never invents prices, discounts, testimonials or facts not in the voice or brief. Plan around public holidays and paydays in Nigeria where they fit. Best posting times for a Lagos audience. Keep each caption under 900 characters.
Reply with JSON only: {"posts":[{"day":"Monday","date":"YYYY-MM-DD","time":"HH:MM","pillar":string,"format":"Reel"|"Carousel"|"Photo"|"Story","hook":string,"caption":string,"visual":string (what to shoot or design),"hashtags":[string],"cta":string,"goal":string}]}`, { json: true, temperature: 0.8, timeoutMs: 100000, deadlineMs: 110000 });
      const posts = (json(raw)?.posts ?? []) as Array<{ date?: string }>;
      const inMonth = Array.isArray(posts) ? posts.filter((p) => typeof p?.date === "string" && p.date.slice(0, 7) === monthOf.slice(0, 7)).slice(0, 31) : [];
      if (!inMonth.length) return bad("The AI plan was empty. Try again.");
      inMonth.sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const [plan] = await prisma.$queryRaw<{ id: string }[]>`INSERT INTO growth.plans(workspace_id,instagram_account_id,week_of,brief,posts,period) VALUES(${ws},${acc.id},${monthOf}::date,${brief},${JSON.stringify(inMonth)}::jsonb,'month') RETURNING id`;
      return ok({ id: plan.id, weekOf: monthOf, period, posts: inMonth });
    }

    if (action === "toSchedule") {
      // For clients who approve outside the portal (on WhatsApp or a call):
      // the team adds the plan's posts to Schedule as drafts themselves.
      const planId = text(body.planId, 40);
      if (!/^[0-9a-f-]{36}$/i.test(planId)) return bad("Choose a plan.");
      const [row] = await prisma.$queryRaw<{ client_status: string | null }[]>`SELECT client_status FROM growth.plans WHERE id=${planId}::uuid AND workspace_id=${ws} AND instagram_account_id=${acc.id}`;
      if (!row) return bad("That plan is no longer available.");
      const r = await draftsFromPlan(ws, planId, { approved: body.approved === true || row.client_status === "approved" });
      if (r.already) return bad("This plan is already in Schedule.");
      return ok(r);
    }

    if (action === "listen") {
      const since = new Date(Date.now() - 14 * 86400000);
      const comments = await prisma.dmLog.findMany({ where: { workspaceId: ws, instagramAccountId: acc.id, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: 150, select: { commentText: true, commenterName: true } });
      if (!comments.length) return ok({ digest: null, count: 0 });
      const raw = await generate(`These are the last 14 days of Instagram comments on @${acc.username}'s posts that reached our automations (${comments.length} comments). Summarise what the audience is saying for the agency team.
${comments.map((c: { commentText: string }) => `- ${c.commentText.slice(0, 280)}`).join("\n")}
Reply with JSON only: {"mood":"positive"|"mixed"|"negative","themes":[{"theme":string,"count":number}],"questions":[string] (real questions people keep asking, which deserve a post or FAQ),"complaints":[string],"buyingSignals":[string] (comments showing purchase intent, quoted briefly),"contentIdeas":[string] (3 posts to make from this)}`, { json: true, temperature: 0.3, timeoutMs: 45000 });
      return ok({ digest: json(raw), count: comments.length });
    }
    return bad("Unknown action");
  });
}
