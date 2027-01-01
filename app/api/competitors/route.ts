import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { aiReady, generate } from "@/lib/growth/ai";
import { guessWhere, isLater, laterWhere, lookup, plainError, refreshCompetitor, type Bd, type BdMedia, type Where } from "@/lib/growth/competitors";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { getSettings, HOOK_TYPES } from "@/lib/growth/production";
import { median, postsOf, sideOf } from "@/lib/growth/rivals";
import { brainOf } from "@/lib/studio/evidence";
import { addOpening } from "@/lib/studio/openings";
import { cleanList, cleanText } from "@/lib/studio/types";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

const handle = (v: unknown) => String(v ?? "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "").toLowerCase();
type Kept = { recent?: BdMedia[]; bio?: string; site?: string; where?: Where } | null;

const seen = (bd: Bd) => { const media = bd.media?.data ?? []; return { username: bd.username, name: bd.name ?? "", picture: bd.profile_picture_url ?? null, followers: bd.followers_count ?? 0, likes: Math.round(median(media.map((m) => m.like_count ?? 0))), bio: (bd.biography ?? "").slice(0, 160), lastPost: media[0]?.timestamp ?? null, where: guessWhere(`${bd.name ?? ""} ${bd.biography ?? ""} ${bd.website ?? ""}`) }; };

/** Everything the page needs in one answer: each client beside the accounts watched for them. */
async function board(ws: string, only: string) {
  const now = Date.now();
  const list = await prisma.competitor.findMany({ where: { workspaceId: ws, ...(only ? { OR: [{ instagramAccountId: only }, { instagramAccountId: null }] } : {}) }, orderBy: { followers: "desc" } });
  const ids = list.map((c) => c.id);
  const [numbers, latest, accounts, own, followers] = await Promise.all([
    prisma.competitorSnapshot.findMany({ where: { competitorId: { in: ids } }, orderBy: { date: "asc" }, select: { competitorId: true, date: true, followers: true } }),
    ids.length ? prisma.$queryRaw<{ competitorId: string; date: string; topPosts: Kept }[]>`SELECT DISTINCT ON ("competitorId") "competitorId", date, "topPosts" FROM public."CompetitorSnapshot" WHERE "competitorId" = ANY(${ids}) AND "topPosts" IS NOT NULL ORDER BY "competitorId", date DESC` : Promise.resolve([]),
    prisma.instagramAccount.findMany({ where: { workspaceId: ws, ...(only ? { id: only } : {}) }, select: { id: true, username: true } }),
    prisma.$queryRaw<{ id: string; at: Date; likes: number | null; comments: number | null; kind: string }[]>`SELECT instagram_account_id AS id, published_at AS at, likes::float8 AS likes, comments::float8 AS comments, media_type AS kind FROM growth.post_results WHERE workspace_id=${ws} AND (${only}='' OR instagram_account_id=${only}) AND published_at >= now() - interval '60 days' ORDER BY published_at DESC`.catch(() => []),
    prisma.followerSnapshot.findMany({ where: { instagramAccountId: { in: only ? [only] : (await prisma.instagramAccount.findMany({ where: { workspaceId: ws }, select: { id: true } })).map((a) => a.id) }, date: { gte: new Date(now - 32 * 86_400_000) as never } }, orderBy: { date: "asc" }, select: { instagramAccountId: true, date: true, followersCount: true } }).catch(() => []),
  ]);
  const rivals = list.map((c) => {
    const last = latest.find((l) => l.competitorId === c.id), history = numbers.filter((n) => n.competitorId === c.id), posts = last?.topPosts?.recent ?? [];
    return {
      id: c.id, client: c.instagramAccountId, username: c.username, name: c.name, where: last?.topPosts?.where ?? laterWhere(c.error) ?? guessWhere(`${c.name} ${last?.topPosts?.bio ?? ""} ${last?.topPosts?.site ?? ""}`), picture: c.avatarUrl, lastPost: c.lastPostAt, seen: last?.date ?? null,
      // "later:" means we could not ask, which says nothing about them.
      problem: c.error ? (isLater(c.error) ? "later" : "gone") : null, why: plainError(c.error),
      side: sideOf(posts, c.followers, history, now), trend: history.slice(-60).map((h) => h.followers),
      posts: postsOf(c.username, posts, now).filter((p) => (p.times ?? 0) >= 1.5).sort((a, b) => (b.times ?? 0) - (a.times ?? 0)).slice(0, 8),
    };
  });
  const us = accounts.map((a) => {
    const f = followers.filter((x) => x.instagramAccountId === a.id).map((x) => ({ date: new Date(x.date as unknown as string).toISOString().slice(0, 10), followers: x.followersCount }));
    return { id: a.id, username: a.username, side: sideOf(own.filter((p) => p.id === a.id).map((p) => ({ timestamp: p.at.toISOString(), like_count: p.likes ?? undefined, comments_count: p.comments ?? undefined, media_product_type: /REEL|VIDEO/i.test(p.kind) ? "REELS" : undefined, media_type: p.kind })), f[f.length - 1]?.followers ?? null, f, now) };
  });
  return { rivals, us };
}

// GET ?client → the board; GET ?id → one competitor with all the posts we hold
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const sp = req.nextUrl.searchParams, id = sp.get("id");
    if (!id) return ok({ ...(await board(ws, sp.get("client") ?? "")), aiReady: aiReady() });
    const c = await prisma.competitor.findFirst({ where: { id, workspaceId: ws } });
    if (!c) return bad("That account is no longer watched.", 404);
    const [snaps, posts] = await Promise.all([
      prisma.competitorSnapshot.findMany({ where: { competitorId: id }, orderBy: { date: "asc" }, select: { date: true, followers: true, postsLast7: true } }),
      // Each new day carries the older posts with it; the first days after the change still need their own.
      prisma.competitorSnapshot.findMany({ where: { competitorId: id }, orderBy: { date: "desc" }, take: 12, select: { topPosts: true } }),
    ]);
    const by = new Map<string, BdMedia>();
    for (const s of [...posts].reverse()) for (const p of (s.topPosts as Kept)?.recent ?? []) by.set(p.id, p);
    const media = [...by.values()].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    return ok({ history: snaps, bio: (posts[0]?.topPosts as Kept)?.bio ?? "", site: (posts[0]?.topPosts as Kept)?.site ?? "", side: sideOf(media, c.followers, snaps, Date.now()), posts: postsOf(c.username, media, Date.now(), 120) });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>, action = String(b.action ?? (b.refresh ? "refresh" : "add"));
    const client = typeof b.client === "string" && b.client ? b.client : typeof b.instagramAccountId === "string" ? b.instagramAccountId : null;
    if (client && !(await prisma.instagramAccount.findFirst({ where: { id: client, workspaceId: ws }, select: { id: true } }))) return bad("Choose a client.");

    if (action === "refresh" || action === "assign") {
      const c = await prisma.competitor.findFirst({ where: { id: String(b.id ?? ""), workspaceId: ws } });
      if (!c) return bad("That account is no longer watched.", 404);
      if (action === "assign") {
        if (client && (await prisma.competitor.findFirst({ where: { workspaceId: ws, instagramAccountId: client, username: c.username } }))) return bad(`@${c.username} is already watched for them.`);
        await prisma.competitor.update({ where: { id: c.id }, data: { instagramAccountId: client } });
        return ok(true);
      }
      await refreshCompetitor(c.id);
      const now = await prisma.competitor.findUnique({ where: { id: c.id }, select: { error: true } });
      return now?.error ? bad(isLater(now.error) ? `We could not ask Instagram just now. ${plainError(now.error)}` : now.error) : ok(true);
    }

    if (action === "add") {
      const username = handle(b.username);
      if (!/^[a-z0-9._]{1,30}$/.test(username)) return bad("Type their Instagram name, like @chowdeck.");
      const existing = await prisma.competitor.findFirst({ where: { workspaceId: ws, instagramAccountId: client, username } });
      const c = existing ?? (await prisma.competitor.create({ data: { workspaceId: ws, instagramAccountId: client, username } }));
      await refreshCompetitor(c.id, b.where === "ng" || b.where === "world" ? b.where : undefined);
      const fresh = await prisma.competitor.findUnique({ where: { id: c.id } });
      // Not there, or a personal account: nothing to keep. Could not be asked: it is kept, and its numbers come by themselves.
      if (fresh?.error && !isLater(fresh.error) && !fresh.followers && !existing) {
        await prisma.competitor.delete({ where: { id: c.id } });
        return bad(fresh.error);
      }
      return ok({ id: c.id, waiting: isLater(fresh?.error) });
    }

    // Who these names really are, without watching them. No AI.
    if (action === "check") {
      const names = [...new Set((Array.isArray(b.usernames) ? b.usernames : []).map(handle))].filter((u) => /^[a-z0-9._]{1,30}$/.test(u)).slice(0, 12);
      return ok(await Promise.all(names.map(async (u) => { try { const bd = await lookup(ws, u, { prefer: client, posts: 12 }); return { ...seen(bd), asked: u }; } catch (e) { return { asked: u, problem: e instanceof Error ? e.message : "No answer" }; } })));
    }

    if (!client) return bad("Choose a client first.");
    if (!aiReady()) return bad("The AI is not switched on. Tell Diana.", 503);
    const [acc, known, settings] = await Promise.all([prisma.instagramAccount.findFirstOrThrow({ where: { id: client }, select: { username: true, name: true } }), brainOf(ws, client), getSettings(ws, client)]);
    const about = `@${acc.username}${acc.name ? ` (${acc.name})` : ""}${settings.niche ? `, ${settings.niche}` : ""}. ${JSON.stringify(known?.brain ?? {}).slice(0, 2500)}`;

    if (action === "find") {
      // The AI only suggests names. Nobody is shown until Instagram confirms the account exists and is active.
      const have = new Set((await prisma.competitor.findMany({ where: { workspaceId: ws, instagramAccountId: client }, select: { username: true } })).map((c) => c.username));
      const prompt = `Name businesses or creators on Instagram that do the same work as this one, for the same kind of customer: ${about}
Six in Nigeria (same city first) and six outside Nigeria that are the best in the world at it. Leave out celebrities, news pages, directories and the business itself. An account from a different trade is a wrong answer, however good it is.
Reply with JSON only: {"accounts":[{"name":string,"usernames":[string],"where":"ng" or "world","why": one short plain sentence}]}. usernames: the exact Instagram username if you know it, otherwise up to 3 that they most likely use.`;
      type Named = { name?: string; usernames?: string[]; username?: string; where?: string; why?: string };
      let named: Named[] = [];
      const raw = await generate(prompt, { json: true, fast: true, temperature: 0.4, timeoutMs: 20_000, deadlineMs: 45_000 });
      try { named = (JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as { accounts?: Named[] }).accounts ?? []; } catch { return bad("The answer came back unreadable. Try again."); }
      const tries = [...new Map(named.flatMap((n) => [...(Array.isArray(n.usernames) ? n.usernames : []), n.username].filter(Boolean).slice(0, 2).map((u) => [handle(u), n] as const))).entries()].filter(([u]) => /^[a-z0-9._]{2,30}$/.test(u) && u !== acc.username.toLowerCase() && !have.has(u)).slice(0, 24);
      let slow = "";
      const exist = (await Promise.all(tries.map(async ([u, n]) => {
        const bd = await lookup(ws, u, { prefer: client, posts: 12 }).catch((e: unknown) => { if (e instanceof Error && /slow down/.test(e.message)) slow = e.message; return null; }), x = bd && seen(bd);
        if (!x || x.followers < 200 || !x.lastPost || Date.now() - Date.parse(x.lastPost) > 60 * 86_400_000) return null;
        return { ...x, where: x.where === "ng" || n.where === "ng" ? ("ng" as const) : ("world" as const), why: cleanText(n.why, 160) };
      }))).filter((x) => x !== null);
      if (slow && !exist.length) return bad("Instagram has answered enough questions for now. Try again in about an hour.");
      // A guessed username can belong to somebody else entirely, so each real bio is read before anybody is suggested.
      let real = exist;
      if (exist.length) {
        try {
          const kept = JSON.parse(await generate(`Our client: ${about.slice(0, 900)}
These Instagram accounts exist:
${exist.map((x) => `${x.username} | ${x.name} | ${x.bio.replace(/\s+/g, " ")}`).join("\n")}
Keep only the ones whose own bio shows they do the same kind of work as our client. Be strict.
Reply with JSON only: {"keep":[{"username":string,"why":string}]} where why is one short sentence, using only the bio, on what they share with our client.`, { json: true, fast: true, temperature: 0.1, timeoutMs: 10_000, deadlineMs: 12_000 })) as { keep?: { username?: string; why?: string }[] };
          if (Array.isArray(kept.keep)) real = kept.keep.flatMap((k) => { const x = exist.find((e) => e.username.toLowerCase() === handle(k.username)); return x ? [{ ...x, why: cleanText(k.why, 160) || x.why }] : []; });
        } catch { /* the list stands as Instagram confirmed it */ }
      }
      return ok({ found: [...real.filter((x) => x.where === "ng").slice(0, 5), ...real.filter((x) => x.where === "world").slice(0, 5)], checked: tries.length });
    }

    if (action === "read") {
      const { rivals, us } = await board(ws, client), mine = rivals.filter((r) => r.client === client && r.seen);
      if (!mine.length) return bad("Watch at least one competitor for this client first.");
      const raw = await generate(`You advise ${about}
Their own page in the last 30 days: ${JSON.stringify(us[0]?.side ?? {})}
Competitors, and the posts that beat each one's own usual:
${mine.slice(0, 8).map((r) => `@${r.username}: ${JSON.stringify({ perWeek: r.side.perWeek, likesPerThousandFollowers: r.side.perThousand, grew: r.side.grew })}\n${r.posts.slice(0, 5).map((p) => `  ${p.times}x ${p.kind}: "${p.caption.replace(/\s+/g, " ").slice(0, 220)}"`).join("\n")}`).join("\n")}
Say what this means for the client, in plain words a busy person can act on today. Use only what is above and never invent a number.
Reply with JSON only: {"winning":[2 or 3 sentences on what is really working for them and why],"open":[2 or 3 things their customers care about that none of these competitors is saying],"moves":[{"do": one specific post or habit for this week,"because": one sentence}] (exactly 3)}`, { json: true, temperature: 0.6, timeoutMs: 45_000, deadlineMs: 70_000 });
      try { const o = JSON.parse(raw) as Record<string, unknown>; return ok({ winning: cleanList(o.winning, 400, 3), open: cleanList(o.open, 300, 3), moves: (Array.isArray(o.moves) ? (o.moves as Record<string, unknown>[]) : []).map((m) => ({ do: cleanText(m?.do, 300), because: cleanText(m?.because, 300) })).filter((m) => m.do).slice(0, 3) }); } catch { return bad("The answer came back unreadable. Try again."); }
    }

    if (action === "ours") {
      const p = (b.post ?? {}) as { who?: string; url?: string; caption?: string; opening?: string; kind?: string; likes?: number; times?: number };
      if (!p.caption) return bad("That post has no words to learn from.");
      const raw = await generate(`A post by a competitor did ${Number(p.times) || "much"}x their usual: a ${cleanText(p.kind, 20)} that said "${cleanText(p.caption, 700)}"
Work out the one reason it stopped people. Then write an opening for ${about} that uses the same reason inside this client's own world. Never copy their words, and never invent a number, price or result.
Reply with JSON only: {"line": 12 words or fewer, plain Nigerian English,"show": what the camera shows in the first second,"type": one of ${JSON.stringify(HOOK_TYPES.map((t) => t.id))},"stage":"reach"|"trust"|"buy","why": one sentence: what made theirs work and how ours uses it}`, { json: true, temperature: 0.85, fast: true, timeoutMs: 25_000, deadlineMs: 40_000 });
      let o: Record<string, unknown>;
      try { o = JSON.parse(raw); } catch { return bad("The answer came back unreadable. Try again."); }
      return ok({ opening: await addOpening(ws, client, { line: cleanText(o.line, 160), show: cleanText(o.show, 240), type: String(o.type), stage: String(o.stage), why: cleanText(o.why, 300), proof: { from: "rival", who: `@${cleanText(p.who, 40)}`, url: /^https:\/\/(www\.)?instagram\.com\//.test(String(p.url)) ? String(p.url) : "", said: cleanText(p.opening, 200), views: Number(p.likes) || 0, times: Number(p.times) || 0 } }) });
    }
    return bad("Unknown action");
  });
}

export async function DELETE(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const id = req.nextUrl.searchParams.get("id") ?? "";
    const c = await prisma.competitor.findFirst({ where: { id, workspaceId: ws } });
    if (c) {
      await prisma.competitorSnapshot.deleteMany({ where: { competitorId: id } });
      await prisma.competitor.delete({ where: { id } });
    }
    return ok(true);
  });
}
