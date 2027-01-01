import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken } from "@/lib/meta/oauth";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";

/**
 * Blizsocials Ads tools: manage, bulk launch, creative scoring, hygiene
 * monitor, change log and performance alerts. Uses the Facebook user token
 * saved at connect (ads_read, ads_management, pages_manage_ads).
 */

const V = () => getMetaGraphApiVersion();

export async function tokenFor(workspaceId: string): Promise<string> {
  const c = await prisma.socialConnection.findFirst({
    where: { workspaceId, platform: "meta_ads" },
    orderBy: { updatedAt: "desc" },
  });
  if (!c) throw new Error("Reconnect Facebook to switch on Ads");
  return decryptToken(c.accessToken);
}

export async function call<T>(token: string, path: string, params: Record<string, string> = {}, method: "GET" | "POST" = "GET"): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${V()}/${path.replace(/^\//, "")}`);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) (method === "GET" ? url.searchParams : body).set(k, v);
  (method === "GET" ? url.searchParams : body).set("access_token", token);
  const res = await fetch(url.toString(), method === "POST" ? { method, body, cache: "no-store" } : { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  const err = (data as { error?: { message?: string; error_user_msg?: string; code?: number } }).error;
  if (!res.ok || err) throw new Error(err?.error_user_msg || err?.message || `Meta request failed (${res.status})`);
  return data as T;
}

export async function all<T>(token: string, path: string, params: Record<string, string>, cap = 1000): Promise<T[]> {
  const out: T[] = [];
  let page = await call<{ data: T[]; paging?: { next?: string } }>(token, path, { limit: "200", ...params });
  out.push(...page.data);
  while (page.paging?.next && out.length < cap) {
    const res = await fetch(page.paging.next, { cache: "no-store" });
    page = await res.json();
    if (!Array.isArray(page.data)) break;
    out.push(...page.data);
  }
  return out;
}

export const act = (id: string) => {
  if (!/^act_\d+$/.test(id)) throw new Error("Choose an ad account");
  return id;
};

/* ---------------- Manage ---------------- */

export type ManagedAdSet = { id: string; name: string; status: string; effective: string; dailyBudget: number | null; spend: number; results: number };
export type ManagedCampaign = ManagedAdSet & { objective: string; adsets: ManagedAdSet[] };

const RESULT_TYPES = ["omni_purchase", "purchase", "lead", "onsite_conversion.messaging_conversation_started_7d"];
export function results(actions?: { action_type: string; value: string }[]) {
  if (!actions) return 0;
  for (const t of RESULT_TYPES) {
    const a = actions.find((x) => x.action_type === t);
    if (a) return Number(a.value) || 0;
  }
  return 0;
}

export async function listStructure(workspaceId: string, accountId: string): Promise<ManagedCampaign[]> {
  const token = await tokenFor(workspaceId);
  const id = act(accountId);
  const ins = "insights.date_preset(last_7d){spend,actions}";
  const [camps, sets] = await Promise.all([
    all<Raw>(token, `${id}/campaigns`, { fields: `id,name,status,effective_status,objective,daily_budget,${ins}`, effective_status: JSON.stringify(["ACTIVE", "PAUSED", "WITH_ISSUES", "IN_PROCESS"]) }, 300),
    all<Raw & { campaign_id: string }>(token, `${id}/adsets`, { fields: `id,name,status,effective_status,daily_budget,campaign_id,${ins}`, effective_status: JSON.stringify(["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED", "WITH_ISSUES", "IN_PROCESS"]) }, 600),
  ]);
  const shape = (r: Raw): ManagedAdSet => ({
    id: r.id,
    name: r.name,
    status: r.status,
    effective: r.effective_status,
    dailyBudget: r.daily_budget ? Number(r.daily_budget) / 100 : null,
    spend: Number(r.insights?.data?.[0]?.spend ?? 0),
    results: results(r.insights?.data?.[0]?.actions),
  });
  return camps
    .map((c) => ({ ...shape(c), objective: c.objective ?? "", adsets: sets.filter((s) => s.campaign_id === c.id).map(shape) }))
    .sort((a, b) => b.spend - a.spend);
}
type Raw = { id: string; name: string; status: string; effective_status: string; objective?: string; daily_budget?: string; insights?: { data?: { spend?: string; actions?: { action_type: string; value: string }[] }[] } };

export async function setStatus(workspaceId: string, objectId: string, status: "ACTIVE" | "PAUSED") {
  const token = await tokenFor(workspaceId);
  await call(token, objectId, { status }, "POST");
}

export async function setDailyBudget(workspaceId: string, objectId: string, amount: number) {
  if (!(amount > 0)) throw new Error("Enter a budget above zero");
  const token = await tokenFor(workspaceId);
  await call(token, objectId, { daily_budget: String(Math.round(amount * 100)) }, "POST");
}

/* ---------------- Pages for launching ---------------- */

export async function listPages(workspaceId: string) {
  const token = await tokenFor(workspaceId);
  const pages = await all<{ id: string; name: string; instagram_business_account?: { id: string; username?: string } }>(token, "me/accounts", { fields: "id,name,instagram_business_account{id,username}" }, 300);
  return pages.map((p) => ({ id: p.id, name: p.name, instagramId: p.instagram_business_account?.id ?? null, instagram: p.instagram_business_account?.username ?? null }));
}

/* ---------------- Bulk launcher ---------------- */

export type LaunchRow = {
  name: string;
  mediaUrl: string;
  kind: "image" | "video";
  primaryText: string;
  headline: string;
  link: string;
  cta: string;
};

export const NO_ENHANCEMENTS = JSON.stringify({
  creative_features_spec: Object.fromEntries(
    ["image_touchups", "text_optimizations", "inline_comment", "image_templates", "video_auto_crop", "image_brightness_and_contrast", "enhance_cta", "adapt_to_placement", "image_uncrop", "description_automation", "add_text_overlay"].map((k) => [k, { enroll_status: "OPT_OUT" }])
  ),
});

export async function waitForThumb(token: string, videoId: string): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const v = await call<{ picture?: string; status?: { video_status?: string } }>(token, videoId, { fields: "picture,status" });
    if (v.picture && v.status?.video_status === "ready") return v.picture;
    if (v.status?.video_status === "error") throw new Error("Meta could not process this video");
    await new Promise((r) => setTimeout(r, 5000));
  }
  const v = await call<{ picture?: string }>(token, videoId, { fields: "picture" });
  if (v.picture) return v.picture;
  throw new Error("The video is still processing on Meta. Try this row again in a minute");
}

export async function launchOne(workspaceId: string, opts: { accountId: string; adsetId: string; pageId: string; instagramId?: string | null; goLive: boolean; row: LaunchRow }) {
  const token = await tokenFor(workspaceId);
  const id = act(opts.accountId);
  const { row } = opts;
  if (!/^https:\/\//.test(row.link)) throw new Error("Each ad needs a link starting with https://");
  const cta = { type: row.cta || "LEARN_MORE", value: { link: row.link } };
  let story: Record<string, unknown>;
  if (row.kind === "image") {
    const bytes = Buffer.from(await (await fetch(row.mediaUrl)).arrayBuffer()).toString("base64");
    const up = await call<{ images: Record<string, { hash: string }> }>(token, `${id}/adimages`, { bytes }, "POST");
    const hash = Object.values(up.images)[0]?.hash;
    if (!hash) throw new Error("Image upload to Meta failed");
    story = { page_id: opts.pageId, link_data: { image_hash: hash, link: row.link, message: row.primaryText, name: row.headline, call_to_action: cta } };
  } else {
    const vid = await call<{ id: string }>(token, `${id}/advideos`, { file_url: row.mediaUrl, name: row.name }, "POST");
    const thumb = await waitForThumb(token, vid.id);
    story = { page_id: opts.pageId, video_data: { video_id: vid.id, image_url: thumb, message: row.primaryText, title: row.headline, call_to_action: cta } };
  }
  if (opts.instagramId) story.instagram_user_id = opts.instagramId;

  const base = { name: row.name, object_story_spec: JSON.stringify(story) };
  let creative: { id: string };
  try {
    creative = await call<{ id: string }>(token, `${id}/adcreatives`, { ...base, degrees_of_freedom_spec: NO_ENHANCEMENTS }, "POST");
  } catch {
    // Some accounts reject one of the enhancement names; fall back to the plain creative.
    creative = await call<{ id: string }>(token, `${id}/adcreatives`, base, "POST");
  }
  const ad = await call<{ id: string }>(token, `${id}/ads`, {
    name: row.name,
    adset_id: opts.adsetId,
    creative: JSON.stringify({ creative_id: creative.id }),
    status: opts.goLive ? "ACTIVE" : "PAUSED",
  }, "POST");
  return { adId: ad.id };
}

/* ---------------- Creative scoring ---------------- */

export type ScoredCreative = { id: string; name: string; thumb: string | null; status: string; spend: number; ctr: number | null; costPerResult: number | null; results: number; score: number; verdict: string };

export async function scoreCreatives(workspaceId: string, accountId: string): Promise<ScoredCreative[]> {
  const token = await tokenFor(workspaceId);
  const id = act(accountId);
  const ads = await all<{ id: string; name: string; effective_status: string; creative?: { thumbnail_url?: string; image_url?: string }; insights?: { data?: { spend?: string; impressions?: string; inline_link_clicks?: string; actions?: { action_type: string; value: string }[] }[] } }>(
    token,
    `${id}/ads`,
    { fields: "id,name,effective_status,creative{thumbnail_url,image_url},insights.date_preset(last_90d){spend,impressions,inline_link_clicks,actions}" },
    400
  );
  const rows = ads
    .map((a) => {
      const i = a.insights?.data?.[0];
      const spend = Number(i?.spend ?? 0);
      const imp = Number(i?.impressions ?? 0);
      const clicks = Number(i?.inline_link_clicks ?? 0);
      const r = results(i?.actions);
      return { id: a.id, name: a.name, thumb: a.creative?.thumbnail_url ?? a.creative?.image_url ?? null, status: a.effective_status, spend, results: r, ctr: imp ? (clicks / imp) * 100 : null, costPerResult: r ? spend / r : null };
    })
    .filter((r) => r.spend > 0);
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };
  const mCtr = median(rows.map((r) => r.ctr ?? 0).filter(Boolean));
  const mCpr = median(rows.map((r) => r.costPerResult ?? 0).filter(Boolean));
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  return rows
    .map((r) => {
      const ctrPart = mCtr && r.ctr != null ? Math.min(2, r.ctr / mCtr) : 0.5; // 0 to 2, 1 = account average
      const cprPart = mCpr && r.costPerResult != null ? Math.min(2, mCpr / r.costPerResult) : r.results ? 1 : 0.3;
      const confidence = Math.min(1, r.spend / Math.max(1, mCpr * 3 || 1));
      const raw = (cprPart * 0.65 + ctrPart * 0.35) * 50; // 50 = average
      const score = clamp(50 + (raw - 50) * (0.5 + confidence / 2));
      const verdict = score >= 75 ? "Winner, scale it" : score >= 55 ? "Above average" : score >= 40 ? "Average, keep testing" : "Weak, pause or rework";
      return { ...r, score, verdict };
    })
    .sort((a, b) => b.score - a.score);
}

/* ---------------- Hygiene monitor ---------------- */

export async function hygiene(workspaceId: string, accountId: string) {
  const token = await tokenFor(workspaceId);
  const id = act(accountId);
  const [ads, acct] = await Promise.all([
    all<{ id: string; name: string; effective_status: string; ad_review_feedback?: { global?: Record<string, string> }; insights?: { data?: { spend?: string }[] } }>(
      token,
      `${id}/ads`,
      { fields: "id,name,effective_status,ad_review_feedback,insights.date_preset(last_7d){spend}", effective_status: JSON.stringify(["ACTIVE", "PAUSED", "DISAPPROVED", "WITH_ISSUES", "PENDING_REVIEW", "ADSET_PAUSED", "CAMPAIGN_PAUSED"]) },
      2000
    ),
    call<{ account_status: number; disable_reason?: number; name: string }>(token, id, { fields: "account_status,disable_reason,name" }),
  ]);
  const spendOf = (a: (typeof ads)[number]) => Number(a.insights?.data?.[0]?.spend ?? 0);
  const total = ads.reduce((s, a) => s + spendOf(a), 0);
  const rejected = ads.filter((a) => a.effective_status === "DISAPPROVED" || a.effective_status === "WITH_ISSUES");
  const rate = ads.length ? (rejected.length / ads.length) * 100 : 0;
  const top = [...ads].sort((a, b) => spendOf(b) - spendOf(a)).slice(0, 8).map((a) => ({ id: a.id, name: a.name, status: a.effective_status, spend: spendOf(a), share: total ? (spendOf(a) / total) * 100 : 0 }));
  return {
    accountRestricted: acct.account_status !== 1,
    accountStatus: acct.account_status,
    totalAds: ads.length,
    rejectedCount: rejected.length,
    rejectionRate: rate,
    risk: rate >= 10 ? "high" : rate >= 5 ? "watch" : "healthy",
    rejected: rejected.map((a) => ({ id: a.id, name: a.name, spend: spendOf(a), share: total ? (spendOf(a) / total) * 100 : 0, reasons: Object.entries(a.ad_review_feedback?.global ?? {}).map(([k, v]) => `${k.replace(/_/g, " ").toLowerCase()}: ${v}`) })).sort((a, b) => b.spend - a.spend),
    topSpenders: top,
  };
}

/* ---------------- Change log ---------------- */

export async function changeLog(workspaceId: string, accountId: string, days = 7) {
  const token = await tokenFor(workspaceId);
  const id = act(accountId);
  const since = Math.floor((Date.now() - days * 86400000) / 1000);
  const items = await all<{ actor_name?: string; event_type: string; translated_event_type?: string; event_time: string; object_name?: string; object_type?: string; extra_data?: string }>(
    token,
    `${id}/activities`,
    { fields: "actor_name,event_type,translated_event_type,event_time,object_name,object_type", since: String(since) },
    1000
  );
  const byPerson = new Map<string, number>();
  for (const it of items) byPerson.set(it.actor_name || "Meta (automatic)", (byPerson.get(it.actor_name || "Meta (automatic)") ?? 0) + 1);
  return {
    people: [...byPerson.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    items: items.slice(0, 300).map((it) => ({ who: it.actor_name || "Meta (automatic)", what: it.translated_event_type || it.event_type.replace(/_/g, " "), on: it.object_name ?? "", type: it.object_type ?? "", at: it.event_time })),
  };
}

/* ---------------- Performance alerts (run by the worker every hour) ---------------- */

type HourRow = { hourly_stats_aggregated_by_advertiser_time_zone: string; spend?: string; actions?: { action_type: string; value: string }[] };

export async function alertOnce(workspaceId: string, key: string, level: "WARNING" | "ERROR", message: string, payload: Record<string, unknown>) {
  const since = new Date(Date.now() - 6 * 3600 * 1000);
  const seen = await prisma.operationalEvent.findFirst({
    where: { workspaceId, source: "SYSTEM", createdAt: { gte: since }, payload: { path: ["key"], equals: key } },
  });
  if (seen) return false;
  await prisma.operationalEvent.create({ data: { workspaceId, source: "SYSTEM", level, message, payload: { kind: "ads_alert", key, ...payload } } });
  try {
    const to = await workspaceEmails(workspaceId);
    await sendEmail(to, `${level === "ERROR" ? "Urgent" : "Heads up"}: ${message}`, `${message}\n\nOpen the Ads alerts: https://automations.blizsocials.com/ads?tab=alerts\n\nBlizsocials Automations`);
  } catch (e) {
    console.warn("[Ads monitor] alert email failed:", e instanceof Error ? e.message : e);
  }
  return true;
}

export async function runAdsMonitor() {
  const conns = await prisma.socialConnection.findMany({ where: { platform: "meta_ads" } });
  let raised = 0;
  const lagosHour = (new Date().getUTCHours() + 1) % 24;
  const hygieneHour = [8, 12, 16, 20].includes(lagosHour);
  for (const c of conns) {
    let token: string;
    try {
      token = decryptToken(c.accessToken);
    } catch {
      continue;
    }
    const accounts = await all<{ id: string; name: string; account_status: number }>(token, "me/adaccounts", { fields: "id,name,account_status" }, 60).catch(() => []);
    for (const a of accounts) {
      try {
        if (a.account_status !== 1) {
          if (await alertOnce(c.workspaceId, `restricted:${a.id}`, "ERROR", `${a.name}: ad account is restricted or disabled`, { accountId: a.id })) raised++;
          continue;
        }
        const hours = await all<HourRow>(token, `${a.id}/insights`, { date_preset: "today", fields: "spend,actions", breakdowns: "hourly_stats_aggregated_by_advertiser_time_zone" }, 48).catch(() => []);
        if (hours.length >= 3) {
          const rows = hours.map((h) => ({ spend: Number(h.spend ?? 0), res: results(h.actions) }));
          const last = rows[rows.length - 2]; // last complete hour
          const before = rows.slice(0, -2);
          const bSpend = before.reduce((s, r) => s + r.spend, 0);
          const bRes = before.reduce((s, r) => s + r.res, 0);
          const avgSpend = bSpend / Math.max(1, before.length);
          if (bRes > 0 && last.res > 0) {
            const prev = bSpend / bRes, now = last.spend / last.res;
            const pct = Math.round(((now - prev) / prev) * 100);
            if (pct >= 50 && last.spend > avgSpend * 0.5) {
              if (await alertOnce(c.workspaceId, `cpa:${a.id}:${new Date().toISOString().slice(0, 13)}`, "WARNING", `${a.name}: cost per result up ${pct}% in the last hour`, { accountId: a.id, now, prev })) raised++;
            }
          } else if (last.res === 0 && avgSpend > 0 && last.spend > avgSpend * 1.5) {
            if (await alertOnce(c.workspaceId, `burn:${a.id}:${new Date().toISOString().slice(0, 13)}`, "WARNING", `${a.name}: spent ${last.spend.toFixed(0)} in the last hour with no results`, { accountId: a.id })) raised++;
          }
          if (avgSpend > 0 && last.spend > avgSpend * 2) {
            if (await alertOnce(c.workspaceId, `spend:${a.id}:${new Date().toISOString().slice(0, 13)}`, "WARNING", `${a.name}: spend doubled in the last hour`, { accountId: a.id })) raised++;
          }
        }
        if (hygieneHour) {
          const h = await hygiene(c.workspaceId, a.id);
          for (const r of h.rejected.filter((x) => x.share >= 10)) {
            if (await alertOnce(c.workspaceId, `toprejected:${r.id}`, "ERROR", `${a.name}: top ad rejected (${r.name}, ${Math.round(r.share)}% of spend)`, { accountId: a.id, adId: r.id })) raised++;
          }
          // Urgent and fatigue items from the Today checks (spend limit, unpaid balance, tired creatives).
          const { getToday } = await import("@/lib/meta/ads-insights");
          const today = await getToday(c.workspaceId, a.id).catch(() => null);
          for (const rec of today?.recs.filter((r) => r.severity === "urgent" || r.title.startsWith("Creative fatigue")) ?? []) {
            if (await alertOnce(c.workspaceId, `today:${a.id}:${rec.title}:${new Date().toISOString().slice(0, 10)}`, rec.severity === "urgent" ? "ERROR" : "WARNING", `${a.name}: ${rec.title}. ${rec.why}`, { accountId: a.id })) raised++;
          }
          if (h.rejectionRate >= 5) {
            if (await alertOnce(c.workspaceId, `rate:${a.id}:${new Date().toISOString().slice(0, 10)}`, h.rejectionRate >= 10 ? "ERROR" : "WARNING", `${a.name}: rejection rate ${h.rejectionRate.toFixed(1)}%, account at risk`, { accountId: a.id })) raised++;
          }
        }
      } catch (e) {
        console.warn("[Ads monitor]", a.name, e instanceof Error ? e.message : e);
      }
    }
  }
  return { raised };
}

export async function listAlerts(workspaceId: string) {
  const rows = await prisma.operationalEvent.findMany({
    where: { workspaceId, source: "SYSTEM", payload: { path: ["kind"], equals: "ads_alert" } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map((r: { id: string; level: string; message: string; createdAt: Date; resolvedAt: Date | null }) => ({ id: r.id, level: r.level, message: r.message, at: r.createdAt, resolved: !!r.resolvedAt }));
}

export async function resolveAlert(workspaceId: string, id: string) {
  await prisma.operationalEvent.updateMany({ where: { id, workspaceId }, data: { resolvedAt: new Date() } });
}
