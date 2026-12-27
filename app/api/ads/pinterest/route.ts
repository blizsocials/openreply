import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/db/client";
import { pinterestAccessToken, pinterestGet } from "@/lib/connect/pinterest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const API = "https://api.pinterest.com/v5";
const id = (v: unknown) => typeof v === "string" && /^\d{1,18}$/.test(v);
const money = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 100000000;
const micro = (v: number) => Math.round(v * 1_000_000);
const fail = (message: string, status = 400) => NextResponse.json({ success: false, error: message }, { status });

type AdAccount = { id: string; name?: string; currency?: string };
type Collection<T> = { items?: T[]; bookmark?: string };
type Batch<T> = { items?: Array<{ data?: T; errors?: Array<{ message?: string }> }> };
type Entity = { id: string; name?: string; status?: string; objective_type?: string; campaign_id?: string; ad_group_id?: string; pin_id?: string; daily_spend_cap?: number; budget_in_micro_currency?: number };

async function context(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) throw new Error("Unauthorized");
  const connectionId = request.method === "GET" ? request.nextUrl.searchParams.get("connectionId") : (await request.clone().json()).connectionId;
  if (typeof connectionId !== "string") throw new Error("Choose a Pinterest connection");
  const connection = await prisma.socialConnection.findFirst({ where: { id: connectionId, workspaceId, platform: "pinterest" }, select: { id: true } });
  if (!connection) throw new Error("Pinterest connection not found in this workspace");
  const token = await pinterestAccessToken(connection.id);
  const accounts = await pinterestGet<Collection<AdAccount>>("/ad_accounts", token, { page_size: "100" });
  return { token, accounts: accounts.items ?? [] };
}

async function call<T>(path: string, token: string, method: "POST" | "PATCH", payload: unknown): Promise<T> {
  const response = await fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const value = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || !value) throw new Error(value?.message || `Pinterest returned ${response.status}`);
  return value;
}

function created(result: Batch<Entity>) {
  const first = result.items?.[0];
  if (first?.errors?.length) throw new Error(first.errors.map((e) => e.message || "Pinterest rejected this item").join("; "));
  if (!first?.data?.id) throw new Error("Pinterest did not return the new item");
  return first.data;
}

export async function GET(request: NextRequest) {
  try {
    const { token, accounts } = await context(request);
    const accountId = request.nextUrl.searchParams.get("adAccountId");
    if (!accountId) return NextResponse.json({ success: true, data: { accounts } });
    if (!id(accountId) || !accounts.some((a) => a.id === accountId)) return fail("Ad account is not available to this Pinterest connection", 403);
    const base = `/ad_accounts/${accountId}`;
    const [campaigns, groups, ads] = await Promise.all([
      pinterestGet<Collection<Entity>>(`${base}/campaigns`, token, { page_size: "100" }),
      pinterestGet<Collection<Entity>>(`${base}/ad_groups`, token, { page_size: "100" }),
      pinterestGet<Collection<Entity>>(`${base}/ads`, token, { page_size: "100" }),
    ]);
    return NextResponse.json({ success: true, data: { accounts, campaigns: campaigns.items ?? [], groups: groups.items ?? [], ads: ads.items ?? [], hasMore: Boolean(campaigns.bookmark || groups.bookmark || ads.bookmark) } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pinterest did not answer";
    return fail(message, message === "Unauthorized" ? 401 : 502);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const { token, accounts } = await context(request);
    const accountId = body.adAccountId;
    if (!id(accountId) || !accounts.some((a) => a.id === accountId)) return fail("Ad account is not available to this Pinterest connection", 403);
    const base = `/ad_accounts/${accountId}`;
    let result: Entity;
    if (body.action === "createCampaign") {
      if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 100) return fail("Enter a campaign name under 100 characters");
      if (!["AWARENESS", "CONSIDERATION", "SALES"].includes(String(body.objective))) return fail("Choose an objective");
      if (!money(body.dailyBudget)) return fail("Enter a valid daily budget");
      result = created(await call<Batch<Entity>>(`${base}/campaigns`, token, "POST", [{ name: body.name.trim(), objective_type: body.objective, status: "DRAFT", daily_spend_cap: micro(body.dailyBudget as number) }]));
    } else if (body.action === "createGroup") {
      if (!id(body.campaignId) || typeof body.name !== "string" || !body.name.trim() || !money(body.dailyBudget)) return fail("Choose a campaign, name and daily budget");
      result = created(await call<Batch<Entity>>(`${base}/ad_groups`, token, "POST", [{ campaign_id: body.campaignId, name: body.name.trim(), billable_event: "IMPRESSION", budget_in_micro_currency: micro(body.dailyBudget as number), budget_type: "DAILY", status: "DRAFT" }]));
    } else if (body.action === "createAd") {
      if (!id(body.groupId) || !id(body.pinId) || typeof body.name !== "string" || !body.name.trim()) return fail("Choose an ad group, Pin ID and ad name");
      const destination = typeof body.destinationUrl === "string" && body.destinationUrl ? body.destinationUrl : undefined;
      if (destination && !/^https:\/\//i.test(destination)) return fail("Destination must begin with https://");
      result = created(await call<Batch<Entity>>(`${base}/ads`, token, "POST", [{ ad_group_id: body.groupId, pin_id: body.pinId, name: body.name.trim(), creative_type: "REGULAR", status: "DRAFT", ...(destination ? { destination_url: destination } : {}) }]));
    } else if (body.action === "setCampaignStatus") {
      if (!id(body.campaignId) || !["ACTIVE", "PAUSED"].includes(String(body.status))) return fail("Choose a campaign and status");
      result = created(await call<Batch<Entity>>(`${base}/campaigns`, token, "PATCH", [{ id: body.campaignId, status: body.status }]));
    } else if (body.action === "setEntityStatus") {
      if (!id(body.entityId) || !["ACTIVE", "PAUSED"].includes(String(body.status)) || !["ad_groups", "ads"].includes(String(body.entityType))) return fail("Choose an ad group or ad and status");
      result = created(await call<Batch<Entity>>(`${base}/${body.entityType}`, token, "PATCH", [{ id: body.entityId, status: body.status }]));
    } else if (body.action === "setCampaignBudget") {
      if (!id(body.campaignId) || !money(body.dailyBudget)) return fail("Choose a campaign and valid budget");
      result = created(await call<Batch<Entity>>(`${base}/campaigns`, token, "PATCH", [{ id: body.campaignId, daily_spend_cap: micro(body.dailyBudget as number) }]));
    } else return fail("Unknown action");
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pinterest did not answer";
    return fail(message, message === "Unauthorized" ? 401 : 502);
  }
}
