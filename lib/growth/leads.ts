import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { upsertContact } from "@/lib/growth/contacts";
import { decryptToken } from "@/lib/meta/oauth";
import { academyLeadEnabled, flushAcademyLeads, queueAcademyLead } from "@/lib/growth/academy-leads";

/**
 * Blizsocials lead ads: Facebook and Instagram lead form leads land in
 * contacts the moment they arrive (webhook) and are backfilled on demand.
 * Needs the leads_retrieval permission on the Facebook login.
 */

const V = () => getMetaGraphApiVersion();
async function get<T>(token: string, path: string, params: Record<string, string> = {}, method = "GET"): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${V()}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(12000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error?.message ?? `Meta ${r.status}`);
  return d as T;
}

async function* list<T>(token: string, path: string, params: Record<string, string>) {
  let after: string | undefined;
  do {
    const result: { data: T[]; paging?: { next?: string; cursors?: { after?: string } } } =
      await get(token,path,{ ...params, ...(after ? { after } : {}) });
    for (const item of result.data) yield item;
    const cursor = result.paging?.next ? result.paging?.cursors?.after : undefined;
    if (!cursor || cursor === after) return;
    after = cursor;
  } while (after);
}

type Page = { id: string; name: string; access_token: string; instagram_business_account?: { id: string } };
async function pagesFor(workspaceId: string): Promise<Page[]> {
  const c = await prisma.socialConnection.findFirst({ where: { workspaceId, platform: "meta_ads" }, orderBy: { updatedAt: "desc" } });
  if (!c) return [];
  const pages = [];
  for await (const page of list<Page>(decryptToken(c.accessToken), "me/accounts", { fields: "id,name,access_token,instagram_business_account", limit: "100" })) pages.push(page);
  return pages;
}

type Lead = { id: string; created_time: string; ad_id?: string; ad_name?: string; form_id?: string; campaign_id?: string; campaign_name?: string; field_data: { name: string; values: string[] }[] };
const contactFields = ["id","created_time","ad_name","field_data"];
const attributionFields = ["ad_id","form_id","campaign_id","campaign_name"];

async function getLead(page: Page, id: string) {
  try { return await get<Lead>(page.access_token,id,{ fields: [...contactFields,...attributionFields].join(",") }); }
  catch { return get<Lead>(page.access_token,id,{ fields: [...contactFields,"form_id"].join(",") }); }
}

async function saveLead(workspaceId: string, page: Page, lead: Lead, formName?: string, instant = false) {
  const f = (k: string[]) => (lead.field_data ?? []).find((x) => k.includes(x.name.toLowerCase()))?.values?.[0] ?? "";
  const name = f(["full_name", "name"]) || [f(["first_name"]), f(["last_name"])].filter(Boolean).join(" ");
  const answers = (lead.field_data ?? []).filter((x) => !["full_name", "name", "first_name", "last_name", "email", "phone_number", "phone"].includes(x.name.toLowerCase()));
  const already = await prisma.contactActivity.findFirst({ where: { workspaceId, kind: "lead_ad", meta: { path: ["leadId"], equals: lead.id } } });
  if (!already) {
    const client = page.instagram_business_account ? await prisma.instagramAccount.findFirst({ where: { workspaceId, instagramId: page.instagram_business_account.id }, select: { id: true } }) : null;
    const answerLines = answers.map((x) => `${x.name.replace(/_/g, " ")}: ${(x.values ?? []).join(", ")}`);
    await upsertContact({
      workspaceId, instagramAccountId: client?.id ?? null, name, email: f(["email"]), phone: f(["phone_number", "phone"]),
      source: "lead_ad", tags: ["lead ad", ...(formName ? [`form: ${formName}`] : [])],
      activity: { kind: "lead_ad", summary: `Filled the lead form${formName ? ` "${formName}"` : ""} on ${page.name}${lead.ad_name ? ` (ad: ${lead.ad_name})` : ""}${answerLines.length ? `. ${answerLines.join("; ")}` : ""}`, meta: { leadId: lead.id, pageId: page.id, formId: lead.form_id }, at: new Date(lead.created_time) },
    });
  }
  if (academyLeadEnabled(workspaceId,page.id)) {
    await queueAcademyLead({
      workspaceId, leadId: lead.id, pageId: page.id, pageName: page.name, name,
      email: f(["email","work_email"]), phone: f(["phone_number","phone","work_phone_number"]),
      company: f(["company_name","company","business_name"]), service: f(["service","service_interested_in"]),
      formId: lead.form_id ?? "", formName: formName ?? "", adId: lead.ad_id ?? "", adName: lead.ad_name ?? "",
      campaignId: lead.campaign_id ?? "", campaignName: lead.campaign_name ?? "", submittedAt: lead.created_time,
      answers: answers.slice(0,30).map(x=>({ label:x.name.replace(/_/g," ").slice(0,120), value:(x.values ?? []).join(", ").slice(0,500) })),
    });
    if (instant) await flushAcademyLeads(workspaceId,lead.id);
  }
  return !already;
}

/** Webhook: page "leadgen" change. */
export async function handleLeadgen(payload: { object?: string; entry?: { id: string; changes?: { field?: string; value?: { leadgen_id?: string; page_id?: string } }[] }[] }) {
  if (payload.object !== "page") return;
  for (const e of payload.entry ?? []) {
    for (const ch of e.changes ?? []) {
      if (ch.field !== "leadgen" || !ch.value?.leadgen_id) continue;
      const pageId = ch.value.page_id ?? e.id;
      const workspaces = await prisma.socialConnection.findMany({ where: { platform: "meta_ads" }, select: { workspaceId: true }, distinct: ["workspaceId"] });
      for (const w of workspaces) {
        const page = (await pagesFor(w.workspaceId).catch(() => [])).find((p) => p.id === pageId);
        if (!page) continue;
        const lead = await getLead(page,ch.value.leadgen_id).catch(() => null);
        if (lead) await saveLead(w.workspaceId, page, lead, undefined, true).catch(() => console.warn("Lead form capture needs reconciliation"));
      }
    }
  }
}

async function subscribe(page: Page) {
  const appId = process.env.FACEBOOK_APP_ID;
  if (!appId) return false;
  const path = `${page.id}/subscribed_apps`;
  const { data } = await get<{ data: { id: string; subscribed_fields?: string[] }[] }>(page.access_token,path,{ fields:"id,subscribed_fields" });
  const existing = data.find(app => app.id === appId);
  if (existing?.subscribed_fields?.includes("leadgen")) return true;
  if (existing && !Array.isArray(existing.subscribed_fields)) return false;
  const subscribed_fields = [...(existing?.subscribed_fields ?? []), "leadgen"].join(",");
  const result = await get<{ success: boolean }>(page.access_token,path,{ subscribed_fields },"POST");
  return result.success === true;
}

/** Pull lead forms on connected Pages. The Ads view limits this to approved Academy Pages. */
export async function syncLeads(workspaceId: string, academyOnly = false, days = 90) {
  const pages = (await pagesFor(workspaceId)).filter(p=>!academyOnly || academyLeadEnabled(workspaceId,p.id));
  let added = 0, forms = 0;
  let warnings = 0, subscribed = 0;
  const since = Math.floor((Date.now() - days * 86400000) / 1000);
  for (const p of pages) {
    if (await subscribe(p).catch(() => false)) subscribed++; else warnings++;
    try {
      for await (const form of list<{ id: string; name: string }>(p.access_token,`${p.id}/leadgen_forms`,{ fields:"id,name",limit:"100" })) {
        forms++;
        try {
          const params = { fields: [...contactFields,"ad_id"].join(","), limit:"100", filtering:JSON.stringify([{ field:"time_created",operator:"GREATER_THAN",value:since }]) };
          for await (const l of list<Lead>(p.access_token,`${form.id}/leads`,params)) {
            if (await saveLead(workspaceId,p,{ ...l, form_id:form.id },form.name)) added++;
          }
        } catch { warnings++; }
      }
    } catch { warnings++; }
  }
  if (academyLeadEnabled(workspaceId)) await flushAcademyLeads(workspaceId);
  return { pages: pages.length, forms, added, subscribed, warnings };
}

/**
 * Every hour, every client's lead forms. Meta's instant notice is the fast way in, but it can be switched
 * off on a Page or missed, and a lead nobody sees is worse than no lead. Once, only the Academy's Pages were
 * checked and 245 people who filled clients' forms were never seen.
 */
export async function catchUpLeads() {
  const list = await prisma.socialConnection.findMany({ where: { platform: "meta_ads" }, select: { workspaceId: true }, distinct: ["workspaceId"] });
  let added = 0;
  for (const { workspaceId } of list) {
    const r = await syncLeads(workspaceId, false, 14);
    added += r.added;
    if (r.added) await prisma.operationalEvent.create({ data: { workspaceId, source: "SYSTEM", level: "INFO", message: `${r.added} ${r.added === 1 ? "lead was" : "leads were"} missed by the instant notice and added`, payload: r } }).catch(() => null);
  }
  return added;
}
