import { prisma } from "@/lib/db/client";
import { fill, type Out } from "@/lib/flows/decide";
import { linkedinTick } from "@/lib/flows/linkedin";
import { getFlow, type LiveFlow } from "@/lib/flows/store";
import { sendTelegramTo, telegramMinute } from "@/lib/flows/telegram";
import { threadsTick } from "@/lib/flows/threads";
import { youtubeTick } from "@/lib/flows/youtube";

const warn = (what: string) => (e: unknown) => console.error(`[${what}]`, e instanceof Error ? e.message : e);

async function sendTo(f: LiveFlow, person: string, out: Out) {
  if (f.platform === "telegram") return sendTelegramTo(f.connectionId, person, out);
  if (f.platform === "whatsapp") {
    const c = await prisma.socialConnection.findFirst({ where: { id: f.connectionId, workspaceId: f.workspaceId, platform: "whatsapp" } });
    if (!c) throw new Error("WhatsApp number is no longer connected");
    const { sendWhatsAppAuto } = await import("@/lib/growth/whatsapp");
    return sendWhatsAppAuto(c, person, out);
  }
  if (f.platform === "facebook") {
    const { facebookOpen, facebookToken } = await import("@/lib/flows/facebook");
    if (!facebookOpen()) throw new Error("Facebook is not switched on yet");
    const { sendFacebookAuto } = await import("@/lib/meta/facebook-inbox");
    await sendFacebookAuto(await facebookToken(f.workspaceId, f.connectionId, f.targetId), { personId: person }, out);
  }
}

async function one(flowId: string, ws: string, person: string, name: string, kind: "nudge" | "reminder", key: string, text: string) {
  const r = await prisma.$queryRaw<{ id: bigint }[]>`INSERT INTO growth.auto_runs(workspace_id,flow_id,event_id,kind,person,person_name,out_text) VALUES(${ws},${flowId},${key},${kind},${person},${name},${text}) ON CONFLICT DO NOTHING RETURNING id`;
  const f = r[0] && await getFlow(ws, flowId);
  if (!f) return;
  try {
    await sendTo(f, person, { text });
    await prisma.$executeRaw`UPDATE growth.auto_runs SET status='sent', completed_at=now() WHERE id=${r[0].id}`;
  } catch (x) { await prisma.$executeRaw`UPDATE growth.auto_runs SET status='failed', error=${(x instanceof Error ? x.message : "Could not send").slice(0, 300)}, completed_at=now() WHERE id=${r[0].id}`; }
}

/** One gentle follow-up for people who went quiet, inside the 24-hour window. */
async function nudges() {
  const due = await prisma.$queryRaw<{ flow_id: string; workspace_id: string; person: string; person_name: string; text: string }[]>`
    UPDATE growth.auto_sessions s SET nudged=true, nudge_at=NULL FROM growth.auto_flows f
    WHERE f.id=s.flow_id AND f.status='on' AND s.nudge_at <= now() AND s.nudged=false AND s.human=false AND s.last_in_at > now() - interval '23 hours'
    RETURNING s.flow_id, f.workspace_id, s.person, s.person_name, f.config->'nudge'->>'text' AS text`;
  for (const d of due) if (d.text) await one(d.flow_id, d.workspace_id, d.person, d.person_name, "nudge", `nudge:${d.person}`, fill(d.text, d.person_name));
}

/** Weekly Telegram reminder, only to people who said yes. */
let remindedHour = "";
async function reminders(now = new Date()) {
  const lagos = new Date(now.getTime() + 3600_000);
  const hourKey = lagos.toISOString().slice(0, 13);
  if (hourKey === remindedHour) return;
  const rows = await prisma.$queryRaw<{ flow_id: string; workspace_id: string; person: string; person_name: string; text: string }[]>`
    SELECT s.flow_id, f.workspace_id, s.person, s.person_name, f.config->'reminder'->>'text' AS text FROM growth.auto_sessions s JOIN growth.auto_flows f ON f.id=s.flow_id
    WHERE s.reminder AND f.status='on' AND f.platform='telegram' AND f.config->'reminder'->>'on'='true' AND (f.config->'reminder'->>'day')::int=${lagos.getUTCDay()} AND (f.config->'reminder'->>'hour')::int=${lagos.getUTCHours()} LIMIT 2000`;
  remindedHour = hourKey;
  for (const r of rows) if (r.text) await one(r.flow_id, r.workspace_id, r.person, r.person_name, "reminder", `reminder:${r.person}:${hourKey}`, fill(r.text, r.person_name));
}

let minute = 0;
export async function flowsMinute() {
  await telegramMinute().catch(warn("Telegram inbox"));
  await nudges().catch(warn("Nudges"));
  await reminders().catch(warn("Reminders"));
  if (minute % 5 === 0) { await youtubeTick().catch(warn("YouTube automations")); await threadsTick().catch(warn("Threads automations")); }
  if (minute % 180 === 2) await linkedinTick().catch(warn("LinkedIn desk"));
  minute++;
}
