import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { upsertContact } from "@/lib/growth/contacts";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

/**
 * Blizsocials WhatsApp: WhatsApp Cloud API straight from Meta (no paid
 * middleman). Replies inside the 24-hour customer window: the first 1,000 a month
 * per number are free (billed after that since October 2026); broadcasts
 * use Meta-approved templates and Meta bills them per message.
 */

const V = () => getMetaGraphApiVersion();
async function graph<T>(token: string, path: string, params: Record<string, string> = {}, body?: unknown): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${V()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url.toString(), {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  const err = (data as { error?: { message?: string; error_user_msg?: string } }).error;
  if (!res.ok || err) throw new Error(err?.error_user_msg || err?.message || `WhatsApp request failed (${res.status})`);
  return data as T;
}

async function userToken(workspaceId: string) {
  const c = await prisma.socialConnection.findFirst({ where: { workspaceId, platform: "meta_ads" }, orderBy: { updatedAt: "desc" } });
  if (!c) throw new Error("Connect Facebook first (Ads, Connect Facebook) so we can find your WhatsApp numbers");
  return decryptToken(c.accessToken);
}

/** Every WhatsApp number in the businesses this Facebook profile manages. */
export async function discoverNumbers(workspaceId: string) {
  const token = await userToken(workspaceId);
  const biz = await graph<{ data: { id: string; name: string }[] }>(token, "me/businesses", { fields: "id,name", limit: "100" });
  const out: { businessName: string; wabaId: string; wabaName: string; phoneNumberId: string; display: string; verifiedName: string; quality?: string }[] = [];
  for (const b of biz.data) {
    for (const edge of ["owned_whatsapp_business_accounts", "client_whatsapp_business_accounts"]) {
      const wabas = await graph<{ data: { id: string; name: string }[] }>(token, `${b.id}/${edge}`, { fields: "id,name", limit: "100" }).catch(() => ({ data: [] }));
      for (const w of wabas.data) {
        const nums = await graph<{ data: { id: string; display_phone_number: string; verified_name: string; quality_rating?: string }[] }>(token, `${w.id}/phone_numbers`, { fields: "id,display_phone_number,verified_name,quality_rating" }).catch(() => ({ data: [] }));
        for (const n of nums.data) if (!out.some((o) => o.phoneNumberId === n.id)) out.push({ businessName: b.name, wabaId: w.id, wabaName: w.name, phoneNumberId: n.id, display: n.display_phone_number, verifiedName: n.verified_name, quality: n.quality_rating });
      }
    }
  }
  return out;
}

/** Save a number and subscribe our app to its messages. `token` is optional: a permanent system-user token pasted by Diana. */
export async function connectNumber(workspaceId: string, n: { wabaId: string; phoneNumberId: string; display: string; verifiedName: string; instagramAccountId?: string | null; clientName?: string; token?: string }) {
  const token = n.token?.trim() || (await userToken(workspaceId));
  await graph(token, `${n.wabaId}/subscribed_apps`, {}, {}).catch((e) => console.warn("[WhatsApp] subscribe failed", e));
  return prisma.socialConnection.upsert({
    where: { workspaceId_platform_externalId: { workspaceId, platform: "whatsapp", externalId: n.phoneNumberId } },
    update: { accessToken: encryptToken(token), name: n.verifiedName, handle: n.display, avatarUrl: n.wabaId, instagramAccountId: n.instagramAccountId ?? null, clientName: n.clientName ?? "" },
    create: { workspaceId, platform: "whatsapp", externalId: n.phoneNumberId, accessToken: encryptToken(token), name: n.verifiedName, handle: n.display, avatarUrl: n.wabaId, instagramAccountId: n.instagramAccountId ?? null, clientName: n.clientName ?? "" },
  });
}

/* ---------- Webhook ---------- */

type WaValue = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id: string; profile?: { name?: string } }[];
  messages?: { id: string; from: string; timestamp: string; type: string; text?: { body: string }; button?: { text: string }; interactive?: { button_reply?: { id?: string; title: string }; list_reply?: { id?: string; title: string } }; image?: { caption?: string }; video?: { caption?: string }; document?: { filename?: string } }[];
  statuses?: { id: string; status: string; errors?: { title?: string }[] }[];
};

export async function handleWhatsAppWebhook(payload: { object?: string; entry?: { changes?: { field?: string; value?: WaValue }[] }[] }) {
  for (const e of payload.entry ?? []) {
    for (const ch of e.changes ?? []) {
      const v = ch.value;
      const pid = v?.metadata?.phone_number_id;
      if (!v || !pid) continue;
      const conns = await prisma.socialConnection.findMany({ where: { platform: "whatsapp", externalId: pid } });
      for (const conn of conns) {
        for (const m of v.messages ?? []) {
          const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? "";
          const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.image?.caption ?? m.video?.caption ?? m.document?.filename ?? `[${m.type}]`;
          await prisma.whatsAppMessage.upsert({
            where: { waMessageId: m.id },
            update: {},
            create: { workspaceId: conn.workspaceId, connectionId: conn.id, waId: m.from, contactName: name, direction: "in", type: m.type, text, waMessageId: m.id, at: new Date(Number(m.timestamp) * 1000) },
          });
          const stop = /^(stop|unsubscribe|opt out)$/i.test(text.trim());
          const contact = await upsertContact({ workspaceId: conn.workspaceId, instagramAccountId: conn.instagramAccountId, name, phone: `+${m.from}`, source: "whatsapp", tags: ["whatsapp chat"], activity: { kind: "whatsapp_in", summary: `WhatsApp: "${text.slice(0, 140)}"` } });
          if (stop) await prisma.contact.update({ where: { id: contact.id }, data: { whatsappOptIn: false } });
          if (!stop) await runWhatsAppFlows(conn, { id: m.id, from: m.from, name, text, type: m.type, buttonId: m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id ?? null, at: new Date(Number(m.timestamp) * 1000) }).catch((e) => console.error("[WhatsApp automations]", e instanceof Error ? e.message : e));
        }
        for (const s of v.statuses ?? []) {
          await prisma.whatsAppMessage.updateMany({ where: { waMessageId: s.id }, data: { status: s.status, ...(s.errors?.[0]?.title ? { error: s.errors[0].title } : {}) } });
        }
      }
    }
  }
}

/* ---------- Automations ---------- */

/**
 * Answers a message with the client's live automation. Automatic replies are
 * kept under the number's free monthly allowance: past the limit they stop and
 * the team answers by hand, so an automation can never run up a bill.
 */
async function runWhatsAppFlows(c: { id: string; workspaceId: string; accessToken: string; externalId: string }, m: { id: string; from: string; name: string; text: string; type: string; buttonId: string | null; at: Date }) {
  const { liveFlows } = await import("@/lib/flows/store");
  const flows = await liveFlows("whatsapp", c.id);
  if (!flows.length || Date.now() - m.at.getTime() > 6 * 3600_000) return;
  const month = new Date(); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0);
  const sent = await prisma.whatsAppMessage.count({ where: { workspaceId: c.workspaceId, connectionId: c.id, direction: "out", at: { gte: month } } });
  const cap = Math.min(...flows.map((f) => f.config.perMonth));
  if (sent >= cap) {
    await prisma.$executeRaw`UPDATE growth.auto_flows SET last_error=${`Paused for this month: ${sent} messages already sent, and the limit is ${cap}. The team can still reply by hand.`} WHERE id = ANY(${flows.map((f) => f.id)})`;
    return;
  }
  const { runEvent } = await import("@/lib/flows/run");
  await runEvent("whatsapp", c.id, { id: m.id, kind: "message", text: m.text, person: m.from, name: m.name, buttonId: m.buttonId, at: m.at }, {
    privateAllowed: true,
    isNew: async () => (await prisma.whatsAppMessage.count({ where: { workspaceId: c.workspaceId, connectionId: c.id, waId: m.from, direction: "in", waMessageId: { not: m.id } } })) === 0,
    personTalking: async () => !!(await prisma.whatsAppMessage.findFirst({ where: { workspaceId: c.workspaceId, connectionId: c.id, waId: m.from, direction: "out", type: "text", at: { gte: new Date(Date.now() - 12 * 3600_000) } }, select: { id: true } })),
    sendPrivate: (out) => sendWhatsAppAuto(c, m.from, out),
  }, flows);
}

/** Sends one automation message and keeps a copy in the chat, marked as automatic. */
export async function sendWhatsAppAuto(c: { id: string; workspaceId: string; accessToken: string; externalId: string }, to: string, out: Parameters<typeof whatsAppBodies>[0]) {
  const token = decryptToken(c.accessToken);
  for (const { summary, ...payload } of whatsAppBodies(out)) {
    const r = await graph<{ messages: { id: string }[] }>(token, `${c.externalId}/messages`, {}, { messaging_product: "whatsapp", to, ...payload });
    await prisma.whatsAppMessage.create({ data: { workspaceId: c.workspaceId, connectionId: c.id, waId: to, direction: "out", type: "auto", text: summary, waMessageId: r.messages?.[0]?.id, status: "sent" } });
  }
}

/** One automation message in WhatsApp's own shapes: up to 3 buttons, a list past that, a link button, or a file. */
export function whatsAppBodies(out: { text: string; buttons?: { id: string; label: string }[]; link?: { url: string; label: string }; file?: { url: string; name: string } }): (Record<string, unknown> & { summary: string })[] {
  const bodies: (Record<string, unknown> & { summary: string })[] = [];
  const text = out.text.slice(0, 1024);
  if (out.link) bodies.push({ type: "interactive", interactive: { type: "cta_url", body: { text }, action: { name: "cta_url", parameters: { display_text: out.link.label.slice(0, 20), url: out.link.url } } }, summary: `${out.text}\n${out.link.url}` });
  if (out.buttons?.length) {
    const body = { text: out.link ? "What would you like to do next?" : text };
    bodies.push({
      type: "interactive",
      interactive: out.buttons.length <= 3
        ? { type: "button", body, action: { buttons: out.buttons.map((b) => ({ type: "reply", reply: { id: b.id, title: b.label.slice(0, 20) } })) } }
        : { type: "list", body, action: { button: "Choose", sections: [{ rows: out.buttons.slice(0, 10).map((b) => ({ id: b.id, title: b.label.slice(0, 24) })) }] } },
      summary: `${out.link ? body.text : out.text}\n[${out.buttons.map((b) => b.label).join("] [")}]`,
    });
  }
  if (!out.link && !out.buttons?.length) bodies.push({ type: "text", text: { body: out.text.slice(0, 4096), preview_url: true }, summary: out.text });
  if (out.file) bodies.push({ type: "document", document: { link: out.file.url, filename: out.file.name }, summary: `[${out.file.name}]` });
  return bodies;
}

/* ---------- Sending ---------- */

async function conn(workspaceId: string, connectionId: string) {
  const c = await prisma.socialConnection.findFirst({ where: { id: connectionId, workspaceId, platform: "whatsapp" } });
  if (!c) throw new Error("WhatsApp number not found");
  return { c, token: decryptToken(c.accessToken) };
}

export async function sendText(workspaceId: string, connectionId: string, to: string, text: string) {
  const { c, token } = await conn(workspaceId, connectionId);
  const lastIn = await prisma.whatsAppMessage.findFirst({ where: { connectionId, waId: to, direction: "in" }, orderBy: { at: "desc" } });
  if (!lastIn || Date.now() - lastIn.at.getTime() > 24 * 3600 * 1000) throw new Error("More than 24 hours since they last messaged. WhatsApp only allows an approved template now (use Broadcasts or send a template).");
  const r = await graph<{ messages: { id: string }[] }>(token, `${c.externalId}/messages`, {}, { messaging_product: "whatsapp", to, type: "text", text: { body: text, preview_url: true } });
  return prisma.whatsAppMessage.create({ data: { workspaceId, connectionId, waId: to, direction: "out", text, waMessageId: r.messages?.[0]?.id, status: "sent" } });
}

export async function listTemplates(workspaceId: string, connectionId: string) {
  const { c, token } = await conn(workspaceId, connectionId);
  const r = await graph<{ data: { name: string; language: string; status: string; category: string; components: { type: string; text?: string; format?: string }[] }[] }>(token, `${c.avatarUrl}/message_templates`, { fields: "name,language,status,category,components", limit: "200" });
  return r.data.map((t) => ({ name: t.name, language: t.language, status: t.status, category: t.category, body: t.components.find((x) => x.type === "BODY")?.text ?? "", vars: ((t.components.find((x) => x.type === "BODY")?.text ?? "").match(/\{\{\d+\}\}/g) ?? []).length }));
}

async function sendTemplate(token: string, phoneId: string, to: string, name: string, language: string, vars: string[]) {
  const r = await graph<{ messages: { id: string }[] }>(token, `${phoneId}/messages`, {}, {
    messaging_product: "whatsapp", to, type: "template",
    template: { name, language: { code: language }, ...(vars.length ? { components: [{ type: "body", parameters: vars.map((t) => ({ type: "text", text: t })) }] } : {}) },
  });
  return r.messages?.[0]?.id;
}

export async function startBroadcast(workspaceId: string, id: string) {
  const b = await prisma.whatsAppBroadcast.findFirst({ where: { id, workspaceId } });
  if (!b) throw new Error("Broadcast not found");
  const c = await prisma.socialConnection.findFirst({ where: { id: b.connectionId, workspaceId } });
  const total = await prisma.contact.count({ where: { workspaceId, whatsappOptIn: true, phone: { not: null }, ...(c?.instagramAccountId ? { instagramAccountId: c.instagramAccountId } : {}), ...(b.audienceTags.length ? { tags: { hasSome: b.audienceTags } } : {}) } });
  if (!total) throw new Error("Nobody matches. Contacts need a phone number and WhatsApp consent.");
  await prisma.whatsAppBroadcast.update({ where: { id }, data: { status: "SENDING", total, sent: 0, failed: 0 } });
  return { total };
}

/** Worker: send broadcasts in batches of 40 a minute (well inside Meta's limits for new numbers). */
export async function processBroadcasts() {
  const list = await prisma.whatsAppBroadcast.findMany({ where: { status: "SENDING" }, take: 5 });
  for (const b of list) {
    const c = await prisma.socialConnection.findUnique({ where: { id: b.connectionId } });
    if (!c) { await prisma.whatsAppBroadcast.update({ where: { id: b.id }, data: { status: "FAILED" } }); continue; }
    const token = decryptToken(c.accessToken);
    const done = await prisma.whatsAppMessage.findMany({ where: { connectionId: c.id, direction: "out", type: `broadcast:${b.id}` }, select: { waId: true } });
    const doneSet = new Set(done.map((d) => d.waId));
    const contacts = await prisma.contact.findMany({ where: { workspaceId: b.workspaceId, whatsappOptIn: true, phone: { not: null }, ...(c.instagramAccountId ? { instagramAccountId: c.instagramAccountId } : {}), ...(b.audienceTags.length ? { tags: { hasSome: b.audienceTags } } : {}) }, select: { id: true, phone: true, name: true }, take: 5000 });
    const todo = contacts.filter((x) => !doneSet.has(x.phone!.replace(/\D/g, ""))).slice(0, 40);
    if (!todo.length) { await prisma.whatsAppBroadcast.update({ where: { id: b.id }, data: { status: "SENT", sentAt: new Date() } }); continue; }
    let ok = 0, bad = 0;
    for (const x of todo) {
      const to = x.phone!.replace(/\D/g, "");
      const vars = b.variables.map((v) => v.replace(/\{\{\s*first_name\s*\}\}/g, x.name?.split(" ")[0] || "there"));
      try {
        const mid = await sendTemplate(token, c.externalId, to, b.templateName, b.language, vars);
        await prisma.whatsAppMessage.create({ data: { workspaceId: b.workspaceId, connectionId: c.id, waId: to, contactName: x.name, direction: "out", type: `broadcast:${b.id}`, text: `[${b.templateName}] ${vars.join(" · ")}`, waMessageId: mid, status: "sent" } });
        await prisma.contactActivity.create({ data: { workspaceId: b.workspaceId, contactId: x.id, kind: "whatsapp_out", summary: `Got the WhatsApp broadcast "${b.name}"` } });
        ok++;
      } catch (e) {
        await prisma.whatsAppMessage.create({ data: { workspaceId: b.workspaceId, connectionId: c.id, waId: to, contactName: x.name, direction: "out", type: `broadcast:${b.id}`, text: b.templateName, status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "Failed" } });
        bad++;
      }
    }
    await prisma.whatsAppBroadcast.update({ where: { id: b.id }, data: { sent: { increment: ok }, failed: { increment: bad } } });
  }
}
