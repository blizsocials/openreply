import { askWeb, canAskWeb } from "@/lib/ops/ask-web";

/**
 * Sends a lead to the Academy Client Relations tracker (academy_crm_channel_intake).
 * One record per person: the Academy matches by phone or email and adds a
 * "contacted again" note instead of a duplicate. Needs ACADEMY_INTAKE_KEY.
 */
const RPC = "https://yopqntatjdtyqihldfcw.supabase.co/rest/v1/rpc/academy_crm_channel_intake";
const PUBLIC_KEY = "sb_publishable_ewwEl0482prRb5xhO-bDXw_C75-ZUhb";

export type AcademyChannelLead = {
  channel: "whatsapp" | "phone" | "instagram" | "lead_ad" | "other";
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  handle?: string | null;
  company?: string | null;
  service?: string | null;
  message?: string | null;
  source: string;
  ref: string;
};

export async function sendLeadToAcademy(lead: AcademyChannelLead): Promise<boolean> {
  const key = process.env.ACADEMY_INTAKE_KEY;
  if (!key) return canAskWeb() ? askWeb<boolean>("academy", { lead }) : false;
  const res = await fetch(RPC, {
    method: "POST",
    headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_key: key, p_data: lead }),
  });
  if (!res.ok) console.warn("[Academy intake]", res.status, (await res.text()).slice(0, 200));
  return res.ok;
}
