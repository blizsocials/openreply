import { act, all, call, tokenFor } from "@/lib/meta/ads-tools";

/**
 * Promote posts: several existing Instagram posts in one campaign with one
 * budget. Each post becomes its own ad and keeps its likes and comments. Posts
 * that must get money go in their own ad set with a minimum spend, which needs
 * the campaign budget (Advantage campaign budget). Everything is created PAUSED.
 */

export type PromotablePost = { id: string; caption: string; type: string; thumb: string | null; permalink: string; timestamp: string; eligible: boolean | null; reason: string | null };

export async function listPromotablePosts(workspaceId: string, instagramId: string): Promise<PromotablePost[]> {
  if (!/^\d+$/.test(instagramId)) throw new Error("Choose a Page with an Instagram account");
  const token = await tokenFor(workspaceId);
  const base = "id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp";
  type Raw = { id: string; caption?: string; media_type?: string; media_product_type?: string; thumbnail_url?: string; media_url?: string; permalink?: string; timestamp?: string; boost_eligibility_info?: { eligible_to_boost?: boolean; boost_ineligible_reason?: string } };
  let rows: Raw[];
  try {
    rows = await all<Raw>(token, `${instagramId}/media`, { fields: `${base},boost_eligibility_info`, limit: "32" }, 32);
  } catch {
    rows = await all<Raw>(token, `${instagramId}/media`, { fields: base, limit: "32" }, 32);
  }
  return rows.slice(0, 32).map((r) => ({
    id: r.id,
    caption: (r.caption ?? "").slice(0, 140),
    type: r.media_product_type === "REELS" ? "Reel" : r.media_type === "CAROUSEL_ALBUM" ? "Carousel" : r.media_type === "VIDEO" ? "Video" : "Image",
    thumb: r.thumbnail_url ?? (r.media_type === "IMAGE" || r.media_type === "CAROUSEL_ALBUM" ? r.media_url ?? null : null),
    permalink: r.permalink ?? "",
    timestamp: r.timestamp ?? "",
    eligible: r.boost_eligibility_info ? r.boost_eligibility_info.eligible_to_boost !== false : null,
    reason: r.boost_eligibility_info?.boost_ineligible_reason?.replace(/_/g, " ").toLowerCase() ?? null,
  }));
}

export type PromoteGoal = "messages" | "profile" | "engagement" | "reach";
const GOALS: Record<PromoteGoal, { objective: string; optimization: string; destination?: string; label: string }> = {
  messages: { objective: "OUTCOME_ENGAGEMENT", optimization: "CONVERSATIONS", destination: "INSTAGRAM_DIRECT", label: "More DMs" },
  profile: { objective: "OUTCOME_TRAFFIC", optimization: "VISIT_INSTAGRAM_PROFILE", destination: "INSTAGRAM_PROFILE", label: "Profile visits" },
  engagement: { objective: "OUTCOME_ENGAGEMENT", optimization: "POST_ENGAGEMENT", destination: "ON_POST", label: "Likes and comments" },
  reach: { objective: "OUTCOME_AWARENESS", optimization: "REACH", label: "Reach" },
};

export type PromoteInput = {
  accountId: string;
  pageId: string;
  instagramId: string;
  name: string;
  goal: PromoteGoal;
  budgetType: "daily" | "lifetime";
  budget: number; // in the ad account's currency
  startDate: string; // YYYY-MM-DD, Lagos
  endDate?: string | null;
  countries: string[];
  ageMin: number;
  ageMax: number;
  posts: { id: string; minSpend?: number | null }[];
  /** Detailed targeting: interests and behaviours from Meta's search. Empty lets Meta find the audience. */
  interests?: { id: string; name: string }[];
};

export type PromoteResult = { campaignId: string; adsets: number; ads: { postId: string; adId?: string; error?: string }[] };

export async function promotePosts(workspaceId: string, p: PromoteInput): Promise<PromoteResult> {
  const id = act(p.accountId);
  if (!/^\d+$/.test(p.pageId) || !/^\d+$/.test(p.instagramId)) throw new Error("Choose the client's Page and Instagram account");
  if (!p.posts.length) throw new Error("Tick at least one post");
  if (p.posts.length > 30) throw new Error("Promote 30 posts or fewer in one campaign");
  if (!(p.budget > 0)) throw new Error("Enter a budget above zero");
  if (p.budgetType === "lifetime" && !p.endDate) throw new Error("A total budget needs an end date");
  const g = GOALS[p.goal];
  if (!g) throw new Error("Choose a goal");
  const minTotal = p.posts.reduce((t, x) => t + (x.minSpend ?? 0), 0);
  if (minTotal >= p.budget) throw new Error("The minimum spends add up to the whole budget or more; lower them");

  const token = await tokenFor(workspaceId);
  const kobo = (v: number) => String(Math.round(v * 100));
  const startTime = new Date(`${p.startDate}T00:00:00+01:00`);
  const start = (startTime.getTime() < Date.now() ? new Date(Date.now() + 10 * 60_000) : startTime).toISOString();
  const end = p.endDate ? new Date(`${p.endDate}T23:59:00+01:00`).toISOString() : null;
  if (end && Date.parse(end) <= Date.parse(start)) throw new Error("The end date must be after the start date");

  const campaign = await call<{ id: string }>(token, `${id}/campaigns`, {
    name: p.name,
    objective: g.objective,
    status: "PAUSED",
    special_ad_categories: "[]",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    ...(p.budgetType === "daily" ? { daily_budget: kobo(p.budget) } : { lifetime_budget: kobo(p.budget) }),
  }, "POST");

  const targeting = JSON.stringify({
    geo_locations: { countries: p.countries.length ? p.countries : ["NG"] },
    age_min: Math.max(18, Math.min(65, p.ageMin || 18)),
    age_max: Math.max(18, Math.min(65, p.ageMax || 65)),
    publisher_platforms: ["instagram"],
    instagram_positions: ["stream", "story", "reels", "profile_feed"],
    ...(p.interests?.length ? { flexible_spec: [{ interests: p.interests.slice(0, 25).map((i) => ({ id: i.id, name: i.name })) }] } : {}),
    ...(p.interests?.length ? {} : { targeting_automation: { advantage_audience: 1 } }),
  });
  const adsetBase: Record<string, string> = {
    campaign_id: campaign.id,
    // The campaign is off, so nothing spends. One switch on the campaign starts everything.
    status: "ACTIVE",
    billing_event: "IMPRESSIONS",
    optimization_goal: g.optimization,
    targeting,
    start_time: start,
    ...(end ? { end_time: end } : {}),
    ...(g.destination ? { destination_type: g.destination } : {}),
    ...(p.goal === "messages" ? { promoted_object: JSON.stringify({ page_id: p.pageId }) } : {}),
  };
  const minKey = p.budgetType === "daily" ? "daily_min_spend_target" : "lifetime_min_spend_target";

  // Normal posts share one ad set; each must-spend post gets its own with a minimum.
  const groups: { name: string; posts: string[]; min?: number }[] = [];
  const shared = p.posts.filter((x) => !x.minSpend).map((x) => x.id);
  if (shared.length) groups.push({ name: `${p.name}: posts`, posts: shared });
  for (const x of p.posts.filter((x) => x.minSpend)) groups.push({ name: `${p.name}: must spend ${x.id.slice(-5)}`, posts: [x.id], min: x.minSpend! });

  const ads: PromoteResult["ads"] = [];
  for (const grp of groups) {
    const adset = await call<{ id: string }>(token, `${id}/adsets`, { ...adsetBase, name: grp.name, ...(grp.min ? { [minKey]: kobo(grp.min) } : {}) }, "POST");
    for (const postId of grp.posts) {
      try {
        const creative = await call<{ id: string }>(token, `${id}/adcreatives`, {
          name: `${p.name}: post ${postId}`,
          object_id: p.pageId,
          instagram_user_id: p.instagramId,
          source_instagram_media_id: postId,
          ...(p.goal === "messages" ? { call_to_action: JSON.stringify({ type: "INSTAGRAM_MESSAGE", value: { app_destination: "INSTAGRAM_DIRECT" } }) } : {}),
        }, "POST");
        const ad = await call<{ id: string }>(token, `${id}/ads`, { name: `${p.name}: post ${postId}`, adset_id: adset.id, creative: JSON.stringify({ creative_id: creative.id }), status: "ACTIVE" }, "POST");
        ads.push({ postId, adId: ad.id });
      } catch (e) {
        ads.push({ postId, error: e instanceof Error ? e.message : "Meta refused this post" });
      }
    }
  }
  return { campaignId: campaign.id, adsets: groups.length, ads };
}

export const GOAL_LABELS = Object.fromEntries(Object.entries(GOALS).map(([k, v]) => [k, v.label])) as Record<PromoteGoal, string>;

/** Detailed targeting search: interests, behaviours and demographics Meta lets you target. */
export async function searchInterests(workspaceId: string, q: string) {
  if (q.trim().length < 2) return [];
  const token = await tokenFor(workspaceId);
  const r = await call<{ data: { id: string; name: string; audience_size_lower_bound?: number; audience_size_upper_bound?: number; path?: string[]; type?: string }[] }>(token, "search", { type: "adinterest", q: q.trim().slice(0, 60), limit: "15" });
  return r.data.map((x) => ({ id: x.id, name: x.name, size: x.audience_size_upper_bound ?? null, path: (x.path ?? []).slice(0, -1).join(" > ") }));
}

