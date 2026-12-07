import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials Paid ads: reads Meta ad accounts with the Facebook user token
 * saved when staff connect through Facebook Login (needs the ads_read scope).
 * Paid numbers live here only and are never mixed with organic reports.
 */

const PLATFORM = "meta_ads";

function graph(path: string, token: string, params: Record<string, string> = {}) {
  const url = new URL(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  return url;
}

async function getJson<T>(url: URL): Promise<T> {
  const res = await fetch(url.toString(), { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  const err = (data as { error?: { message?: string; code?: number } }).error;
  if (!res.ok || err) throw new Error(`Meta ${err?.code ?? res.status}: ${err?.message ?? "request failed"}`);
  return data as T;
}

export async function saveMetaAdsToken(workspaceId: string, userToken: string) {
  const me = await getJson<{ id: string; name?: string }>(graph("me", userToken, { fields: "id,name" }));
  const data = {
    name: me.name ?? "Meta ads",
    clientName: "Meta ads",
    accessToken: encryptToken(userToken),
    // Long-lived user tokens last about 60 days.
    expiresAt: new Date(Date.now() + 59 * 24 * 3600 * 1000),
  };
  await prisma.socialConnection.upsert({
    where: { workspaceId_platform_externalId: { workspaceId, platform: PLATFORM, externalId: me.id } },
    update: data,
    create: { ...data, workspaceId, platform: PLATFORM, externalId: me.id },
  });
}

export class AdsNotConnectedError extends Error {}

async function adsToken(workspaceId: string): Promise<string> {
  const c = await prisma.socialConnection.findFirst({
    where: { workspaceId, platform: PLATFORM },
    orderBy: { updatedAt: "desc" },
  });
  if (!c) throw new AdsNotConnectedError("Reconnect Facebook to switch on Paid ads");
  if (c.expiresAt && c.expiresAt.getTime() < Date.now()) {
    throw new AdsNotConnectedError("The Facebook connection for ads has expired. Reconnect Facebook");
  }
  return decryptToken(c.accessToken);
}

export type AdAccount = { id: string; name: string; currency: string; status: number; business?: string };

export async function listAdAccounts(workspaceId: string): Promise<AdAccount[]> {
  const token = await adsToken(workspaceId);
  const out: AdAccount[] = [];
  let url: URL | null = graph("me/adaccounts", token, {
    fields: "id,name,currency,account_status,business{name}",
    limit: "100",
  });
  while (url && out.length < 500) {
    const page: {
      data: { id: string; name: string; currency: string; account_status: number; business?: { name: string } }[];
      paging?: { next?: string };
    } = await getJson(url);
    for (const a of page.data) {
      out.push({ id: a.id, name: a.name, currency: a.currency, status: a.account_status, business: a.business?.name });
    }
    url = page.paging?.next ? new URL(page.paging.next) : null;
  }
  return out;
}

type RawInsight = {
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  frequency?: string;
  actions?: { action_type: string; value: string }[];
  action_values?: { action_type: string; value: string }[];
  date_start?: string;
  campaign_id?: string;
  campaign_name?: string;
  objective?: string;
};

export type AdsMetrics = {
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  linkClicks: number;
  frequency: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  purchases: number;
  purchaseValue: number;
  roas: number | null;
  leads: number;
  messages: number;
};

const sumOf = (list: RawInsight["actions"], types: string[]) => {
  if (!list) return 0;
  // Meta repeats the same purchase under several names; take the first that exists.
  for (const t of types) {
    const hit = list.find((a) => a.action_type === t);
    if (hit) return Number(hit.value) || 0;
  }
  return 0;
};

const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
const LEAD = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];
const MESSAGE = ["onsite_conversion.messaging_conversation_started_7d"];

function toMetrics(r: RawInsight | undefined): AdsMetrics {
  const n = (v?: string) => Number(v ?? 0) || 0;
  const spend = n(r?.spend);
  const impressions = n(r?.impressions);
  const clicks = n(r?.clicks);
  const linkClicks = n(r?.inline_link_clicks);
  const purchaseValue = sumOf(r?.action_values, PURCHASE);
  return {
    spend,
    impressions,
    reach: n(r?.reach),
    clicks,
    linkClicks,
    frequency: r?.frequency ? Number(r.frequency) : null,
    ctr: impressions ? (linkClicks / impressions) * 100 : null,
    cpc: linkClicks ? spend / linkClicks : null,
    cpm: impressions ? (spend / impressions) * 1000 : null,
    purchases: sumOf(r?.actions, PURCHASE),
    purchaseValue,
    roas: spend && purchaseValue ? purchaseValue / spend : null,
    leads: sumOf(r?.actions, LEAD),
    messages: sumOf(r?.actions, MESSAGE),
  };
}

const FIELDS = "spend,impressions,reach,clicks,inline_link_clicks,frequency,actions,action_values";

async function insights(token: string, accountId: string, params: Record<string, string>): Promise<RawInsight[]> {
  const out: RawInsight[] = [];
  let url: URL | null = graph(`${accountId}/insights`, token, { fields: FIELDS, limit: "500", ...params });
  while (url) {
    const page: { data: RawInsight[]; paging?: { next?: string } } = await getJson(url);
    out.push(...page.data);
    url = page.paging?.next ? new URL(page.paging.next) : null;
  }
  return out;
}

const range = (since: string, until: string) => JSON.stringify({ since, until });

export async function getAdsReport(workspaceId: string, accountId: string, since: string, until: string, prevSince: string, prevUntil: string) {
  const token = await adsToken(workspaceId);
  const [total, previous, daily, campaigns, statuses, rejected] = await Promise.all([
    insights(token, accountId, { time_range: range(since, until) }),
    insights(token, accountId, { time_range: range(prevSince, prevUntil) }),
    insights(token, accountId, { time_range: range(since, until), time_increment: "1" }),
    insights(token, accountId, {
      time_range: range(since, until),
      level: "campaign",
      fields: `${FIELDS},campaign_id,campaign_name,objective`,
    }),
    getJson<{ data: { id: string; effective_status: string }[] }>(
      graph(`${accountId}/campaigns`, token, { fields: "id,effective_status", limit: "500" })
    ).catch(() => ({ data: [] })),
    getJson<{ data: { id: string; name: string }[]; summary?: { total_count?: number } }>(
      graph(`${accountId}/ads`, token, {
        fields: "id,name",
        effective_status: JSON.stringify(["DISAPPROVED"]),
        summary: "total_count",
        limit: "25",
      })
    ).catch(() => null),
  ]);

  const status = new Map(statuses.data.map((c) => [c.id, c.effective_status]));
  return {
    totals: toMetrics(total[0]),
    previous: toMetrics(previous[0]),
    daily: daily.map((d) => ({ date: d.date_start ?? "", ...toMetrics(d) })),
    campaigns: campaigns
      .map((c) => ({
        id: c.campaign_id ?? "",
        name: c.campaign_name ?? "",
        objective: c.objective ?? "",
        status: status.get(c.campaign_id ?? "") ?? "UNKNOWN",
        ...toMetrics(c),
      }))
      .sort((a, b) => b.spend - a.spend),
    rejectedAds: rejected
      ? { count: rejected.summary?.total_count ?? rejected.data.length, names: rejected.data.map((a) => a.name).slice(0, 5) }
      : null,
  };
}

export type AdsReport = Awaited<ReturnType<typeof getAdsReport>>;
