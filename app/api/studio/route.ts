import { adaptProven, bankView, mark } from "@/lib/studio/bank";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { aiReady, generate } from "@/lib/growth/ai";
import { picksFor } from "@/lib/growth/campaign-picks";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { draftOne, draftsFromPlan } from "@/lib/growth/plan-drafts";
import { addManualProof, saveDraft, saveSettings, writeScript, getSettings, type Hook } from "@/lib/growth/production";
import { ownWinnersText, pullResults, resultsSummary } from "@/lib/growth/results";
import { brainOf, gather } from "@/lib/studio/evidence";
import { growBank, markOpening, readBank, type Opening } from "@/lib/studio/openings";
import { createMonth, readPlan, savePost, writeInto } from "@/lib/studio/planner";
import { addMonths, brainGaps, cleanList, cleanText, GOALS, lagosToday, MAKES, type Brain, type Live, type Strategy, type StudioPost } from "@/lib/studio/types";

export const dynamic = "force-dynamic";
// Deciding a month takes the AI up to a minute and a half.
export const maxDuration = 120;

/** Content studio: every client's month at a glance, one client's month in full, and everything that changes it. */

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isMonth = (m: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const isId = (x: string) => /^[0-9a-f-]{36}$/i.test(x);
type PlanRow = { id: string; account: string; month: Date; posts: StudioPost[]; brief: string; created_at: Date; client_status: "approved" | "changes" | null; client_note: string | null; drafted_at: Date | null; post_feedback: Record<string, { reaction: string; note?: string }> | null; campaign: Strategy | null; period: string };

/** The newest plan for each client that covers a month. */
const plansFor = (ws: string, months: string[], account?: string) => prisma.$queryRaw<PlanRow[]>`
  SELECT DISTINCT ON (p.instagram_account_id, date_trunc('month', p.week_of)) p.id::text, p.instagram_account_id AS account, date_trunc('month', p.week_of)::date AS month, p.posts, p.brief, p.created_at, p.client_status, p.client_note, p.drafted_at, p.post_feedback, p.period, c.campaign
  FROM growth.plans p LEFT JOIN LATERAL (SELECT campaign FROM growth.campaigns WHERE plan_id=p.id LIMIT 1) c ON true
  WHERE p.workspace_id=${ws} AND (${account ?? ""}='' OR p.instagram_account_id=${account ?? ""}) AND p.period='month' AND to_char(p.week_of,'YYYY-MM') = ANY(${months})
  ORDER BY p.instagram_account_id, date_trunc('month', p.week_of), p.created_at DESC`;

/** What became of the Schedule posts a plan turned into. */
async function liveOf(ws: string, ids: string[]): Promise<Record<string, Live>> {
  if (!ids.length) return {};
  const posts = await prisma.scheduledPost.findMany({ where: { workspaceId: ws, id: { in: ids } }, select: { id: true, status: true, permalink: true, mediaAssetIds: true, coverAssetId: true, videoUrl: true, scheduledAt: true, publishedMediaId: true } });
  const media = posts.map((p) => p.publishedMediaId).filter((x): x is string => !!x);
  const reach = media.length ? await prisma.$queryRaw<{ media_id: string; reach: number | null }[]>`SELECT media_id, reach::float8 AS reach FROM growth.post_results WHERE workspace_id=${ws} AND media_id = ANY(${media})`.catch(() => []) : [];
  const by = new Map(reach.map((r) => [r.media_id, r.reach]));
  return Object.fromEntries(posts.map((p) => { const t = p.coverAssetId ?? p.mediaAssetIds[0]; return [p.id, { status: p.status, permalink: p.permalink, thumb: t ? `/api/media/${t}` : null, reach: p.publishedMediaId ? by.get(p.publishedMediaId) ?? null : null, hasMedia: p.mediaAssetIds.length > 0 || !!p.videoUrl, scheduledAt: p.scheduledAt.toISOString() }]; }));
}

/** The name the team uses for a client, not the sentence in their Instagram bio. */
async function namesOf(ws: string): Promise<(a: { id: string; username: string; name: string | null }) => string> {
  const [links, portals] = await Promise.all([
    prisma.socialConnection.findMany({ where: { workspaceId: ws, instagramAccountId: { not: null } }, select: { instagramAccountId: true, clientName: true } }),
    prisma.portalLink.findMany({ where: { workspaceId: ws }, select: { instagramAccountId: true, clientName: true } }),
  ]);
  const by = new Map<string, string>();
  for (const l of [...portals, ...links]) if (l.instagramAccountId && l.clientName && !/[|\u2022]/.test(l.clientName) && l.clientName.length <= 40) by.set(l.instagramAccountId, l.clientName);
  return (a) => by.get(a.id) ?? ((a.name ?? "").split(/[|\u2022]| - /)[0].trim().slice(0, 40) || a.username);
}

async function everyone(ws: string, month: string) {
  const week = new Date(Date.now() + 7 * 86_400_000);
  const [nameOf, accounts, voices, plans, soon, banks, wins] = await Promise.all([
    namesOf(ws),
    prisma.instagramAccount.findMany({ where: { workspaceId: ws }, orderBy: { connectedAt: "desc" }, select: { id: true, username: true, name: true } }),
    prisma.$queryRaw<{ id: string; profile: Brain }[]>`SELECT instagram_account_id AS id, profile FROM growth.voices WHERE workspace_id=${ws}`,
    plansFor(ws, [month]),
    prisma.scheduledPost.groupBy({ by: ["instagramAccountId"], where: { workspaceId: ws, status: "SCHEDULED", scheduledAt: { gte: new Date(), lte: week } }, _count: { _all: true } }),
    prisma.$queryRaw<{ id: string; hooks: Opening[] }[]>`SELECT DISTINCT ON (instagram_account_id) instagram_account_id AS id, hooks FROM growth.hook_runs WHERE workspace_id=${ws} AND use_case='bank' ORDER BY instagram_account_id, created_at DESC`,
    prisma.$queryRaw<{ id: string; reach: number; posts: number }[]>`SELECT instagram_account_id AS id, percentile_cont(0.5) WITHIN GROUP (ORDER BY reach)::float8 AS reach, count(*)::int AS posts FROM growth.post_results WHERE workspace_id=${ws} AND reach > 0 AND published_at >= now() - interval '60 days' GROUP BY 1`.catch(() => []),
  ]);
  const live = await liveOf(ws, plans.flatMap((p) => p.posts.map((x) => x.postId).filter((x): x is string => !!x)));
  const today = lagosToday();
  return ok({
    month, aiReady: aiReady(), today,
    clients: accounts.map((a) => {
      const p = plans.find((x) => x.account === a.id), brain = voices.find((v) => v.id === a.id)?.profile, gaps = brainGaps(brain);
      const feedback = Object.values(p?.post_feedback ?? {});
      return {
        id: a.id, username: a.username, name: a.name, label: nameOf(a), brain: { known: gaps.known, of: gaps.of, set: !!brain },
        next7: soon.find((s) => s.instagramAccountId === a.id)?._count._all ?? 0,
        openings: (banks.find((b) => b.id === a.id)?.hooks ?? []).filter((o) => o.state === "live").length,
        usual: Math.round(wins.find((w) => w.id === a.id)?.reach ?? 0),
        pick: picksFor(a, month).length > 0,
        plan: p ? {
          id: p.id, name: p.campaign?.name ?? "", total: p.posts.length, written: p.posts.filter((x) => x.written !== false).length, shared: p.campaign?.shared !== false, status: p.client_status, notes: feedback.filter((f) => f.reaction === "change").length, drafted: !!p.drafted_at || p.posts.some((x) => x.postId),
          prepared: p.campaign?.preparedBy === "studio",
          days: p.posts.map((x) => { const l = x.postId ? live[x.postId] : undefined; return { d: x.date ?? "", s: l?.status === "PUBLISHED" ? "live" : l && l.status !== "DRAFT" ? "ready" : l ? (l.hasMedia ? "ready" : "media") : x.written === false ? "idea" : "written" }; }),
        } : null,
      };
    }),
  });
}

export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const q = req.nextUrl.searchParams, id = q.get("client") ?? "", view = q.get("view") ?? "month";
    const month = isMonth(q.get("month") ?? "") ? q.get("month")! : lagosToday().slice(0, 7);
    if (!id) return everyone(ws, month);
    const acc = await prisma.instagramAccount.findFirst({ where: { id, workspaceId: ws }, select: { id: true, username: true, name: true } });
    if (!acc) return bad("Choose a client.", 404);
    if (view === "evidence") return ok(await gather(ws, acc.id, month));
    if (view === "openings") {
      const [bank, drafts, settings] = await Promise.all([
        readBank(ws, acc.id),
        prisma.$queryRaw<{ id: string; topic: string; score: number; created_at: Date; said: string; beats: number; used: boolean }[]>`SELECT id::text, topic, score, created_at, hook->>'spoken' AS said, coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(script->'beats')='array' THEN script->'beats' END),0)::int AS beats, scheduled_post_id IS NOT NULL AS used FROM growth.hook_drafts WHERE workspace_id=${ws} AND instagram_account_id=${acc.id} ORDER BY created_at DESC LIMIT 20`,
        getSettings(ws, acc.id),
      ]);
      const [fed] = await prisma.$queryRaw<{ at: Date | null; n: number }[]>`SELECT max(created_at) AS at, count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS n FROM growth.hook_proofs WHERE workspace_id=${ws}`;
      return ok({ items: bank.items.filter((o) => o.state !== "no"), refused: bank.items.filter((o) => o.state === "no").length, updatedAt: bank.updatedAt, drafts, niche: settings, fed: { at: fed?.at ?? null, week: fed?.n ?? 0 } });
    }
    if (view === "bank") return ok(await bankView(ws, acc));
    if (view === "results") return ok(await resultsSummary(ws, acc.id));
    const [nameOf, known, [plan], link, ideas] = await Promise.all([
      namesOf(ws), brainOf(ws, acc.id), plansFor(ws, [month], acc.id),
      prisma.portalLink.findFirst({ where: { workspaceId: ws, instagramAccountId: acc.id }, select: { token: true, enabled: true } }),
      prisma.$queryRaw<{ id: string; name: string; idea: string }[]>`SELECT id::text, campaign->>'name' AS name, campaign->>'bigIdea' AS idea FROM growth.campaigns WHERE workspace_id=${ws} AND instagram_account_id=${acc.id} AND month=${`${month}-01`}::date AND pick_key IS NULL AND plan_id IS NULL AND status='suggested' AND COALESCE(campaign->>'kind','')<>'strategy' ORDER BY created_at DESC LIMIT 6`,
    ]);
    return ok({
      client: { ...acc, label: nameOf(acc) }, month, brain: known?.brain ?? null, brainAt: known?.updatedAt ?? null, aiReady: aiReady(),
      plan: plan ? { id: plan.id, brief: plan.brief, posts: plan.posts, strategy: plan.campaign, createdAt: plan.created_at, status: plan.client_status, note: plan.client_note, drafted: !!plan.drafted_at, feedback: plan.post_feedback ?? {} } : null,
      live: plan ? await liveOf(ws, plan.posts.map((p) => p.postId).filter((x): x is string => !!x)) : {},
      portal: link?.enabled ? link.token : null,
      campaigns: [...picksFor(acc, month).map((p) => ({ key: p.key, name: p.campaign.name, idea: p.campaign.bigIdea, pick: true })), ...ideas.map((i) => ({ id: i.id, name: i.name, idea: i.idea, pick: false }))],
    });
  });
}

const EDITABLE = ["date", "time", "format", "hook", "caption", "visual", "cta", "stage", "hashtags", "filmed", "hooks", "idea"] as const;

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) return bad("Nothing was sent.");
    const acc = await prisma.instagramAccount.findFirst({ where: { id: text(b.client, 40), workspaceId: ws }, select: { id: true, username: true, name: true } });
    if (!acc) return bad("Choose a client first.");
    const action = text(b.action, 30), planId = text(b.planId, 40), index = Math.round(Number(b.index));
    const needsPlan = ["write", "save", "add", "remove", "script", "send", "schedule", "approve", "fix"].includes(action);
    if (needsPlan && !isId(planId)) return bad("Choose a plan.");
    if (["create", "write", "script", "grow", "learn", "listen", "fix"].includes(action) && !aiReady()) return bad("The AI is not switched on. Tell Diana.", 503);

    switch (action) {
      case "create": {
        const month = text(b.month, 7);
        if (!isMonth(month) || month < lagosToday().slice(0, 7) || month > addMonths(lagosToday().slice(0, 7), 3)) return bad("Choose this month or one of the next three.");
        const makes = (Array.isArray(b.makes) ? b.makes : []).map(String).filter((m) => MAKES.some((x) => x.id === m));
        const r = await createMonth(ws, acc, month, { goal: GOALS.some((g) => g.id === b.goal) ? String(b.goal) : "enquiries", notes: text(b.notes, 1900), perWeek: Math.min(7, Math.max(1, Math.round(Number(b.perWeek) || 3))), makes });
        // What we can film rarely changes, so it is kept with the brand.
        if (makes.length) await prisma.$executeRaw`UPDATE growth.voices SET profile=jsonb_set(profile,'{makes}',${JSON.stringify(makes)}::jsonb) WHERE workspace_id=${ws} AND instagram_account_id=${acc.id}`;
        return ok(r);
      }
      case "write": {
        const which = (Array.isArray(b.which) ? b.which : []).map((x) => Math.round(Number(x))).filter((x) => x >= 0).slice(0, 6);
        if (!which.length) return bad("Choose what to write.");
        return ok({ written: await writeInto(ws, acc, planId, which, text(b.note, 500)) });
      }
      case "fix": {
        // Everything the client asked to change, each with its own note.
        const [row] = await prisma.$queryRaw<{ post_feedback: Record<string, { reaction: string; note?: string }> | null; client_note: string | null }[]>`SELECT post_feedback, client_note FROM growth.plans WHERE id=${planId}::uuid AND workspace_id=${ws}`;
        const plan = await readPlan(ws, acc.id, planId);
        if (!row || !plan) return bad("That plan is no longer here.");
        const asked = Object.entries(row.post_feedback ?? {}).filter(([i, f]) => f.reaction === "change" && plan.posts[Number(i)] && !plan.posts[Number(i)].postId).slice(0, 8);
        if (!asked.length) return bad("The client has not pointed at a particular post. Read their note and change the posts it is about.");
        const note = `The client's own words. ${asked.map(([i, f]) => `On post n ${i}: "${f.note ?? ""}"`).join(" ")}${row.client_note ? ` About the whole plan: "${row.client_note}"` : ""}`;
        const n = await writeInto(ws, acc, planId, asked.map(([i]) => Number(i)), note.slice(0, 1800));
        return ok({ written: n });
      }
      case "save": {
        const plan = await readPlan(ws, acc.id, planId), p = plan?.posts[index];
        if (!p) return bad("That post is no longer in the plan.");
        const ch = (b.post ?? {}) as Record<string, unknown>, next: Record<string, unknown> = { ...p };
        for (const k of EDITABLE) if (k in ch) next[k] = k === "hashtags" || k === "hooks" ? cleanList(ch[k], k === "hooks" ? 200 : 40, 8) : k === "filmed" ? !!ch[k] : cleanText(ch[k], k === "caption" ? 2100 : k === "visual" ? 1500 : 300);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(next.date)) || !/^\d{1,2}:\d{2}$/.test(String(next.time))) return bad("Choose a day and a time.");
        if (("hook" in ch || "caption" in ch) && (next.hook || next.caption)) next.written = true;
        await savePost(ws, planId, index, next as StudioPost);
        return ok({ post: next });
      }
      case "add": {
        const date = text(b.date, 10), said = cleanText(b.hook, 200);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < lagosToday()) return bad("Choose a day that has not passed.");
        const post: StudioPost = { date, time: /^\d{1,2}:\d{2}$/.test(text(b.time, 5)) ? text(b.time, 5) : "18:00", format: text(b.format, 20) || "Reel", stage: b.stage === "trust" || b.stage === "buy" ? b.stage : "reach", pillar: "", idea: cleanText(b.idea, 400) || said, hook: said, caption: "", written: false };
        const [r] = await prisma.$queryRaw<{ n: number }[]>`UPDATE growth.plans SET posts = posts || ${JSON.stringify([post])}::jsonb WHERE id=${planId}::uuid AND workspace_id=${ws} AND instagram_account_id=${acc.id} AND jsonb_array_length(posts) < 60 RETURNING jsonb_array_length(posts) AS n`;
        if (!r) return bad("That plan is full or no longer here.");
        if (text(b.opening, 40)) await markOpening(ws, acc.id, text(b.opening, 40), "used").catch(() => null);
        if (text(b.opening, 40).startsWith("r:")) await mark(ws, acc.id, "used", text(b.opening, 40), true).catch(() => null);
        return ok({ index: r.n - 1 });
      }
      case "remove": {
        const [row] = await prisma.$queryRaw<{ posts: StudioPost[]; post_feedback: Record<string, unknown> | null }[]>`SELECT posts, post_feedback FROM growth.plans WHERE id=${planId}::uuid AND workspace_id=${ws} AND instagram_account_id=${acc.id}`;
        if (!row?.posts[index]) return bad("That post is no longer in the plan.");
        if (row.posts[index].postId) return bad("This one is already in Schedule. Remove it there.");
        if (row.posts.length < 2) return bad("This is the last post in the plan.");
        // The client's answers are kept by position, so they move up with their posts.
        const moved = Object.fromEntries(Object.entries(row.post_feedback ?? {}).filter(([i]) => Number(i) !== index).map(([i, f]) => [String(Number(i) > index ? Number(i) - 1 : Number(i)), f]));
        await prisma.$executeRaw`UPDATE growth.plans SET posts = posts - ${index}::int, post_feedback=${JSON.stringify(moved)}::jsonb WHERE id=${planId}::uuid AND workspace_id=${ws}`;
        return ok({ removed: true });
      }
      case "script": {
        const [plan, known, winners] = await Promise.all([readPlan(ws, acc.id, planId), brainOf(ws, acc.id), ownWinnersText(ws, acc.id).catch(() => "")]);
        const p = plan?.posts[index];
        if (!p?.hook) return bad("Write this post first.");
        const brain = known?.brain ?? {}, hook: Hook = { spoken: p.hook, onScreen: p.hook.split(/\s+/).slice(0, 10).join(" "), visual: (p.visual ?? "").split(/\n|\. /)[0] ?? "", type: p.hookType ?? "curiosity", why: p.why ?? "" };
        const facts = [brain.proof, brain.offers, plan!.brief].flat().filter(Boolean).join("; ").slice(0, 2000);
        const r = await writeScript({ ws, account: acc.id, username: acc.username, topic: `${p.idea || p.hook}. ${p.caption ?? ""}`.slice(0, 600), platform: "Instagram Reel", lengthSeconds: 30, facts, voice: brain as Record<string, unknown>, ownWinners: winners, hook });
        r.script.caption = p.caption ?? r.script.caption;
        const draftId = await saveDraft(ws, acc.id, p.idea || p.hook, "Instagram Reel", hook, r.script, r.score);
        const latest = (await readPlan(ws, acc.id, planId))?.posts[index] ?? p;
        await savePost(ws, planId, index, { ...latest, script: r.script, scriptScore: r.score, draftId });
        if (latest.postId && draftId) await prisma.$executeRaw`UPDATE growth.hook_drafts SET scheduled_post_id=${latest.postId} WHERE id=${draftId}::uuid`.catch(() => 0);
        return ok({ script: r.script, score: r.score });
      }
      case "send": {
        const plan = await readPlan(ws, acc.id, planId);
        if (!plan) return bad("That plan is no longer here.");
        const blank = plan.posts.filter((p) => p.written === false).length;
        if (blank) return bad(`${blank} ${blank === 1 ? "post is" : "posts are"} not written yet. Write or remove ${blank === 1 ? "it" : "them"} first.`);
        // Sending again after changes asks for a fresh answer.
        await prisma.$executeRaw`UPDATE growth.plans SET client_status=NULL, client_note=NULL, decided_at=NULL, post_feedback='{}'::jsonb WHERE id=${planId}::uuid AND workspace_id=${ws} AND client_status='changes'`;
        const mark = JSON.stringify({ shared: true, sharedAt: new Date().toISOString() });
        const n = await prisma.$executeRaw`UPDATE growth.campaigns SET campaign = campaign || ${mark}::jsonb, updated_at=now() WHERE plan_id=${planId}::uuid AND workspace_id=${ws}`;
        if (!n && plan.campaign) return bad("It could not be sent. Try again.");
        return ok({ sent: true });
      }
      case "approve":
      case "schedule": {
        if (Number.isInteger(index) && index >= 0) return ok({ postId: await draftOne(ws, planId, index), created: 1, skipped: 0 });
        const [row] = await prisma.$queryRaw<{ client_status: string | null }[]>`SELECT client_status FROM growth.plans WHERE id=${planId}::uuid AND workspace_id=${ws} AND instagram_account_id=${acc.id}`;
        if (!row) return bad("That plan is no longer here.");
        const r = await draftsFromPlan(ws, planId, { approved: action === "approve" || row.client_status === "approved" });
        return r.already ? bad("This month is already in Schedule.") : ok(r);
      }
      case "saveBrain": {
        const p = b.brain;
        if (!p || typeof p !== "object" || Array.isArray(p) || JSON.stringify(p).length > 14000) return bad("That is too long. Shorten it a little.");
        await prisma.$executeRaw`INSERT INTO growth.voices(workspace_id,instagram_account_id,profile,updated_at) VALUES(${ws},${acc.id},${JSON.stringify(p)}::jsonb,now()) ON CONFLICT (workspace_id,instagram_account_id) DO UPDATE SET profile=growth.voices.profile || EXCLUDED.profile, updated_at=now()`;
        return ok({ saved: true });
      }
      case "learn": {
        const notes = text(b.notes, 2000), had = (await brainOf(ws, acc.id))?.brain ?? {};
        const [posts, asked, settings] = await Promise.all([
          prisma.scheduledPost.findMany({ where: { instagramAccountId: acc.id, caption: { not: "" } }, orderBy: { scheduledAt: "desc" }, take: 25, select: { caption: true } }),
          prisma.dmLog.findMany({ where: { workspaceId: ws, instagramAccountId: acc.id }, orderBy: { createdAt: "desc" }, take: 60, select: { commentText: true } }),
          getSettings(ws, acc.id),
        ]);
        if (!posts.length && !notes) return bad("There are no captions to read yet. Write a few lines about the business first.");
        const raw = await generate(`Get to know the business behind @${acc.username}${acc.name ? ` (${acc.name})` : ""}${settings.niche ? `, in ${settings.niche}` : ""}, a client of a Lagos agency, well enough to write as them.
What the team says: ${notes || "nothing yet"}
What we already hold (keep what is right, correct what is wrong): ${JSON.stringify(had).slice(0, 4000)}
Their captions, newest first:
${posts.map((p, i) => `${i + 1}. ${p.caption.slice(0, 600)}`).join("\n") || "none"}
What people wrote under their posts: ${asked.map((a) => `"${a.commentText.slice(0, 140)}"`).join("; ") || "nothing yet"}
Describe only what this supports. For problems and objections you may reason from what this kind of customer in Nigeria goes through, said the way the customer would say it. For proof, list only facts stated above (numbers, awards, years, clients, guarantees), and leave it empty if there are none. Never invent a price, number, award or name.
Reply with JSON only: {"summary": who they are and what they sell in 2 sentences,"audience": the one person who buys, with their situation,"offers":[string],"pillars":[3 to 5 subjects they own],"problems":[4 to 6],"objections":[3 to 5],"proof":[string],"tone":[3 to 5 words],"phrases":[words they really use],"dos":[3 to 5],"donts":[3 to 5],"sampleCaption": a short caption exactly in their voice}`, { json: true, temperature: 0.5, timeoutMs: 60_000, deadlineMs: 90_000 });
        let o: Record<string, unknown>;
        try { o = JSON.parse(raw); } catch { return bad("The answer came back unreadable. Try again."); }
        const brain: Brain = { ...had, summary: cleanText(o.summary, 600), audience: cleanText(o.audience, 500), sampleCaption: cleanText(o.sampleCaption, 1200), ...Object.fromEntries((["offers", "pillars", "problems", "objections", "proof", "tone", "phrases", "dos", "donts"] as const).map((k) => [k, cleanList(o[k], 220, 8)])) };
        await prisma.$executeRaw`INSERT INTO growth.voices(workspace_id,instagram_account_id,profile,updated_at) VALUES(${ws},${acc.id},${JSON.stringify(brain)}::jsonb,now()) ON CONFLICT (workspace_id,instagram_account_id) DO UPDATE SET profile=EXCLUDED.profile, updated_at=now()`;
        return ok({ brain });
      }
      case "niche":
        await saveSettings(ws, acc.id, text(b.niche, 200), cleanList(b.keywords, 60, 8), "NG");
        return ok({ saved: true });
      case "grow":
        return ok(await growBank(ws, acc.id, Math.min(12, Math.max(4, Number(b.want) || 6))));
      case "mark":
        await markOpening(ws, acc.id, text(b.id, 40), b.state === "no" ? "no" : b.state === "used" ? "used" : "live", text(b.reason, 160));
        return ok({ saved: true });
      case "star":
        await mark(ws, acc.id, b.list === "used" ? "used" : "star", text(b.id, 60), b.on !== false);
        return ok({ saved: true });
      case "adapt":
        return ok({ opening: await adaptProven(ws, acc, text(b.id, 60), (await brainOf(ws, acc.id))?.brain ?? {}) });
      case "proof":
        await addManualProof(ws, acc.id, { url: text(b.url, 600), creator: text(b.creator, 200), hookText: text(b.said, 600), views: Number(b.views) || 0, typicalViews: Number(b.usual) || 0, platform: /tiktok/i.test(text(b.url, 600)) ? "tiktok" : /instagram/i.test(text(b.url, 600)) ? "instagram" : /youtu/i.test(text(b.url, 600)) ? "youtube" : "manual" });
        return ok({ saved: true });
      case "measure":
        return ok(await pullResults(ws, acc.id));
      case "listen": {
        const logs = await prisma.dmLog.findMany({ where: { workspaceId: ws, instagramAccountId: acc.id, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, orderBy: { createdAt: "desc" }, take: 150, select: { commentText: true } });
        if (!logs.length) return ok({ digest: null, count: 0 });
        const raw = await generate(`These are the last 30 days of Instagram comments on @${acc.username}'s posts. Tell the agency team what this audience is saying.
${logs.map((c) => `- ${c.commentText.slice(0, 280)}`).join("\n")}
Reply with JSON only: {"mood":"positive"|"mixed"|"negative","questions":[real questions people keep asking],"complaints":[string],"buyingSignals":[comments showing they want to buy, quoted briefly],"contentIdeas":[3 posts to make from this, each one sentence]}`, { json: true, fast: true, temperature: 0.3, timeoutMs: 30_000, deadlineMs: 45_000 });
        try { return ok({ digest: JSON.parse(raw), count: logs.length }); } catch { return bad("The answer came back unreadable. Try again."); }
      }
      default: return bad("Unknown action");
    }
  });
}
