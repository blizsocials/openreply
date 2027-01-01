import { prisma } from "@/lib/db/client";
import { decide, type Incoming, type Out, type Session, type Step } from "@/lib/flows/decide";
import { liveFlows, rememberMissed, type LiveFlow } from "@/lib/flows/store";
import type { FlowPlatform } from "@/lib/flows/types";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";

/**
 * Runs one incoming comment or message through a client's live automations.
 * Each send is claimed in the database first, so two workers, a repeated
 * webhook or a restart can never answer the same person twice. A send that
 * fails or times out is kept as failed, not retried blindly.
 */

export type FlowEvent = Incoming & { id: string; person: string; at: Date };
export type Adapter = {
  privateAllowed: boolean;
  /** Returns the id the person is known by in chat, when the platform gives a different one. */
  sendPrivate?: (out: Out, first: boolean) => Promise<string | void>;
  sendPublic?: (text: string) => Promise<void>;
  hide?: () => Promise<void>;
  /** True when a team member is already talking to them. */
  personTalking?: () => Promise<boolean>;
  /** True when they have never written before. */
  isNew?: () => Promise<boolean>;
};
type SessionRow = { flow_id: string; step: Step; human: boolean; last_in_at: Date };

const short = (e: unknown) => (e instanceof Error ? e.message : "Could not send").slice(0, 300);

async function claim(f: LiveFlow, e: FlowEvent, kind: string, out: string, meta: object = {}): Promise<bigint | null> {
  const r = await prisma.$queryRaw<{ id: bigint }[]>`
    INSERT INTO growth.auto_runs(workspace_id,flow_id,event_id,kind,person,person_name,in_text,out_text,meta)
    VALUES(${f.workspaceId},${f.id},${e.id},${kind},${e.person},${e.name ?? ""},${e.text.slice(0, 1000)},${out.slice(0, 3000)},${JSON.stringify(meta)}::jsonb)
    ON CONFLICT (flow_id,event_id,kind) DO NOTHING RETURNING id`;
  return r[0]?.id ?? null;
}
const finish = (id: bigint, error?: string) => error
  ? prisma.$executeRaw`UPDATE growth.auto_runs SET status='failed', error=${error}, completed_at=now() WHERE id=${id}`
  : prisma.$executeRaw`UPDATE growth.auto_runs SET status='sent', completed_at=now() WHERE id=${id}`;

async function saveSession(f: LiveFlow, person: string, name: string, step: Step, human: boolean) {
  const nudge = f.config.nudge.on && f.config.nudge.text && !human ? new Date(Date.now() + f.config.nudge.hours * 3600_000) : null;
  const json = JSON.stringify(step);
  await prisma.$executeRaw`
    INSERT INTO growth.auto_sessions(flow_id,person,person_name,step,human,nudge_at) VALUES(${f.id},${person},${name},${json}::jsonb,${human},${nudge})
    ON CONFLICT (flow_id,person) DO UPDATE SET step=EXCLUDED.step, human=EXCLUDED.human, person_name=CASE WHEN EXCLUDED.person_name='' THEN growth.auto_sessions.person_name ELSE EXCLUDED.person_name END, last_in_at=now(),
      nudge_at=CASE WHEN growth.auto_sessions.nudged OR growth.auto_sessions.nudge_at IS NOT NULL THEN NULL ELSE EXCLUDED.nudge_at END`;
}

async function tellTeam(f: LiveFlow, e: FlowEvent, why: string) {
  const to = f.config.handEmail ? [f.config.handEmail] : await workspaceEmails(f.workspaceId);
  const where = f.platform === "whatsapp" ? "/whatsapp" : f.platform === "telegram" ? "/social-inbox" : "/inbox";
  await sendEmail(to, `${e.name || "A customer"} is waiting for ${f.config.handTo || "the team"} (${f.name})`, `${e.name || "A customer"} needs a person now.\n\n${why}\n\nTheir last message: ${e.text}\n\nReply here: https://automations.blizsocials.com${where}`);
}

/** Returns true when an automation answered (or deliberately handled) the event. */
export async function runEvent(platform: FlowPlatform, targetId: string, e: FlowEvent, a: Adapter, known?: LiveFlow[]): Promise<boolean> {
  const flows = (known ?? await liveFlows(platform, targetId)).filter((f) => !f.activatedAt || e.at.getTime() >= f.activatedAt.getTime() - 60_000);
  if (!flows.length) return false;
  const ids = flows.map((f) => f.id);
  const rows = await prisma.$queryRaw<SessionRow[]>`SELECT flow_id, step, human, last_in_at FROM growth.auto_sessions WHERE person=${e.person} AND flow_id = ANY(${ids})`;
  const talking = e.kind === "comment" ? false : (await a.personTalking?.()) ?? false;
  const brandNew = e.kind === "comment" ? true : a.isNew ? await a.isNew() : rows.length === 0;
  // The automation this person is already in the middle of answers first.
  const order = [...flows].sort((x, y) => Number(!!rows.find((r) => r.flow_id === y.id)?.step.at) - Number(!!rows.find((r) => r.flow_id === x.id)?.step.at));
  const missed: LiveFlow[] = [];
  for (const f of order) {
    const row = rows.find((r) => r.flow_id === f.id);
    const session: Session = { step: row?.step ?? {}, human: talking || (!!row?.human && Date.now() - row.last_in_at.getTime() < 24 * 3600_000), isNew: row ? false : brandNew };
    const d = decide(f.config, e, session, { privateAllowed: a.privateAllowed });
    if (d.type === "ignore") {
      if (d.reason === "no_match") missed.push(f);
      if (d.reason === "question" || d.reason === "angry") {
        const id = await claim(f, e, "desk", "", { reason: d.reason });
        if (id) await prisma.$executeRaw`UPDATE growth.auto_runs SET status='waiting' WHERE id=${id}`;
        return true;
      }
      if (d.reason === "spam" && a.hide) {
        const id = await claim(f, e, "hidden", "");
        if (id) await a.hide().then(() => finish(id), (x) => finish(id, short(x)));
        return true;
      }
      if (d.reason === "person_talking") return true;
      continue;
    }
    let person = e.person, acted = false;
    if (d.publicReply && a.sendPublic) {
      const id = await claim(f, e, "public", d.publicReply);
      if (id) { acted = true; await a.sendPublic(d.publicReply).then(() => finish(id), (x) => finish(id, short(x))); }
    }
    if (d.messages.length && a.sendPrivate) {
      const id = await claim(f, e, "private", d.messages.map((m) => m.text).join("\n\n"), row ? { step: true } : {}); // one claim per message, whatever step they are on
      if (!id) return true; // another worker has it
      acted = true;
      try {
        for (const [i, m] of d.messages.entries()) person = (await a.sendPrivate(m, i === 0 && !row)) || person;
        await finish(id);
        await saveSession(f, person, e.name ?? "", d.step, !!d.handover);
      } catch (x) { await finish(id, short(x)); return true; }
    }
    if (d.handover) {
      const id = await claim(f, { ...e, person }, "handover", d.handover);
      if (id) {
        await prisma.$executeRaw`UPDATE growth.auto_runs SET status='waiting' WHERE id=${id}`;
        await tellTeam(f, e, d.handover).catch((x) => console.warn("[Flows] team email failed:", short(x)));
      }
    }
    if (acted) return true;
  }
  for (const f of missed) {
    const t = f.config.trigger;
    const inScope = e.kind === "comment" ? t.kind === "comment" && (t.scope === "any" || t.postId === e.postId) : t.kind === "message" && t.when === "word" && e.kind === "message";
    if (inScope) await rememberMissed({ workspaceId: f.workspaceId, platform, scopeId: f.id, eventId: e.id, person: e.name || e.person, text: e.text });
  }
  return false;
}
