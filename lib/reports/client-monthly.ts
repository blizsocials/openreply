import { prisma } from "@/lib/db/client";
import { getViewsBySurface } from "@/lib/meta/client";
import { decryptToken } from "@/lib/meta/oauth";
import { getAdsReport, listAdAccounts } from "@/lib/meta/ads";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";
import { linkedinAccessToken, linkedinOrganic, type LinkedinOrganic } from "@/lib/connect/linkedin";
import { telegramMembers, telegramToken } from "@/lib/connect/telegram";
import { pinterestAccessToken, pinterestOrganic, pinterestPaid, type PinterestOrganic, type PinterestPaid } from "@/lib/connect/pinterest";

/**
 * Monthly results for one client account. Organic and paid are gathered from
 * different sources and are never added together: organic comes from the
 * account's own Instagram data with the AD surface removed, paid comes from the
 * linked Meta ad account. A missing source is reported as missing, never as 0.
 */
export type ClientMonth = {
  username: string;
  month: string; // YYYY-MM, or the period label for weekly reports
  since: string;
  until: string;
  email: { campaigns: number; delivered: number; opens: number; clicks: number; unsubscribes: number; names: string[] };
  otherPlatforms: string;
  rewards: { campaign: string; views: number; entries: number; leads: number; rewards: number; redeemed: number; referredSales: number; revenue: number }[];
  pinterest: null | { account: string; organic: PinterestOrganic | null; paid: PinterestPaid[]; note: string | null };
  telegram: null | { channel: string; members: number | null; note: string | null };
  linkedin: null | { page: string; organic: LinkedinOrganic | null; note: string | null };
  organic: {
    followersStart: number | null;
    followersEnd: number | null;
    followersNet: number | null;
    views: number | null; // posts, reels, stories, carousels; AD surface excluded
    viewsBySurface: Record<string, number> | null;
    automatedDms: number;
    uniqueLinkClicks: number;
    newContacts: number;
    mercyReplies: number;
    mercyHandoffs: number;
    note: string[];
  };
  paid: null | {
    adAccount: string;
    currency: string;
    spend: number;
    reach: number;
    impressions: number;
    linkClicks: number;
    leads: number;
    messages: number;
    purchases: number;
    instagramAdViews: number | null; // views Instagram counted on the AD surface
  };
  paidNote: string | null;
};

const ORGANIC_SURFACES = new Set(["POST", "REEL", "STORY", "CAROUSEL_CONTAINER", "IGTV", "LIVE"]);

/** Month bounds in Lagos time, as UTC instants and ISO days. */
export function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1) - 60 * 60_000);
  const end = new Date(Date.UTC(y, m, 1) - 60 * 60_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const lastDay = new Date(Date.UTC(y, m, 0));
  const prevEnd = new Date(Date.UTC(y, m - 1, 0));
  const prevStart = new Date(Date.UTC(prevEnd.getUTCFullYear(), prevEnd.getUTCMonth(), 1));
  return { start, end, since: `${month}-01`, until: iso(lastDay), prevSince: iso(prevStart), prevUntil: iso(prevEnd) };
}

/** Any inclusive Lagos-day range, with the equally long period just before it for comparison. */
export function periodBounds(since: string, until: string) {
  const day = 86_400_000;
  const s = Date.parse(`${since}T00:00:00Z`), u = Date.parse(`${until}T00:00:00Z`);
  const len = Math.round((u - s) / day) + 1;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { start: new Date(s - 60 * 60_000), end: new Date(u + day - 60 * 60_000), since, until, prevSince: iso(s - len * day), prevUntil: iso(s - day) };
}

export function previousMonth(now = new Date()) {
  const lagos = new Date(now.getTime() + 60 * 60_000);
  const d = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

export async function clientMonth(instagramAccountId: string, month: string): Promise<ClientMonth> {
  const m = monthBounds(month);
  return clientReport(instagramAccountId, m.since, m.until, month);
}

export async function clientReport(instagramAccountId: string, since: string, until: string, label = `${since} to ${until}`): Promise<ClientMonth> {
  const acct = await prisma.instagramAccount.findUniqueOrThrow({ where: { id: instagramAccountId } });
  const b = periodBounds(since, until);
  const month = label;
  const note: string[] = [];

  const [snaps, dms, clicks, contacts, mercy, emails] = await Promise.all([
    prisma.followerSnapshot.findMany({ where: { instagramAccountId, date: { gte: new Date(`${b.since}T00:00:00Z`), lte: new Date(`${b.until}T00:00:00Z`) } }, orderBy: { date: "asc" }, select: { followersCount: true } }),
    prisma.dmLog.count({ where: { instagramAccountId, status: "SENT", dmSentAt: { gte: b.start, lt: b.end } } }),
    prisma.linkClick.findMany({ where: { instagramAccountId, createdAt: { gte: b.start, lt: b.end } }, select: { recipientHash: true, ipHash: true, trackedLinkId: true } }),
    prisma.contact.count({ where: { instagramAccountId, createdAt: { gte: b.start, lt: b.end } } }),
    prisma.dmAgentTurn.groupBy({ by: ["status"], where: { instagramAccountId, createdAt: { gte: b.start, lt: b.end } }, _count: true }),
    prisma.emailCampaign.findMany({ where: { instagramAccountId, sentAt: { gte: b.start, lt: b.end } }, select: { name: true, sent: true, opens: true, clicks: true, unsubscribes: true } }),
  ]);
  const email = {
    campaigns: emails.length,
    delivered: emails.reduce((t, e) => t + e.sent, 0),
    opens: emails.reduce((t, e) => t + e.opens, 0),
    clicks: emails.reduce((t, e) => t + e.clicks, 0),
    unsubscribes: emails.reduce((t, e) => t + e.unsubscribes, 0),
    names: emails.map((e) => e.name),
  };
  const uniqueClicks = new Set(clicks.map((c) => `${c.trackedLinkId}:${c.recipientHash ?? c.ipHash ?? Math.random()}`)).size;
  const count = (s: string) => mercy.find((r) => r.status === s)?._count ?? 0;

  let surfaces: Record<string, number> | null = null;
  if (acct.provider === "META" && acct.accessToken) {
    // Instagram allows up to 30 days per call, so a 31 day month is read in two halves; views add up.
    const token = decryptToken(acct.accessToken);
    const s0 = Math.floor(b.start.getTime() / 1000), s2 = Math.floor(b.end.getTime() / 1000), s1 = Math.floor((s0 + s2) / 2);
    const halves = await Promise.all([getViewsBySurface(token, acct.instagramId, s0, s1).catch(() => null), getViewsBySurface(token, acct.instagramId, s1, s2).catch(() => null)]);
    if (halves[0] && halves[1]) {
      surfaces = { ...halves[0] };
      for (const [k, v] of Object.entries(halves[1])) surfaces[k] = (surfaces[k] ?? 0) + v;
    }
    if (!surfaces) note.push("Instagram returned no content views for this month, so views are left out rather than shown as zero. Instagram only keeps about 30 days of this data, so the report must run early in the following month.");
  } else note.push("Content views need a direct Instagram connection; this account is connected through Zernio.");
  if (snaps.length < 2) note.push("Not enough daily follower snapshots this month to show follower growth.");

  const organicViews = surfaces ? Object.entries(surfaces).filter(([k]) => ORGANIC_SURFACES.has(k)).reduce((s, [, v]) => s + v, 0) : null;
  const organic = {
    followersStart: snaps[0]?.followersCount ?? null,
    followersEnd: snaps.at(-1)?.followersCount ?? null,
    followersNet: snaps.length >= 2 ? snaps.at(-1)!.followersCount - snaps[0].followersCount : null,
    views: organicViews,
    viewsBySurface: surfaces ? Object.fromEntries(Object.entries(surfaces).filter(([k]) => k !== "AD")) : null,
    automatedDms: dms,
    uniqueLinkClicks: uniqueClicks,
    newContacts: contacts,
    mercyReplies: count("SENT") + count("HANDOFF"),
    mercyHandoffs: count("HANDOFF"),
    note,
  };

  let paid: ClientMonth["paid"] = null;
  let paidNote: string | null = null;
  if (!acct.adAccountId) paidNote = "No Meta ad account is linked to this client, so there is no paid section.";
  else {
    try {
      const [r, list] = await Promise.all([
        getAdsReport(acct.workspaceId, acct.adAccountId, b.since, b.until, b.prevSince, b.prevUntil),
        listAdAccounts(acct.workspaceId).catch(() => []),
      ]);
      const meta = list.find((a) => a.id === acct.adAccountId);
      paid = {
        adAccount: meta?.name ?? acct.adAccountId,
        currency: meta?.currency ?? "",
        spend: r.totals.spend,
        reach: r.totals.reach,
        impressions: r.totals.impressions,
        linkClicks: r.totals.linkClicks,
        leads: r.totals.leads,
        messages: r.totals.messages,
        purchases: r.totals.purchases,
        instagramAdViews: surfaces?.AD ?? null,
      };
    } catch (e) {
      paidNote = `Meta Ads data could not be read (${e instanceof Error ? e.message : "unknown error"}), so the paid section is missing rather than zero.`;
    }
  }
  // Pinterest: the connection saved for this client (by Instagram account, else by client name).
  let pinterest: ClientMonth["pinterest"] = null;
  const pin = await prisma.socialConnection.findFirst({
    where: { workspaceId: acct.workspaceId, platform: "pinterest", OR: [{ instagramAccountId }, { clientName: acct.username }] },
  });
  if (pin) {
    let note: string | null = null;
    let o: PinterestOrganic | null = null;
    let pd: PinterestPaid[] = [];
    try {
      const token = await pinterestAccessToken(pin.id);
      o = await pinterestOrganic(token, since, until).catch((e) => { note = e instanceof Error ? e.message : "Pinterest returned no data"; return null; });
      pd = await pinterestPaid(token, since, until);
    } catch (e) {
      note = e instanceof Error ? e.message : "Pinterest could not be read";
    }
    pinterest = { account: pin.handle ?? pin.name, organic: o, paid: pd, note };
  }
  // LinkedIn Company Page (organic only; LinkedIn ads are never mixed in).
  let linkedin: ClientMonth["linkedin"] = null;
  const li = await prisma.socialConnection.findFirst({
    where: { workspaceId: acct.workspaceId, platform: "linkedin", OR: [{ instagramAccountId }, { clientName: acct.username }] },
  });
  if (li) {
    let note: string | null = null;
    let o: LinkedinOrganic | null = null;
    try {
      const token = await linkedinAccessToken(li.id);
      o = await linkedinOrganic(token, li.externalId, new Date(`${since}T00:00:00+01:00`).getTime(), new Date(`${until}T23:59:59+01:00`).getTime());
    } catch (e) {
      note = e instanceof Error ? e.message : "LinkedIn could not be read";
    }
    linkedin = { page: li.name, organic: o, note };
  }
  let telegram: ClientMonth["telegram"] = null;
  const tg = await prisma.socialConnection.findFirst({
    where: { workspaceId: acct.workspaceId, platform: "telegram", OR: [{ instagramAccountId }, { clientName: acct.username }] },
  });
  if (tg) {
    let members: number | null = null;
    let note: string | null = null;
    try {
      members = await telegramMembers(await telegramToken(tg.id), tg.externalId);
    } catch (e) {
      note = e instanceof Error ? e.message : "Telegram could not be read";
    }
    telegram = { channel: tg.handle ?? tg.name, members, note };
  }
  const otherPlatforms = `Facebook, TikTok, YouTube, X and Threads join this report as each platform's access is approved and connected.${pinterest ? "" : " Pinterest shows here once the client's Pinterest account is connected."}${linkedin ? "" : " LinkedIn shows here once the client's Company Page is connected."}`;
  const rewards = await prisma.$queryRaw<ClientMonth["rewards"]>`SELECT c.title AS campaign,
      coalesce((SELECT sum(v.n) FROM rewards.views v WHERE v.campaign_id=c.id AND v.day BETWEEN ${since}::date AND ${until}::date),0)::int AS views,
      count(e.id) FILTER (WHERE e.state<>'advocate' AND e.dedupe_key NOT LIKE 'reward:%')::int AS entries,
      count(e.id) FILTER (WHERE e.dedupe_key NOT LIKE 'reward:%' AND (e.phone IS NOT NULL OR e.email NOT LIKE 'tel:%'))::int AS leads,
      count(e.id) FILTER (WHERE e.state IN ('issued','redeemed'))::int AS rewards,
      count(e.id) FILTER (WHERE e.state='redeemed')::int AS redeemed,
      count(e.id) FILTER (WHERE e.state='confirmed')::int AS "referredSales",
      coalesce(sum(e.purchase_total) FILTER (WHERE e.state IN ('redeemed','confirmed','counted')),0)::float8 AS revenue
    FROM rewards.campaigns c JOIN rewards.clients cl ON cl.id=c.client_id
    LEFT JOIN rewards.entries e ON e.campaign_id=c.id AND (e.created_at AT TIME ZONE 'Africa/Lagos')::date BETWEEN ${since}::date AND ${until}::date
    WHERE cl.instagram_account_id=${instagramAccountId} AND c.title !~ '^QA( |$)'
    GROUP BY c.id, c.title HAVING count(e.id)>0 OR coalesce((SELECT sum(v.n) FROM rewards.views v WHERE v.campaign_id=c.id AND v.day BETWEEN ${since}::date AND ${until}::date),0)>0`.catch(() => [] as ClientMonth["rewards"]);
  return { username: acct.username, month, since, until, email, otherPlatforms, pinterest, linkedin, telegram, organic, paid, paidNote, rewards };
}

const n = (v: number | null | undefined) => (v == null ? "not available" : Math.round(v).toLocaleString("en-NG"));
const money = (v: number, c: string) => `${c === "NGN" ? "₦" : c ? `${c} ` : ""}${Math.round(v).toLocaleString("en-NG")}`;

export function clientMonthText(r: ClientMonth) {
  const d = (x: string) => new Date(`${x}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const label = /^\d{4}-\d{2}$/.test(r.month) ? new Date(`${r.month}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : `${d(r.since)} to ${d(r.until)}`;
  const o = r.organic;
  const lines = [
    `@${r.username}: results for ${label}`,
    ``,
    `ORGANIC (Instagram, ads excluded)`,
    `Followers: ${n(o.followersStart)} to ${n(o.followersEnd)}${o.followersNet == null ? "" : ` (${o.followersNet >= 0 ? "+" : ""}${o.followersNet})`}`,
    `Content views: ${n(o.views)}${o.viewsBySurface ? ` (${Object.entries(o.viewsBySurface).map(([k, v]) => `${k.toLowerCase().replace("_container", "").replace("igtv", "video")} ${n(v)}`).join(", ")})` : ""}`,
    `Automated DMs sent: ${n(o.automatedDms)}`,
    `People who clicked a link: ${n(o.uniqueLinkClicks)}`,
    `New contacts captured: ${n(o.newContacts)}`,
    ...(o.mercyReplies ? [`Mercy replies: ${n(o.mercyReplies)}, leads handed to the team: ${n(o.mercyHandoffs)}`] : []),
    ...o.note.map((x) => `Note: ${x}`),
    ``,
    `PAID (Meta Ads, reported separately and never added to organic)`,
  ];
  if (r.paid) {
    const p = r.paid;
    lines.push(
      `Ad account: ${p.adAccount}`,
      `Spend: ${money(p.spend, p.currency)}`,
      `Paid reach: ${n(p.reach)}  Impressions: ${n(p.impressions)}`,
      `Link clicks: ${n(p.linkClicks)}  Leads: ${n(p.leads)}  Messages started: ${n(p.messages)}${p.purchases ? `  Purchases: ${n(p.purchases)}` : ""}`,
      ...(p.leads ? [`Cost per lead: ${money(p.spend / p.leads, p.currency)}`] : []),
      ...(p.instagramAdViews != null ? [`Ad views counted on Instagram: ${n(p.instagramAdViews)}`] : []),
    );
  } else lines.push(r.paidNote ?? "No paid data.");
  const e = r.email;
  lines.push(``, `EMAIL`, e.campaigns ? `${e.campaigns} campaign${e.campaigns > 1 ? "s" : ""} sent (${e.names.join(", ")}): ${n(e.delivered)} delivered, ${n(e.opens)} opens, ${n(e.clicks)} clicks, ${n(e.unsubscribes)} unsubscribes` : `No email campaigns sent for this client in this period.`);
  if (r.pinterest) {
    const p = r.pinterest;
    lines.push(``, `PINTEREST (@${p.account})`);
    if (p.organic) {
      const o = p.organic;
      lines.push(`Organic: ${n(o.impressions)} impressions, ${n(o.engagements)} engagements, ${n(o.saves)} saves, ${n(o.pinClicks)} Pin clicks, ${n(o.outboundClicks)} clicks to the website`);
    } else lines.push(`Organic: not available${p.note ? ` (${p.note})` : ""}`);
    if (p.paid.length) {
      for (const a of p.paid) {
        lines.push(a.spend || a.impressions ? `Paid, ${a.adAccount} (reported separately): ${money(a.spend, a.currency)} spent, ${n(a.impressions)} impressions, ${n(a.clicks)} clicks, ${n(a.outboundClicks)} clicks to the website, ${n(a.saves)} saves` : `Paid, ${a.adAccount}: no ad activity in this period`);
      }
    } else lines.push(`Paid: no Pinterest ad account connected`);
  }
  if (r.linkedin) {
    const l = r.linkedin;
    lines.push(``, `LINKEDIN (${l.page}, organic only)`);
    if (l.organic) {
      const o = l.organic;
      lines.push(`Followers: ${n(o.followers)}  Impressions: ${n(o.impressions)}  Clicks: ${n(o.clicks)}  Reactions: ${n(o.reactions)}  Comments: ${n(o.comments)}  Shares: ${n(o.shares)}`);
    } else lines.push(`Organic: not available${l.note ? ` (${l.note})` : ""}`);
    lines.push(`Paid: LinkedIn ads are not part of this report`);
  }
  if (r.telegram) {
    lines.push(``, `TELEGRAM (${r.telegram.channel})`, r.telegram.members != null ? `Members today: ${n(r.telegram.members)}` : `Members: not available${r.telegram.note ? ` (${r.telegram.note})` : ""}`);
  }
  if (r.rewards?.length) {
    lines.push(``, `REWARDS CAMPAIGNS`);
    for (const c of r.rewards) lines.push(`${c.campaign}: ${n(c.views)} page views, ${n(c.entries)} entries, ${n(c.leads)} leads with contact details, ${n(c.rewards)} rewards given, ${n(c.redeemed)} redeemed${c.referredSales ? `, ${n(c.referredSales)} referred sales` : ""}${c.revenue ? `, ${money(c.revenue, "NGN")} in sales recorded` : ""}`);
  }
  lines.push(``, `OTHER PLATFORMS`, r.otherPlatforms);
  return lines.join("\n");
}

/** Who gets reports: the workspace's report list (Faith, Loveth), else every member. */
export async function reportRecipients(workspaceId: string) {
  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { reportEmails: true } });
  const set = (ws?.reportEmails ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return set.length ? set : workspaceEmails(workspaceId);
}

/** Email last month's report for every connected client account to the workspace team for review. */
export async function sendClientMonthlyReports(month = previousMonth()) {
  const accounts = await prisma.instagramAccount.findMany({ select: { id: true, workspaceId: true, username: true } });
  const byWs = new Map<string, string[]>();
  for (const a of accounts) {
    try {
      const text = clientMonthText(await clientMonth(a.id, month));
      byWs.set(a.workspaceId, [...(byWs.get(a.workspaceId) ?? []), text]);
    } catch (e) {
      byWs.set(a.workspaceId, [...(byWs.get(a.workspaceId) ?? []), `@${a.username}: report failed (${e instanceof Error ? e.message : "error"})`]);
    }
  }
  for (const [ws, parts] of byWs) {
    await sendEmail(await reportRecipients(ws), `Client monthly reports: ${month}`, `Review each client's numbers, write their summary and press Approve on https://automations.blizsocials.com/reports/monthly. A client only sees a month in their portal after it is approved.\n\n${parts.join("\n\n--------------------\n\n")}`);
  }
  return accounts.length;
}
