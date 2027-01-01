import type { Plan } from "@/lib/ads/plan";
import { act, all, call, NO_ENHANCEMENTS, tokenFor, waitForThumb } from "@/lib/meta/ads-tools";

/**
 * Builds a whole Facebook and Instagram campaign from one plan. The campaign is
 * created PAUSED, with its ad set and ads ready under it, so nothing spends
 * until a person turns the campaign on.
 */
const GOALS: Record<string, { objective: string; optimization: string; destination?: string; cta: string; link?: string; app?: string; page: boolean }> = {
  whatsapp: { objective: "OUTCOME_ENGAGEMENT", optimization: "CONVERSATIONS", destination: "WHATSAPP", cta: "WHATSAPP_MESSAGE", link: "https://api.whatsapp.com/send", app: "WHATSAPP", page: true },
  messenger: { objective: "OUTCOME_ENGAGEMENT", optimization: "CONVERSATIONS", destination: "MESSENGER", cta: "MESSAGE_PAGE", link: "https://fb.com/messenger_doc/", app: "MESSENGER", page: true },
  instagram: { objective: "OUTCOME_ENGAGEMENT", optimization: "CONVERSATIONS", destination: "INSTAGRAM_DIRECT", cta: "INSTAGRAM_MESSAGE", link: "https://www.instagram.com", app: "INSTAGRAM_DIRECT", page: true },
  leads: { objective: "OUTCOME_LEADS", optimization: "LEAD_GENERATION", destination: "ON_AD", cta: "SIGN_UP", page: true },
  website: { objective: "OUTCOME_TRAFFIC", optimization: "LINK_CLICKS", cta: "LEARN_MORE", page: false },
};

export function targetingOf(p: Plan) {
  const geo: Record<string, unknown> = {};
  const countries = p.places.filter((x) => x.type === "country").map((x) => x.key);
  const regions = p.places.filter((x) => x.type === "region").map((x) => ({ key: x.key }));
  const cities = p.places.filter((x) => x.type === "city").map((x) => ({ key: x.key }));
  if (countries.length) geo.countries = countries;
  if (regions.length) geo.regions = regions;
  if (cities.length) geo.cities = cities;
  const narrow = p.interests.length > 0 || p.include.length > 0 || p.ageMin > 25 || p.ageMax < 65 || p.gender !== "all";
  return {
    geo_locations: geo, age_min: p.ageMin, age_max: p.ageMax,
    ...(p.gender === "all" ? {} : { genders: [p.gender === "women" ? 2 : 1] }),
    ...(p.interests.length ? { flexible_spec: [{ interests: p.interests.map(({ id, name }) => ({ id, name })) }] } : {}),
    ...(p.include.length ? { custom_audiences: p.include.map(({ id }) => ({ id })) } : {}),
    ...(p.exclude.length ? { excluded_custom_audiences: p.exclude.map(({ id }) => ({ id })) } : {}),
    // Meta may only look beyond the chosen people when the team left it wide open.
    targeting_automation: { advantage_audience: narrow ? 0 : 1 },
    ...(p.goal === "instagram" ? { publisher_platforms: ["instagram"] } : {}),
  };
}

/** Adds tracking words to the link so website visits can be matched to the ad. */
export function tagged(link: string, campaign: string, ad: string) {
  const u = new URL(link);
  for (const [k, v] of [["utm_source", "meta"], ["utm_medium", "paid_social"], ["utm_campaign", campaign], ["utm_content", ad]]) if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  return u.toString();
}

export async function createMetaCampaign(ws: string, accountId: string, name: string, p: Plan, now = new Date()) {
  const g = GOALS[p.goal];
  if (!g) throw new Error("Choose what you want from the ad");
  const token = await tokenFor(ws), id = act(accountId);
  // Upload everything first. A bad file stops here, before a campaign exists.
  const media: { hash?: string; video?: string; thumb?: string }[] = [];
  for (const v of p.versions) {
    if (v.kind === "image") {
      const f = await fetch(v.mediaUrl);
      if (!f.ok) throw new Error(`Could not read the picture for “${v.name || "this ad"}”. Upload it again.`);
      const up = await call<{ images: Record<string, { hash: string }> }>(token, `${id}/adimages`, { bytes: Buffer.from(await f.arrayBuffer()).toString("base64") }, "POST");
      const hash = Object.values(up.images)[0]?.hash;
      if (!hash) throw new Error("Meta did not accept a picture");
      media.push({ hash });
    } else {
      const vid = await call<{ id: string }>(token, `${id}/advideos`, { file_url: v.mediaUrl, name: v.name || name }, "POST");
      media.push({ video: vid.id, thumb: await waitForThumb(token, vid.id) });
    }
  }
  const campaign = await call<{ id: string }>(token, `${id}/campaigns`, { name, objective: g.objective, status: "PAUSED", special_ad_categories: "[]", bid_strategy: "LOWEST_COST_WITHOUT_CAP", daily_budget: String(Math.round(p.budget * 100)) }, "POST");
  try {
    const start = new Date(now.getTime() + 10 * 60_000);
    const adset = await call<{ id: string }>(token, `${id}/adsets`, {
      name: `${name}: people`, campaign_id: campaign.id, status: "ACTIVE", billing_event: "IMPRESSIONS", optimization_goal: g.optimization, targeting: JSON.stringify(targetingOf(p)), start_time: start.toISOString(),
      ...(p.days ? { end_time: new Date(start.getTime() + p.days * 86_400_000).toISOString() } : {}), ...(g.destination ? { destination_type: g.destination } : {}), ...(g.page ? { promoted_object: JSON.stringify({ page_id: p.pageId }) } : {}),
    }, "POST");
    const adIds: string[] = [];
    for (const [i, v] of p.versions.entries()) {
      const label = v.name || `Ad ${i + 1}`;
      const link = p.goal === "website" ? tagged(p.link, name, label) : p.goal === "leads" ? "https://fb.me/" : g.link!;
      const cta = { type: p.cta && /^[A-Z_]+$/.test(p.cta) ? p.cta : g.cta, value: p.goal === "leads" ? { lead_gen_form_id: p.formId } : { link, ...(g.app ? { app_destination: g.app } : {}) } };
      const welcome: Record<string, string> = g.app && p.greeting ? { page_welcome_message: JSON.stringify({ type: "VISUAL_EDITOR", version: 2, landing_screen_type: "welcome_message", media_type: "text", text_format: { customer_action_type: "autofill_message", message: { text: "Hello! How can we help?", autofill_message: { content: p.greeting } } } }) } : {};
      const m = media[i];
      const story = (greet: Record<string, string>): Record<string, unknown> => ({ page_id: p.pageId, ...(p.instagramId ? { instagram_user_id: p.instagramId } : {}), ...(m.hash
        ? { link_data: { image_hash: m.hash, link, message: v.text, name: v.headline, call_to_action: cta, ...greet } }
        : { video_data: { video_id: m.video, image_url: m.thumb, message: v.text, title: v.headline, call_to_action: cta, ...greet } }) });
      // Some accounts refuse the "no automatic changes" list or the ready-typed first message. The ad matters more than either.
      const tries: Record<string, string>[] = [
        { object_story_spec: JSON.stringify(story(welcome)), degrees_of_freedom_spec: NO_ENHANCEMENTS },
        { object_story_spec: JSON.stringify(story(welcome)) },
        { object_story_spec: JSON.stringify(story({})), degrees_of_freedom_spec: NO_ENHANCEMENTS },
        { object_story_spec: JSON.stringify(story({})) },
      ];
      if (!welcome.page_welcome_message) tries.length = 2;
      let creative: { id: string } | null = null, last: unknown;
      for (const t of tries) { try { creative = await call<{ id: string }>(token, `${id}/adcreatives`, { name: `${name}: ${label}`, ...t }, "POST"); break; } catch (e) { last = e; } }
      if (!creative) throw last;
      adIds.push((await call<{ id: string }>(token, `${id}/ads`, { name: `${name}: ${label}`, adset_id: adset.id, creative: JSON.stringify({ creative_id: creative.id }), status: "ACTIVE" }, "POST")).id);
    }
    return { campaignId: campaign.id, adsetId: adset.id, adIds };
  } catch (e) {
    // Take away the half-built campaign we made a moment ago. It never ran.
    await call(token, campaign.id, { status: "DELETED" }, "POST").catch(() => 0);
    throw e;
  }
}

export async function searchPlaces(ws: string, q: string) {
  const r = await call<{ data: { key: string; name: string; type: string; region?: string; country_name?: string; country_code?: string }[] }>(await tokenFor(ws), "search", { type: "adgeolocation", q: q.trim().slice(0, 60), location_types: JSON.stringify(["country", "region", "city"]), limit: "12" });
  return r.data.filter((x) => ["country", "region", "city"].includes(x.type)).map((x) => ({ key: x.type === "country" ? x.country_code ?? x.key : x.key, name: x.type === "country" ? x.name : `${x.name}${x.region && x.region !== x.name ? `, ${x.region}` : ""}${x.country_code && x.country_code !== "NG" ? `, ${x.country_name}` : ""}`, type: x.type as "country" | "region" | "city" }));
}

export async function leadForms(ws: string, pageId: string) {
  if (!/^\d+$/.test(pageId)) throw new Error("Choose the client's Page");
  const token = await tokenFor(ws);
  const page = await call<{ access_token?: string }>(token, pageId, { fields: "access_token" });
  const forms = await all<{ id: string; name: string; status: string }>(page.access_token ?? token, `${pageId}/leadgen_forms`, { fields: "id,name,status" }, 200);
  return forms.filter((f) => f.status === "ACTIVE").map(({ id, name }) => ({ id, name }));
}

/* ---------- audiences and tracking ---------- */
export type Audience = { id: string; name: string; kind: string; size: number | null; ready: boolean };
const KIND: Record<string, string> = { LOOKALIKE: "People like them", ENGAGEMENT: "Engaged with us", WEBSITE: "Visited the website", CUSTOM: "Customer list", IG_BUSINESS: "Engaged with us", VIDEO: "Watched a video" };
export async function audiences(ws: string, accountId: string) {
  const token = await tokenFor(ws), id = act(accountId);
  const [list, pixels] = await Promise.all([
    all<{ id: string; name: string; subtype?: string; approximate_count_lower_bound?: number; operation_status?: { code: number } }>(token, `${id}/customaudiences`, { fields: "id,name,subtype,approximate_count_lower_bound,operation_status" }, 200),
    all<{ id: string; name: string; last_fired_time?: string }>(token, `${id}/adspixels`, { fields: "id,name,last_fired_time" }, 20).catch(() => []),
  ]);
  return {
    audiences: list.map((a): Audience => ({ id: a.id, name: a.name, kind: KIND[a.subtype ?? ""] ?? "Saved people", size: a.approximate_count_lower_bound && a.approximate_count_lower_bound > 0 ? a.approximate_count_lower_bound : null, ready: !a.operation_status || a.operation_status.code === 200 })),
    pixels: pixels.map((x) => ({ id: x.id, name: x.name, lastSeen: x.last_fired_time ?? null })),
  };
}

export async function makeAudience(ws: string, accountId: string, a: { kind: "instagram" | "page" | "lookalike"; sourceId: string; name: string; days: number; country: string }) {
  const token = await tokenFor(ws), id = act(accountId);
  if (!/^\d+$/.test(a.sourceId)) throw new Error("Choose where these people come from");
  const body: Record<string, string> = a.kind === "lookalike"
    ? { name: a.name, subtype: "LOOKALIKE", origin_audience_id: a.sourceId, lookalike_spec: JSON.stringify({ type: "similarity", ratio: 0.01, country: a.country }) }
    : { name: a.name, prefill: "1", rule: JSON.stringify({ inclusions: { operator: "or", rules: [{ event_sources: [{ id: a.sourceId, type: a.kind === "page" ? "page" : "ig_business" }], retention_seconds: a.days * 86_400, filter: { operator: "and", filters: [{ field: "event", operator: "eq", value: a.kind === "page" ? "page_engaged" : "ig_business_profile_all" }] } }] } }) };
  return call<{ id: string }>(token, `${id}/customaudiences`, body, "POST");
}

/* ---------- every client in one look ---------- */
export type ClientMonth = { id: string; spend: number; results: number; costEach: number | null; lastMonthCost: number | null; error?: string };
type Ins = { data?: { spend?: string; actions?: { action_type: string; value: string }[] }[] };
export async function monthOf(ws: string, ids: string[]): Promise<ClientMonth[]> {
  const token = await tokenFor(ws);
  const { results } = await import("@/lib/meta/ads-tools");
  const out: ClientMonth[] = [];
  const one = async (id: string): Promise<ClientMonth> => {
    try {
      const [a, b] = await Promise.all(["this_month", "last_month"].map((date_preset) => call<Ins>(token, `${act(id)}/insights`, { date_preset, fields: "spend,actions" })));
      const s = Number(a.data?.[0]?.spend ?? 0), r = results(a.data?.[0]?.actions), ls = Number(b.data?.[0]?.spend ?? 0), lr = results(b.data?.[0]?.actions);
      return { id, spend: s, results: r, costEach: r ? s / r : null, lastMonthCost: lr ? ls / lr : null };
    } catch (e) { return { id, spend: 0, results: 0, costEach: null, lastMonthCost: null, error: e instanceof Error ? e.message : "Meta did not answer" }; }
  };
  for (let i = 0; i < ids.length; i += 6) out.push(...(await Promise.all(ids.slice(i, i + 6).map(one))));
  return out;
}
