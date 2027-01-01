import { reportRecipients } from "@/lib/reports/client-monthly";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { approvedMonths } from "@/lib/reports/approvals";
import { currentMonth, goalReport, monthElapsed } from "@/lib/growth/goals";
import { draftsFromPlan } from "@/lib/growth/plan-drafts";
import { draftFromPitch } from "@/lib/growth/trend-pitches";
import { captionFor, formatFor, type PlatformSettings } from "@/lib/schedule/platform-settings";
import { createInstagramContext, getAllUserMedia } from "@/lib/instagram/provider";
import { createClientReportToken } from "@/lib/dashboard/client-link";
import { renderEmail } from "@/lib/growth/email-render";
import { APP_URL } from "@/lib/growth/email";
import { sendEmail } from "@/lib/notify/email";

/**
 * Blizsocials client portal: one private link per client with their numbers,
 * posts waiting for approval, new leads and monthly reports, plus a weekly
 * summary email.
 */

export const newPortalToken = () => randomBytes(18).toString("base64url");

const D = 86400000;

export async function portalData(token: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link || !link.enabled) return null;
  const acct = await prisma.instagramAccount.findUnique({ where: { id: link.instagramAccountId }, select: { id: true, username: true, name: true, workspaceId: true } });
  if (!acct) return null;
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * D);
  const [followersNow, followersThen, reach30, reachPrev, posts, approvals, leads30, recentLeads, dms30, emailCamps] = await Promise.all([
    prisma.followerSnapshot.findFirst({ where: { instagramAccountId: acct.id }, orderBy: { date: "desc" } }),
    prisma.followerSnapshot.findFirst({ where: { instagramAccountId: acct.id, date: { lte: since30 } }, orderBy: { date: "desc" } }),
    prisma.accountDailyReach.aggregate({ where: { instagramAccountId: acct.id, date: { gte: since30 } }, _sum: { reach: true } }),
    prisma.accountDailyReach.aggregate({ where: { instagramAccountId: acct.id, date: { gte: new Date(now.getTime() - 60 * D), lt: since30 } }, _sum: { reach: true } }),
    prisma.scheduledPost.findMany({ where: { instagramAccountId: acct.id, OR: [{ status: "SCHEDULED", scheduledAt: { gte: new Date(now.getTime() - 3600000) } }, { status: "PUBLISHED", publishedAt: { gte: new Date(now.getTime() - 14 * D) } }] }, orderBy: { scheduledAt: "asc" }, take: 60 }),
    prisma.postApproval.findMany({ where: { workspaceId: acct.workspaceId } }),
    prisma.contact.count({ where: { workspaceId: acct.workspaceId, instagramAccountId: acct.id, createdAt: { gte: since30 } } }),
    prisma.contact.findMany({ where: { workspaceId: acct.workspaceId, instagramAccountId: acct.id }, orderBy: { createdAt: "desc" }, take: 12, select: { name: true, instagramUsername: true, source: true, createdAt: true, email: true, phone: true } }),
    prisma.dmLog.count({ where: { instagramAccountId: acct.id, status: "SENT", createdAt: { gte: since30 } } }),
    prisma.emailCampaign.findMany({ where: { instagramAccountId: acct.id, sent: { gt: 0 } }, orderBy: { createdAt: "desc" }, take: 6, select: { name: true, subject: true, sent: true, opens: true, clicks: true, sentAt: true } }),
  ]);
  const byPost = new Map(approvals.map((a) => [a.scheduledPostId, a]));
  const rewards = await prisma.$queryRaw<{ title: string; status: string; entries: number; leads: number; won: number; redeemed: number; revenue: number }[]>`
    SELECT c.title, CASE WHEN p.campaign_id IS NULL THEN 'not live yet' ELSE 'live' END AS status,
      count(e.id) FILTER (WHERE e.state<>'advocate' AND e.dedupe_key NOT LIKE 'reward:%')::int AS entries,
      count(e.id) FILTER (WHERE e.dedupe_key NOT LIKE 'reward:%' AND (e.phone IS NOT NULL OR e.email NOT LIKE 'tel:%'))::int AS leads,
      count(e.id) FILTER (WHERE e.state IN ('issued','redeemed'))::int AS won,
      count(e.id) FILTER (WHERE e.state='redeemed')::int AS redeemed,
      coalesce(sum(e.purchase_total) FILTER (WHERE e.state IN ('redeemed','confirmed','counted')),0)::float8 AS revenue
    FROM rewards.campaigns c JOIN rewards.clients cl ON cl.id=c.client_id
    LEFT JOIN rewards.publications p ON p.campaign_id=c.id
    LEFT JOIN rewards.entries e ON e.campaign_id=c.id AND e.created_at>=${since30}
    WHERE cl.instagram_account_id=${acct.id} AND c.title !~ '^QA( |$)'
    GROUP BY c.id, c.title, p.campaign_id ORDER BY entries DESC LIMIT 6`.catch(() => []);
  // The latest plan that has not ended yet: a week, or a whole month.
  const [plan] = await prisma.$queryRaw<{ id: string; week_of: Date; period: "week" | "month"; posts: { day: string; date: string; time?: string; format: string; hook: string; caption: string; visual: string }[]; client_status: string | null; client_note: string | null; post_feedback: Record<string, PlanFeedback> }[]>`
    SELECT id, week_of, period, posts, client_status, client_note, post_feedback FROM growth.plans p WHERE instagram_account_id=${acct.id}
      AND NOT EXISTS (SELECT 1 FROM growth.campaigns c WHERE c.plan_id=p.id AND c.campaign->>'shared'='false')
      AND (CASE WHEN period='month' THEN (week_of + interval '1 month' - interval '1 day')::date ELSE week_of + 6 END) >= (now() AT TIME ZONE 'Africa/Lagos')::date
    ORDER BY created_at DESC LIMIT 1`.catch(() => []);
  // Only months the team has checked and approved reach the client.
  const months = (await approvedMonths(acct.id, 3)).map((ap) => {
    const d = new Date(`${ap.month}-01T00:00:00Z`);
    return { month: ap.month, label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), url: `/client-report/${createClientReportToken(acct.id, ap.month).token}` };
  });
  return {
    link: { clientName: link.clientName, weeklyEmailTo: link.weeklyEmailTo },
    account: { username: acct.username, name: acct.name },
    numbers: {
      followers: followersNow?.followersCount ?? null,
      followerGrowth: followersNow && followersThen ? followersNow.followersCount - followersThen.followersCount : null,
      reach30: reach30._sum.reach ?? null,
      reachPrev: reachPrev._sum.reach ?? null,
      leads30, dms30,
    },
    posts: posts.map((p) => {
      const a = byPost.get(p.id);
      const settings = (p.platformSettings as PlatformSettings | null) ?? null;
      return {
        id: p.id,
        // What Instagram will show: its own caption if the team wrote one.
        caption: captionFor(p.caption, settings, "instagram"),
        when: p.scheduledAt, status: p.status, kind: p.mediaKind,
        media: p.mediaAssetIds.slice(0, 4).map((m) => `/api/media/${m}`),
        cover: p.coverAssetId ? `/api/media/${p.coverAssetId}` : null,
        // The asset now on the grid tile, and the choices the team offered.
        tileId: p.mediaKind === "REEL" ? p.coverAssetId : p.mediaAssetIds[0] ?? null,
        coverOptions: (settings?.instagram?.coverOptions ?? []).map((id) => ({ id, url: `/api/media/${id}` })),
        coverByClient: !!settings?.instagram?.coverByClient,
        carousel: p.mediaAssetIds.length > 1,
        story: formatFor(settings, "instagram") === "STORY",
        videoUrl: p.videoUrl, permalink: p.permalink, platforms: p.platforms,
        approval: a ? { status: a.status, note: a.note, decidedAt: a.decidedAt } : null,
      };
    }),
    leads: recentLeads.map((l) => ({ name: l.name || (l.instagramUsername ? `@${l.instagramUsername}` : "New contact"), source: l.source, at: l.createdAt, hasEmail: !!l.email, hasPhone: !!l.phone })),
    email: emailCamps,
    rewards,
    // The client reads the post, not the team's reasons, scripts or notes behind it.
    plan: plan ? { ...plan, posts: plan.posts.map((p) => ({ day: p.day, date: p.date, time: p.time, format: p.format, hook: p.hook, caption: p.caption, visual: p.visual })) } : null,
    months,
    goals: await goalReport(acct.workspaceId, acct.id).catch(() => null),
    goalsElapsed: monthElapsed(currentMonth()),
    feed: await feedFor(acct.workspaceId, acct.id),
    trends: await prisma.$queryRaw<{ id: string; title: string; url: string; why: string; idea: string; status: string; client_note: string | null }[]>`
      SELECT id::text, title, url, why, idea, status, client_note FROM growth.trend_pitches
      WHERE workspace_id=${acct.workspaceId} AND instagram_account_id=${acct.id} AND status IN ('sent','accepted','declined') AND sent_at >= now() - interval '3 days'
      ORDER BY sent_at DESC LIMIT 6`.catch(() => []),
  };
}

/**
 * The client picks the picture that shows on their grid for a coming post: one
 * of the options the team offered, or one they uploaded. For a video it becomes
 * the cover; for a post, the first image.
 */
export async function chooseCover(token: string, postId: string, assetId: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  const post = await prisma.scheduledPost.findFirst({ where: { id: postId, instagramAccountId: link.instagramAccountId, workspaceId: link.workspaceId, status: { in: ["SCHEDULED", "DRAFT"] } } });
  if (!post) throw new Error("This post can no longer be changed.");
  const settings = ((post.platformSettings as PlatformSettings | null) ?? {}) as PlatformSettings;
  const options = settings.instagram?.coverOptions ?? [];
  if (!options.includes(assetId)) throw new Error("Choose one of the covers shown.");
  const reel = post.mediaKind === "REEL";
  const media = reel ? post.mediaAssetIds : [assetId, ...post.mediaAssetIds.filter((m) => m !== assetId).slice(post.mediaAssetIds.includes(assetId) ? 0 : 1)];
  // Keep what was there before as an option, so the client can change their mind.
  const previous = reel ? post.coverAssetId : post.mediaAssetIds[0];
  const nextOptions = [...new Set([...options, ...(previous ? [previous] : [])])].slice(0, 7);
  await prisma.scheduledPost.update({
    where: { id: post.id },
    data: {
      ...(reel ? { coverAssetId: assetId } : { mediaAssetIds: media }),
      platformSettings: { ...settings, instagram: { ...(settings.instagram ?? {}), coverOptions: nextOptions, coverByClient: true } },
    } as never,
  });
  await prisma.operationalEvent.create({ data: { workspaceId: link.workspaceId, source: "SYSTEM", level: "INFO", message: `${link.clientName} chose the ${reel ? "cover" : "picture"} for the post on ${post.scheduledAt.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}`, payload: { kind: "portal_cover", postId } } }).catch(() => null);
}

/** The client uploads their own cover (a JPEG the browser already cropped). It is added and chosen. */
export async function uploadCover(token: string, postId: string, jpeg: Buffer) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  if (jpeg.length < 4 || jpeg.length > 4 * 1024 * 1024 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) throw new Error("Upload a JPEG or PNG photo under 4 MB.");
  const post = await prisma.scheduledPost.findFirst({ where: { id: postId, instagramAccountId: link.instagramAccountId, workspaceId: link.workspaceId, status: { in: ["SCHEDULED", "DRAFT"] } } });
  if (!post) throw new Error("This post can no longer be changed.");
  const asset = await prisma.mediaAsset.create({ data: { workspaceId: link.workspaceId, mimeType: "image/jpeg", size: jpeg.length, data: new Uint8Array(jpeg) }, select: { id: true } });
  const settings = ((post.platformSettings as PlatformSettings | null) ?? {}) as PlatformSettings;
  const options = [...new Set([...(settings.instagram?.coverOptions ?? []), asset.id])].slice(-7);
  await prisma.scheduledPost.update({ where: { id: post.id }, data: { platformSettings: { ...settings, instagram: { ...(settings.instagram ?? {}), coverOptions: options } } } as never });
  await chooseCover(token, postId, asset.id);
  return asset.id;
}

/** The client rearranges their coming feed: two Instagram posts swap their times. */
export async function swapPosts(token: string, aId: string, bId: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  if (aId === bId) return;
  const posts = await prisma.scheduledPost.findMany({ where: { id: { in: [aId, bId] }, instagramAccountId: link.instagramAccountId, workspaceId: link.workspaceId, status: "SCHEDULED" } });
  if (posts.length !== 2) throw new Error("One of these posts can no longer be moved.");
  const [a, b] = posts[0].id === aId ? posts : [posts[1], posts[0]];
  if (Math.min(a.scheduledAt.getTime(), b.scheduledAt.getTime()) < Date.now() + 15 * 60_000) throw new Error("A post going out in the next 15 minutes cannot be moved now.");
  await prisma.$transaction([
    prisma.scheduledPost.update({ where: { id: a.id }, data: { scheduledAt: b.scheduledAt } }),
    prisma.scheduledPost.update({ where: { id: b.id }, data: { scheduledAt: a.scheduledAt } }),
  ]);
  const t = (d: Date) => d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  await prisma.operationalEvent.create({ data: { workspaceId: link.workspaceId, source: "SYSTEM", level: "INFO", message: `${link.clientName} rearranged their feed: two posts swapped (${t(a.scheduledAt)} and ${t(b.scheduledAt)})`, payload: { kind: "portal_swap", posts: [a.id, b.id] } } }).catch(() => null);
}

/** The client's answer to a trend the team sent: yes makes an urgent, approved draft for the team. */
export async function decideTrend(token: string, pitchId: string, yes: boolean, note: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  const [p] = await prisma.$queryRaw<{ title: string }[]>`UPDATE growth.trend_pitches SET status=${yes ? "accepted" : "declined"}, client_note=${note.trim().slice(0, 1000) || null}, decided_at=now()
    WHERE id=${pitchId}::uuid AND workspace_id=${link.workspaceId} AND instagram_account_id=${link.instagramAccountId} AND status IN ('sent','declined','accepted') RETURNING title`;
  if (!p) throw new Error("This trend is no longer open.");
  let postId: string | null = null;
  if (yes) postId = await draftFromPitch(link.workspaceId, pitchId, true).catch(() => null);
  const to = await reportRecipients(link.workspaceId);
  await sendEmail(to as string[], `${link.clientName} ${yes ? "said yes to a trend" : "passed on a trend"}`, `${link.clientName} ${yes ? "wants to jump on" : "passed on"} the trend "${p.title}".${note.trim() ? `\n\nTheir note: ${note.trim()}` : ""}${yes ? `\n\n${postId ? "A draft is waiting in Schedule. Make it fast: trends fade in days." : "Create the post in Schedule."} https://automations.blizsocials.com/schedule` : ""}`).catch(() => undefined);
}

export type PlanFeedback = { reaction: "like" | "change"; note?: string; at?: string };

/**
 * The client's Instagram grid as it will look, for clients the team chose to
 * show it to (Feed planner switch). Upcoming posts come from the portal's own
 * post list; this adds what is already live, newest first.
 */
async function feedFor(workspaceId: string, accountId: string): Promise<{ live: Array<{ id: string; image: string | null; permalink: string | null; video: boolean }> } | null> {
  const setting = await prisma.clientSetting.findUnique({ where: { workspaceId_clientKey: { workspaceId, clientKey: accountId } }, select: { settings: true } }).catch(() => null);
  if (!(setting?.settings as { portalFeed?: boolean } | null)?.portalFeed) return null;
  try {
    const account = await prisma.instagramAccount.findUnique({ where: { id: accountId } });
    if (!account) return { live: [] };
    const media = await getAllUserMedia({ context: await createInstagramContext(account), max: 12 });
    return { live: media.slice(0, 12).map((m) => ({ id: m.id, image: m.thumbnail_url ?? m.media_url ?? null, permalink: m.permalink ?? null, video: m.media_type === "VIDEO" || m.media_product_type === "REELS" })) };
  } catch {
    return { live: [] };
  }
}

/** The client likes a planned post or leaves a note on it, before deciding on the whole plan. Optional. */
export async function reactToPlanPost(token: string, planId: string, index: number, reaction: "like" | "change" | null, note: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  if (!Number.isInteger(index) || index < 0 || index > 40) throw new Error("Bad request");
  const clean = note.trim().slice(0, 1000);
  if (reaction === "change" && !clean) throw new Error("Tell us what to change.");
  const value = reaction ? JSON.stringify({ reaction, ...(clean ? { note: clean } : {}), at: new Date().toISOString() }) : null;
  const done = value
    ? await prisma.$executeRaw`UPDATE growth.plans SET post_feedback = post_feedback || jsonb_build_object(${String(index)}::text, ${value}::jsonb)
        WHERE id=${planId}::uuid AND instagram_account_id=${link.instagramAccountId} AND workspace_id=${link.workspaceId} AND client_status IS NULL AND jsonb_array_length(posts) > ${index}`
    : await prisma.$executeRaw`UPDATE growth.plans SET post_feedback = post_feedback - ${String(index)}::text
        WHERE id=${planId}::uuid AND instagram_account_id=${link.instagramAccountId} AND workspace_id=${link.workspaceId} AND client_status IS NULL`;
  if (!done) throw new Error("This plan can no longer be changed.");
}
export type PortalData = NonNullable<Awaited<ReturnType<typeof portalData>>>;

export async function decidePost(token: string, postId: string, status: "APPROVED" | "CHANGES", note: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  const post = await prisma.scheduledPost.findFirst({ where: { id: postId, instagramAccountId: link.instagramAccountId } });
  if (!post) throw new Error("Post not found");
  await prisma.postApproval.upsert({
    where: { scheduledPostId: postId },
    update: { status, note: note.slice(0, 2000), decidedAt: new Date() },
    create: { workspaceId: link.workspaceId, scheduledPostId: postId, status, note: note.slice(0, 2000), decidedAt: new Date() },
  });
  await prisma.operationalEvent.create({
    data: { workspaceId: link.workspaceId, source: "SYSTEM", level: status === "APPROVED" ? "INFO" : "WARNING", message: `${link.clientName} ${status === "APPROVED" ? "approved" : "asked for changes on"} the post for ${post.scheduledAt.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}${note ? `: "${note.slice(0, 140)}"` : ""}`, payload: { kind: "portal_approval", postId } },
  });
}

/** Monday 9 AM Lagos: email each client their week. */
export async function sendWeeklyPortalEmails() {
  const lagos = new Date(Date.now() + 3600000);
  if (lagos.getUTCDay() !== 1 || lagos.getUTCHours() !== 9) return 0;
  const links = await prisma.portalLink.findMany({ where: { enabled: true, weeklyEmailTo: { not: null }, OR: [{ lastWeeklyAt: null }, { lastWeeklyAt: { lt: new Date(Date.now() - 6 * D) } }] } });
  let n = 0;
  for (const l of links) {
    const d = await portalData(l.token);
    if (!d || !l.weeklyEmailTo) continue;
    const pending = d.posts.filter((p) => p.status === "SCHEDULED" && !p.approval).length;
    const fmt = (v: number | null) => (v == null ? "n/a" : v.toLocaleString("en-NG"));
    const { html, text } = renderEmail({
      fromName: "Blizsocials",
      preheader: `Your week on @${d.account.username}`,
      blocks: [
        { type: "heading", text: `Your week on @${d.account.username}` },
        { type: "text", text: `**Followers:** ${fmt(d.numbers.followers)}${d.numbers.followerGrowth != null ? ` (${d.numbers.followerGrowth >= 0 ? "+" : ""}${fmt(d.numbers.followerGrowth)} in 30 days)` : ""}\n**Organic reach, last 30 days:** ${fmt(d.numbers.reach30)}\n**New contacts, last 30 days:** ${fmt(d.numbers.leads30)}\n**Automated DMs sent, last 30 days:** ${fmt(d.numbers.dms30)}` },
        ...(pending ? [{ type: "text" as const, text: `**${pending} upcoming post${pending === 1 ? " is" : "s are"} waiting for your approval.**` }] : []),
        { type: "button", label: "Open your portal", url: `${APP_URL}/portal/${l.token}` },
        { type: "divider" },
        { type: "text", text: "\"Seest thou a man diligent in his business? he shall stand before kings; he shall not stand before mean men.\" Proverbs 22:29" },
      ],
    });
    await sendEmail(l.weeklyEmailTo.split(",").map((e) => e.trim()).filter(Boolean), `Your week on @${d.account.username}`, text, html).catch((e) => console.warn("[Portal] weekly email failed", e));
    await prisma.portalLink.update({ where: { id: l.id }, data: { lastWeeklyAt: new Date() } });
    n++;
  }
  return n;
}

export async function decidePlan(token: string, planId: string, status: "approved" | "changes", note: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  if (status === "changes" && !note.trim()) throw new Error("Tell us what to change.");
  const [decided] = await prisma.$queryRaw<{ period: string; posts: Array<{ day?: string; date?: string; hook?: string }>; post_feedback: Record<string, PlanFeedback> | null }[]>`UPDATE growth.plans SET client_status=${status}, client_note=${note.trim().slice(0, 2000) || null}, decided_at=now()
    WHERE id=${planId}::uuid AND instagram_account_id=${link.instagramAccountId} AND workspace_id=${link.workspaceId} RETURNING period, posts, post_feedback`;
  if (!decided) throw new Error("This plan is no longer available.");
  const which = decided.period === "month" ? "monthly" : "weekly";
  // Approved: its posts land in Schedule as drafts, already approved, for the team to add media.
  const drafted = status === "approved" ? await draftsFromPlan(link.workspaceId, planId, { approved: true }).catch((e) => { console.warn("[Portal] plan drafts failed", e instanceof Error ? e.message : e); return null; }) : null;
  const to = await reportRecipients(link.workspaceId);
  const fb = Object.entries((decided.post_feedback ?? {}) as Record<string, PlanFeedback>).sort((a, b) => Number(a[0]) - Number(b[0]));
  const notesOnPosts = fb.filter(([, f]) => f.reaction === "change" && f.note).map(([i, f]) => {
    const p = decided.posts?.[Number(i)];
    return `- ${p?.day ?? "Post"}${p?.date ? ` ${p.date}` : ""} (${(p?.hook ?? "").slice(0, 60)}): ${f.note}`;
  });
  const likes = fb.filter(([, f]) => f.reaction === "like").length;
  const feedbackText = `${notesOnPosts.length ? `\n\nNotes on single posts:\n${notesOnPosts.join("\n")}` : ""}${likes ? `\n\nThey liked ${likes} post${likes === 1 ? "" : "s"}.` : ""}`;
  const line = drafted?.created ? `\n\n${drafted.created} posts are now in Schedule as drafts at their planned times, ready for media: https://automations.blizsocials.com/schedule` : "";
  await sendEmail(to as string[], `${link.clientName}: ${status === "approved" ? `approved the ${which} content plan` : `asked for changes to the ${which} plan`}`, `${link.clientName} ${status === "approved" ? "approved" : "asked for changes to"} the ${which} content plan in their portal.${note ? `\n\nTheir note: ${note}` : ""}${feedbackText}${line}\n\nOpen Growth Studio: https://automations.blizsocials.com/growth-studio`).catch(() => undefined);
}

const REQUESTS: Record<string, string> = { rewards: "a new rewards campaign", content: "a post or content change", ads: "an ad campaign", other: "something else" };
export async function clientRequest(token: string, kind: string, message: string) {
  const link = await prisma.portalLink.findUnique({ where: { token } });
  if (!link?.enabled) throw new Error("This link is not active");
  const text = message.trim().slice(0, 2000);
  if (!REQUESTS[kind] || text.length < 5) throw new Error("Tell us a little about what you need.");
  const to = await reportRecipients(link.workspaceId);
  await sendEmail(to as string[], `Client request from ${link.clientName}: ${REQUESTS[kind]}`, `${link.clientName} asked for ${REQUESTS[kind]} from their portal:\n\n${text}\n\nReply to them within one working day.`);
}
