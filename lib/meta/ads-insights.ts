import { getMetaGraphApiVersion } from "@/lib/env";
import { tokenFor } from "@/lib/meta/ads-tools";

/**
 * Blizsocials Ads intelligence: results counted the way Ads Manager counts
 * them (by each ad set's optimisation goal), full marketer metrics, funnel,
 * breakdowns, ad-level drill-down, "what to do today" recommendations and
 * format history for pre-launch scoring. Paid only, never mixed with organic.
 */

type Act = { action_type: string; value: string };
type Raw = Record<string, unknown> & {
  ad_id?: string; ad_name?: string; adset_id?: string; adset_name?: string; campaign_id?: string; campaign_name?: string;
  spend?: string; impressions?: string; reach?: string; frequency?: string; clicks?: string; inline_link_clicks?: string;
  actions?: Act[]; action_values?: Act[]; outbound_clicks?: Act[]; video_thruplay_watched_actions?: Act[];
  date_start?: string; age?: string; gender?: string; publisher_platform?: string; platform_position?: string; region?: string; impression_device?: string;
};

const V = () => getMetaGraphApiVersion();
async function get<T>(token: string, path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${V()}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await fetch(url.toString(), { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  const err = (data as { error?: { message?: string } }).error;
  if (!res.ok || err) throw new Error(err?.message || `Meta request failed (${res.status})`);
  return data as T;
}
async function all<T>(token: string, path: string, params: Record<string, string>, cap = 3000): Promise<T[]> {
  const out: T[] = [];
  let page = await get<{ data: T[]; paging?: { next?: string } }>(token, path, { limit: "500", ...params });
  out.push(...page.data);
  while (page.paging?.next && out.length < cap) {
    page = await (await fetch(page.paging.next, { cache: "no-store" })).json();
    if (!Array.isArray(page.data)) break;
    out.push(...page.data);
  }
  return out;
}

/* ---------- Results by optimisation goal ---------- */

export const GOALS: Record<string, { label: string; actions: string[]; field?: "reach" | "impressions" }> = {
  CONVERSATIONS: { label: "Conversations started", actions: ["onsite_conversion.messaging_conversation_started_7d"] },
  LEAD_GENERATION: { label: "Leads", actions: ["lead", "onsite_conversion.lead_grouped"] },
  QUALITY_LEAD: { label: "Leads", actions: ["lead", "onsite_conversion.lead_grouped"] },
  OFFSITE_CONVERSIONS: { label: "Purchases", actions: ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase", "lead", "offsite_conversion.fb_pixel_lead", "complete_registration"] },
  VALUE: { label: "Purchases", actions: ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"] },
  LINK_CLICKS: { label: "Link clicks", actions: ["link_click"] },
  LANDING_PAGE_VIEWS: { label: "Landing page views", actions: ["landing_page_view", "omni_landing_page_view"] },
  THRUPLAY: { label: "ThruPlays", actions: ["video_thruplay"] },
  TWO_SECOND_CONTINUOUS_VIDEO_VIEWS: { label: "Video views", actions: ["video_view"] },
  POST_ENGAGEMENT: { label: "Post engagements", actions: ["post_engagement"] },
  PAGE_LIKES: { label: "Page likes", actions: ["like"] },
  PROFILE_VISIT: { label: "Profile visits", actions: ["onsite_conversion.ig_profile_visit", "ig_profile_visit"] },
  APP_INSTALLS: { label: "App installs", actions: ["mobile_app_install", "app_install"] },
  REACH: { label: "Reach", actions: [], field: "reach" },
  IMPRESSIONS: { label: "Impressions", actions: [], field: "impressions" },
  AD_RECALL_LIFT: { label: "Reach", actions: [], field: "reach" },
};
const FALLBACK_GOAL = "LINK_CLICKS";

const pick = (list: Act[] | undefined, types: string[]) => {
  if (!list) return 0;
  for (const t of types) {
    const a = list.find((x) => x.action_type === t);
    if (a) return Number(a.value) || 0;
  }
  return 0;
};
function resultOf(goal: string, r: Raw) {
  const g = GOALS[goal] ?? GOALS[FALLBACK_GOAL];
  if (g.field) return Number(r[g.field] ?? 0) || 0;
  const thru = goal === "THRUPLAY" ? pick(r.video_thruplay_watched_actions, ["video_view"]) : 0;
  return thru || pick(r.actions, g.actions);
}

export type Metrics = {
  spend: number; impressions: number; reach: number; frequency: number | null; clicks: number; linkClicks: number; outboundClicks: number;
  landingPageViews: number; ctr: number | null; ctrAll: number | null; cpc: number | null; cpm: number | null;
  results: number; costPerResult: number | null; resultLabel: string;
  purchases: number; purchaseValue: number; roas: number | null; aov: number | null; addToCart: number; checkouts: number; leads: number; messages: number;
  video3s: number; thruplays: number; hookRate: number | null; holdRate: number | null; engagements: number;
};

const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
function metrics(r: Raw | undefined, results: number, resultLabel: string): Metrics {
  const n = (k: string) => Number((r?.[k] as string | undefined) ?? 0) || 0;
  const spend = n("spend"), impressions = n("impressions"), clicks = n("clicks"), linkClicks = n("inline_link_clicks");
  const purchases = pick(r?.actions, PURCHASE), purchaseValue = pick(r?.action_values, PURCHASE);
  const video3s = pick(r?.actions, ["video_view"]);
  const thruplays = pick(r?.video_thruplay_watched_actions, ["video_view"]);
  return {
    spend, impressions, reach: n("reach"), frequency: r?.frequency ? Number(r.frequency) : null, clicks, linkClicks,
    outboundClicks: pick(r?.outbound_clicks, ["outbound_click"]),
    landingPageViews: pick(r?.actions, ["landing_page_view", "omni_landing_page_view"]),
    ctr: impressions ? (linkClicks / impressions) * 100 : null, ctrAll: impressions ? (clicks / impressions) * 100 : null,
    cpc: linkClicks ? spend / linkClicks : null, cpm: impressions ? (spend / impressions) * 1000 : null,
    results, costPerResult: results ? spend / results : null, resultLabel,
    purchases, purchaseValue, roas: spend && purchaseValue ? purchaseValue / spend : null, aov: purchases ? purchaseValue / purchases : null,
    addToCart: pick(r?.actions, ["omni_add_to_cart", "add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"]),
    checkouts: pick(r?.actions, ["omni_initiated_checkout", "initiate_checkout", "offsite_conversion.fb_pixel_initiate_checkout"]),
    leads: pick(r?.actions, ["lead", "onsite_conversion.lead_grouped"]),
    messages: pick(r?.actions, ["onsite_conversion.messaging_conversation_started_7d"]),
    video3s, thruplays, hookRate: impressions && video3s ? (video3s / impressions) * 100 : null, holdRate: video3s && thruplays ? (thruplays / video3s) * 100 : null,
    engagements: pick(r?.actions, ["post_engagement"]),
  };
}
function sumRaw(rows: Raw[]): Raw {
  const out: Raw = { spend: "0", impressions: "0", reach: "0", clicks: "0", inline_link_clicks: "0", actions: [], action_values: [], outbound_clicks: [], video_thruplay_watched_actions: [] };
  const add = (k: string, v: unknown) => (out[k] = String((Number(out[k]) || 0) + (Number(v) || 0)));
  const addActs = (k: "actions" | "action_values" | "outbound_clicks" | "video_thruplay_watched_actions", list?: Act[]) => {
    const cur = out[k] as Act[];
    for (const a of list ?? []) {
      const hit = cur.find((x) => x.action_type === a.action_type);
      if (hit) hit.value = String(Number(hit.value) + Number(a.value));
      else cur.push({ ...a });
    }
  };
  for (const r of rows) {
    for (const k of ["spend", "impressions", "reach", "clicks", "inline_link_clicks"]) add(k, r[k]);
    addActs("actions", r.actions); addActs("action_values", r.action_values); addActs("outbound_clicks", r.outbound_clicks); addActs("video_thruplay_watched_actions", r.video_thruplay_watched_actions);
  }
  const imp = Number(out.impressions), reach = Number(out.reach);
  if (reach) out.frequency = String(imp / reach); // reach summed across ads overcounts; frequency here is approximate
  return out;
}

const FIELDS = "spend,impressions,reach,frequency,clicks,inline_link_clicks,outbound_clicks,actions,action_values,video_thruplay_watched_actions";
const range = (since: string, until: string) => JSON.stringify({ since, until });

type AdSetMeta = { id: string; name: string; optimization_goal?: string; daily_budget?: string; effective_status: string; campaign_id: string };
type AdMeta = { id: string; name: string; effective_status: string; creative?: { thumbnail_url?: string; image_url?: string; object_type?: string; body?: string; call_to_action_type?: string; video_id?: string } };

async function structure(token: string, acct: string) {
  const [adsets, ads] = await Promise.all([
    all<AdSetMeta>(token, `${acct}/adsets`, { fields: "id,name,optimization_goal,daily_budget,effective_status,campaign_id" }, 2000),
    all<AdMeta>(token, `${acct}/ads`, { fields: "id,name,effective_status,creative{thumbnail_url,image_url,object_type,body,call_to_action_type,video_id}" }, 3000),
  ]);
  return { adsets: new Map(adsets.map((a) => [a.id, a])), ads: new Map(ads.map((a) => [a.id, a])) };
}

/* ---------- Performance ---------- */

export type Row = Metrics & { id: string; name: string; status: string; goal: string; thumb?: string | null; format?: string; parentId?: string; dailyBudget?: number | null };

export async function getPerformance(workspaceId: string, acct: string, since: string, until: string, prevSince: string, prevUntil: string) {
  if (!/^act_\d+$/.test(acct)) throw new Error("Choose an ad account");
  const token = await tokenFor(workspaceId);
  const tr = range(since, until);
  const [meta, adRows, prevAdRows, daily, acctInfo, ...breaks] = await Promise.all([
    structure(token, acct),
    all<Raw>(token, `${acct}/insights`, { level: "ad", time_range: tr, fields: `ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,${FIELDS}` }),
    all<Raw>(token, `${acct}/insights`, { level: "ad", time_range: range(prevSince, prevUntil), fields: `ad_id,adset_id,${FIELDS}` }),
    all<Raw>(token, `${acct}/insights`, { time_range: tr, time_increment: "1", fields: FIELDS }),
    get<{ currency: string; amount_spent?: string; spend_cap?: string; account_status: number; balance?: string; name: string }>(token, acct, { fields: "currency,amount_spent,spend_cap,account_status,balance,name" }),
    ...[["age", "gender"], ["publisher_platform", "platform_position"], ["region"], ["impression_device"]].map((b) =>
      all<Raw>(token, `${acct}/insights`, { time_range: tr, breakdowns: b.join(","), fields: FIELDS }, 500).catch(() => [] as Raw[])
    ),
  ]);

  const goalOf = (adsetId?: string) => meta.adsets.get(adsetId ?? "")?.optimization_goal ?? FALLBACK_GOAL;
  const labelOf = (goal: string) => (GOALS[goal] ?? GOALS[FALLBACK_GOAL]).label;

  // Main result = the result type that took the most spend.
  const spendByLabel = new Map<string, number>();
  for (const r of adRows) spendByLabel.set(labelOf(goalOf(r.adset_id)), (spendByLabel.get(labelOf(goalOf(r.adset_id))) ?? 0) + Number(r.spend ?? 0));
  const mainLabel = [...spendByLabel.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Link clicks";
  const mainGoal = Object.keys(GOALS).find((g) => GOALS[g].label === mainLabel) ?? FALLBACK_GOAL;
  const resultsByLabel = (rows: Raw[]) => {
    const m = new Map<string, { results: number; spend: number }>();
    for (const r of rows) {
      const l = labelOf(goalOf(r.adset_id));
      const cur = m.get(l) ?? { results: 0, spend: 0 };
      cur.results += resultOf(goalOf(r.adset_id), r);
      cur.spend += Number(r.spend ?? 0);
      m.set(l, cur);
    }
    return m;
  };
  const totalsFor = (rows: Raw[]) => {
    const byL = resultsByLabel(rows).get(mainLabel) ?? { results: 0, spend: 0 };
    const m = metrics(sumRaw(rows), byL.results, mainLabel);
    m.costPerResult = byL.results ? byL.spend / byL.results : null;
    return m;
  };

  // Ad rows, then roll up to ad sets and campaigns.
  const ads: Row[] = adRows.map((r) => {
    const goal = goalOf(r.adset_id);
    const am = meta.ads.get(r.ad_id ?? "");
    return { ...metrics(r, resultOf(goal, r), labelOf(goal)), id: r.ad_id ?? "", name: r.ad_name ?? "", status: am?.effective_status ?? "UNKNOWN", goal, parentId: r.adset_id, thumb: am?.creative?.thumbnail_url ?? am?.creative?.image_url ?? null, format: formatOf(am) };
  });
  const roll = (key: "adset_id" | "campaign_id", nameKey: "adset_name" | "campaign_name") => {
    const groups = new Map<string, Raw[]>();
    for (const r of adRows) groups.set(r[key] as string, [...(groups.get(r[key] as string) ?? []), r]);
    return [...groups.entries()].map(([id, rows]) => {
      const goals = new Set(rows.map((r) => goalOf(r.adset_id)));
      const goal = goals.size === 1 ? [...goals][0] : mainGoal;
      const results = rows.filter((r) => goalOf(r.adset_id) === goal).reduce((s, r) => s + resultOf(goal, r), 0);
      const as = key === "adset_id" ? meta.adsets.get(id) : undefined;
      const campStatus = key === "campaign_id" ? [...meta.adsets.values()].find((a) => a.campaign_id === id)?.effective_status : undefined;
      return {
        ...metrics(sumRaw(rows), results, goals.size === 1 ? labelOf(goal) : `${labelOf(goal)} (mixed goals)`),
        id, name: (rows[0][nameKey] as string) ?? "", goal, status: as?.effective_status ?? campStatus ?? "UNKNOWN",
        parentId: key === "adset_id" ? (rows[0].campaign_id as string) : undefined,
        dailyBudget: as?.daily_budget ? Number(as.daily_budget) / 100 : null,
      } as Row;
    }).sort((a, b) => b.spend - a.spend);
  };

  const mainActs = GOALS[mainGoal];
  const dailyRows = daily.map((d) => {
    const res = mainActs.field ? Number(d[mainActs.field] ?? 0) : mainGoal === "THRUPLAY" ? pick(d.video_thruplay_watched_actions, ["video_view"]) : pick(d.actions, mainActs.actions);
    const spend = Number(d.spend ?? 0);
    return { date: d.date_start ?? "", spend, results: res, costPerResult: res ? spend / res : null, ctr: Number(d.impressions) ? (Number(d.inline_link_clicks ?? 0) / Number(d.impressions)) * 100 : null };
  });

  const breakdown = (rows: Raw[], label: (r: Raw) => string) =>
    rows.map((r) => {
      const res = mainActs.field ? Number(r[mainActs.field] ?? 0) : pick(r.actions, mainActs.actions);
      const m = metrics(r, res, mainLabel);
      return { key: label(r), spend: m.spend, impressions: m.impressions, results: res, costPerResult: m.costPerResult, ctr: m.ctr, cpm: m.cpm };
    }).filter((r) => r.spend > 0).sort((a, b) => b.spend - a.spend);
  const cap = (s?: string) => (s ? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Unknown");

  const spent = Number(acctInfo.amount_spent ?? 0) / 100, capAmt = Number(acctInfo.spend_cap ?? 0) / 100;
  return {
    account: { name: acctInfo.name, currency: acctInfo.currency, status: acctInfo.account_status, spendCap: capAmt || null, capRemaining: capAmt ? capAmt - spent : null },
    mainLabel,
    otherResults: [...resultsByLabel(adRows).entries()].filter(([l]) => l !== mainLabel).map(([label, v]) => ({ label, results: v.results, spend: v.spend })),
    totals: totalsFor(adRows),
    previous: totalsFor(prevAdRows),
    daily: dailyRows,
    campaigns: roll("campaign_id", "campaign_name"),
    adsets: roll("adset_id", "adset_name"),
    ads: ads.sort((a, b) => b.spend - a.spend),
    breakdowns: {
      ageGender: breakdown(breaks[0], (r) => `${r.age} ${r.gender === "female" ? "Women" : r.gender === "male" ? "Men" : "Unknown"}`),
      placement: breakdown(breaks[1], (r) => `${cap(r.publisher_platform)} ${cap(r.platform_position)}`),
      region: breakdown(breaks[2], (r) => r.region ?? "Unknown"),
      device: breakdown(breaks[3], (r) => cap(r.impression_device)),
    },
  };
}
export type Performance = Awaited<ReturnType<typeof getPerformance>>;

function formatOf(am?: AdMeta) {
  const t = am?.creative?.object_type ?? "";
  if (am?.creative?.video_id || t === "VIDEO") return "Video";
  if (t === "PHOTO" || t === "SHARE") return "Image";
  if (t.includes("CAROUSEL") || t === "MULTI_SHARE") return "Carousel";
  return t ? t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, " ") : "Other";
}

/* ---------- Today: what to do now ---------- */

export type Recommendation = {
  severity: "urgent" | "act" | "opportunity" | "info";
  title: string;
  why: string;
  action?: { type: "pause" | "budget"; id: string; value?: number; label: string };
};

const isoDay = (t: number) => new Date(t + 3600000).toISOString().slice(0, 10);

export async function getToday(workspaceId: string, acct: string) {
  const now = Date.now(), D = 86400000;
  const p = await getPerformance(workspaceId, acct, isoDay(now - 6 * D), isoDay(now), isoDay(now - 13 * D), isoDay(now - 7 * D));
  const prevAds = await (async () => {
    const token = await tokenFor(workspaceId);
    return all<Raw>(token, `${acct}/insights`, { level: "ad", time_range: range(isoDay(now - 13 * D), isoDay(now - 7 * D)), fields: "ad_id,impressions,inline_link_clicks" });
  })();
  const prevCtr = new Map(prevAds.map((r) => [r.ad_id, Number(r.impressions) ? (Number(r.inline_link_clicks ?? 0) / Number(r.impressions)) * 100 : null]));
  const recs: Recommendation[] = [];
  const cur = p.account.currency;
  const money = (v: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(v);
  const acctCpr = p.totals.costPerResult;
  const live = (s: string) => s === "ACTIVE";

  if (p.account.status !== 1) recs.push({ severity: "urgent", title: "The ad account is not active", why: p.account.status === 3 ? "Meta shows an unpaid balance. Ads stop until the payment method is fixed in Billing." : "The account is disabled or under review. Open Account Quality in Business Suite." });
  if (p.account.capRemaining != null && p.account.capRemaining < Math.max(1, p.totals.spend / 7) * 3) recs.push({ severity: "urgent", title: "Account spending limit almost reached", why: `Only ${money(p.account.capRemaining)} left before the limit of ${money(p.account.spendCap ?? 0)}. That is about ${Math.max(0, Math.round(p.account.capRemaining / Math.max(1, p.totals.spend / 7)))} days at the current pace. Raise or reset it in Billing.` });

  for (const ad of p.ads.filter((a) => live(a.status) && a.resultLabel === p.mainLabel)) {
    if (!acctCpr) break;
    if (ad.results === 0 && ad.spend >= acctCpr * 2.5) recs.push({ severity: "act", title: `Pause "${ad.name}"`, why: `It spent ${money(ad.spend)} this week with no ${p.mainLabel.toLowerCase()}. The account average is ${money(acctCpr)} each.`, action: { type: "pause", id: ad.id, label: "Pause this ad" } });
    else if (ad.costPerResult && ad.costPerResult >= acctCpr * 1.8 && ad.spend >= acctCpr * 4) recs.push({ severity: "act", title: `"${ad.name}" is expensive`, why: `${money(ad.costPerResult)} per result, ${Math.round((ad.costPerResult / acctCpr - 1) * 100)}% above the account's ${money(acctCpr)}.`, action: { type: "pause", id: ad.id, label: "Pause this ad" } });
    const before = prevCtr.get(ad.id);
    if ((ad.frequency ?? 0) >= 3 && before && ad.ctr != null && ad.ctr <= before * 0.75) recs.push({ severity: "act", title: `Creative fatigue on "${ad.name}"`, why: `People have seen it ${ad.frequency?.toFixed(1)} times on average and click-through fell from ${before.toFixed(2)}% to ${ad.ctr.toFixed(2)}%. Launch a fresh version.` });
  }
  for (const s of p.adsets.filter((a) => live(a.status) && a.dailyBudget)) {
    if (acctCpr && s.costPerResult && s.results >= 5 && s.costPerResult <= acctCpr * 0.7) {
      const nb = Math.round((s.dailyBudget ?? 0) * 1.2);
      recs.push({ severity: "opportunity", title: `Scale "${s.name}"`, why: `${s.results} ${s.resultLabel.toLowerCase()} at ${money(s.costPerResult)} each, ${Math.round((1 - s.costPerResult / acctCpr) * 100)}% cheaper than the account. Raise the budget by 20% (small steps keep Meta's learning stable).`, action: { type: "budget", id: s.id, value: nb, label: `Raise to ${money(nb)}/day` } });
    }
  }
  const t = p.totals, b = p.previous;
  if (t.cpm && b.cpm && t.cpm >= b.cpm * 1.3) recs.push({ severity: "info", title: "Ads cost more to show this week", why: `CPM rose from ${money(b.cpm)} to ${money(t.cpm)} (+${Math.round((t.cpm / b.cpm - 1) * 100)}%). Common in festive season. Watch cost per result before cutting budgets.` });
  if (t.costPerResult && b.costPerResult && t.costPerResult <= b.costPerResult * 0.85) recs.push({ severity: "info", title: "Results are getting cheaper", why: `Cost per ${p.mainLabel.toLowerCase().replace(/s$/, "")} fell from ${money(b.costPerResult)} to ${money(t.costPerResult)}. Good week to test new creatives.` });
  if (!recs.length) recs.push({ severity: "info", title: "Nothing needs you right now", why: "No losing ads, no fatigue, no limits close. We check again every hour." });

  const today = p.daily.find((d) => d.date === isoDay(now));
  const yesterday = p.daily.find((d) => d.date === isoDay(now - D));
  const week = p.daily.reduce((s, d) => s + d.spend, 0);
  return {
    currency: cur, mainLabel: p.mainLabel, recs,
    pacing: { today: today?.spend ?? 0, yesterday: yesterday?.spend ?? 0, weekAvg: week / 7, projectedMonth: (week / 7) * 30, activeBudgets: p.adsets.filter((s) => live(s.status)).reduce((x, s) => x + (s.dailyBudget ?? 0), 0) },
    totals: p.totals, previous: p.previous,
  };
}

/* ---------- Format history, for scoring new creatives before launch ---------- */

export async function formatHistory(workspaceId: string, acct: string) {
  const now = Date.now(), D = 86400000;
  const p = await getPerformance(workspaceId, acct, isoDay(now - 89 * D), isoDay(now), isoDay(now - 179 * D), isoDay(now - 90 * D));
  const groups = new Map<string, { spend: number; results: number; ads: number; ctrSum: number }>();
  for (const a of p.ads.filter((x) => x.resultLabel === p.mainLabel)) {
    const g = groups.get(a.format ?? "Other") ?? { spend: 0, results: 0, ads: 0, ctrSum: 0 };
    g.spend += a.spend; g.results += a.results; g.ads += 1; g.ctrSum += a.ctr ?? 0;
    groups.set(a.format ?? "Other", g);
  }
  return {
    mainLabel: p.mainLabel,
    accountCpr: p.totals.costPerResult,
    formats: [...groups.entries()].map(([format, g]) => ({ format, ads: g.ads, spend: g.spend, results: g.results, costPerResult: g.results ? g.spend / g.results : null, avgCtr: g.ads ? g.ctrSum / g.ads : null })),
  };
}

/** Temporary: raw action types and creative types, to map results correctly. */
export async function debugAds(workspaceId: string, acct: string, since: string, until: string) {
  const token = await tokenFor(workspaceId);
  const meta = await structure(token, acct);
  const rows = await all<Raw>(token, `${acct}/insights`, { level: "ad", time_range: range(since, until), fields: `ad_id,adset_id,${FIELDS}` });
  const info = await get<Record<string, unknown>>(token, acct, { fields: "amount_spent,spend_cap,balance,account_status" });
  return {
    info,
    rows: rows.slice(0, 8).map((r) => ({ goal: meta.adsets.get(r.adset_id ?? "")?.optimization_goal, type: meta.ads.get(r.ad_id ?? "")?.creative?.object_type, actions: (r.actions ?? []).map((a) => `${a.action_type}=${a.value}`) })),
  };
}
