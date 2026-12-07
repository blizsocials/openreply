import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { upsertContact } from "@/lib/growth/contacts";
import { decryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials lead ads: Facebook and Instagram lead form leads land in
 * contacts the moment they arrive (webhook) and are backfilled on demand.
 * Needs the leads_retrieval permission on the Facebook login.
 */

const V = () => getMetaGraphApiVersion();
async function get<T>(token: string, path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${V()}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const r = await fetch(url.toString(), { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error?.message ?? `Meta ${r.status}`);
  return d as T;
}

type Page = { id: string; name: string; access_token: string; instagram_business_account?: { id: string } };
async function pagesFor(workspaceId: string): Promise<Page[]> {
  const c = await prisma.socialConnection.findFirst({ where: { workspaceId, platform: "meta_ads" }, orderBy: { updatedAt: "desc" } });
  if (!c) return [];
  const r = await get<{ data: Page[] }>(decryptToken(c.accessToken), "me/accounts", { fields: "id,name,access_token,instagram_business_account", limit: "200" });
  return r.data;
}

type Lead = { id: string; created_time: string; ad_name?: string; form_id?: string; campaign_name?: string; field_data: { name: string; values: string[] }[] };

async function saveLead(workspaceId: string, page: Page, lead: Lead, formName?: string) {
  const f = (k: string[]) => (lead.field_data ?? []).find((x) => k.includes(x.name.toLowerCase()))?.values?.[0] ?? "";
  const name = f(["full_name", "name"]) || [f(["first_name"]), f(["last_name"])].filter(Boolean).join(" ");
  const client = page.instagram_business_account ? await prisma.instagramAccount.findFirst({ where: { workspaceId, instagramId: page.instagram_business_account.id }, select: { id: true } }) : null;
  const already = await prisma.contactActivity.findFirst({ where: { workspaceId, kind: "lead_ad", meta: { path: ["leadId"], equals: lead.id } } });
  if (already) return false;
  const answers = (lead.field_data ?? []).filter((x) => !["full_name", "name", "first_name", "last_name", "email", "phone_number", "phone"].includes(x.name.toLowerCase())).map((x) => `${x.name.replace(/_/g, " ")}: ${(x.values ?? []).join(", ")}`);
  await upsertContact({
    workspaceId, instagramAccountId: client?.id ?? null, name, email: f(["email"]), phone: f(["phone_number", "phone"]),
    source: "lead_ad", tags: ["lead ad", ...(formName ? [`form: ${formName}`] : [])],
    activity: { kind: "lead_ad", summary: `Filled the lead form${formName ? ` "${formName}"` : ""} on ${page.name}${lead.ad_name ? ` (ad: ${lead.ad_name})` : ""}${answers.length ? `. ${answers.join("; ")}` : ""}`, meta: { leadId: lead.id }, at: new Date(lead.created_time) },
  });
  return true;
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
        const lead = await get<Lead>(page.access_token, ch.value.leadgen_id, { fields: "id,created_time,ad_name,form_id,field_data" }).catch(() => null);
        if (lead) await saveLead(w.workspaceId, page, lead);
      }
    }
  }
}

/** Pull every lead from the last 90 days on every Page, and subscribe Pages to new leads. */
export async function syncLeads(workspaceId: string) {
  const pages = await pagesFor(workspaceId);
  let added = 0, forms = 0;
  const since = Math.floor((Date.now() - 90 * 86400000) / 1000);
  for (const p of pages) {
    await fetch(`https://graph.facebook.com/${V()}/${p.id}/subscribed_apps?subscribed_fields=leadgen&access_token=${p.access_token}`, { method: "POST" }).catch(() => {});
    const fl = await get<{ data: { id: string; name: string }[] }>(p.access_token, `${p.id}/leadgen_forms`, { fields: "id,name", limit: "100" }).catch(() => ({ data: [] }));
    for (const form of fl.data) {
      forms++;
      const leads = await get<{ data: Lead[] }>(p.access_token, `${form.id}/leads`, { fields: "id,created_time,ad_name,field_data", limit: "500", filtering: JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: since }]) }).catch(() => ({ data: [] }));
      for (const l of leads.data) if (await saveLead(workspaceId, p, l, form.name)) added++;
    }
  }
  return { pages: pages.length, forms, added };
}
