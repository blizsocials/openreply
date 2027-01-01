import { randomUUID } from "crypto";
import { prisma } from "@/lib/db/client";
import { configSchema, type Flow, type FlowConfig, type FlowPlatform, type FlowStatus } from "@/lib/flows/types";

type Row = { id: string; workspace_id: string; platform: FlowPlatform; client_id: string | null; connection_id: string; target_id: string; name: string; mode: "easy" | "detailed"; config: unknown; status: FlowStatus; note: string; built_by: string; activated_at: Date | null; last_error: string; updated_at: Date };
export type LiveFlow = { id: string; workspaceId: string; platform: FlowPlatform; clientId: string | null; connectionId: string; targetId: string; name: string; config: FlowConfig; activatedAt: Date | null };

const safe = (c: unknown): FlowConfig => { const p = configSchema.safeParse(c ?? {}); return p.success ? p.data : configSchema.parse({}); };
const toLive = (r: Row): LiveFlow => ({ id: r.id, workspaceId: r.workspace_id, platform: r.platform, clientId: r.client_id, connectionId: r.connection_id, targetId: r.target_id, name: r.name, config: safe(r.config), activatedAt: r.activated_at });

export async function listFlows(ws: string): Promise<Flow[]> {
  const rows = await prisma.$queryRaw<(Row & { people: bigint; sent: bigint; failed: bigint; waiting: bigint })[]>`
    SELECT f.*, coalesce(r.people,0) AS people, coalesce(r.sent,0) AS sent, coalesce(r.failed,0) AS failed, coalesce(r.waiting,0) AS waiting
    FROM growth.auto_flows f
    LEFT JOIN (SELECT flow_id, count(DISTINCT person) FILTER (WHERE status='sent') AS people, count(*) FILTER (WHERE status='sent') AS sent,
      count(*) FILTER (WHERE status='failed') AS failed, count(*) FILTER (WHERE status='waiting') AS waiting
      FROM growth.auto_runs WHERE workspace_id=${ws} GROUP BY flow_id) r ON r.flow_id=f.id
    WHERE f.workspace_id=${ws} ORDER BY f.updated_at DESC LIMIT 300`;
  return rows.map((r) => ({ id: r.id, platform: r.platform, clientId: r.client_id, connectionId: r.connection_id, targetId: r.target_id, name: r.name, mode: r.mode, config: safe(r.config), status: r.status, note: r.note, builtBy: r.built_by, activatedAt: r.activated_at?.toISOString() ?? null, lastError: r.last_error, updatedAt: r.updated_at.toISOString(), people: Number(r.people), sent: Number(r.sent), failed: Number(r.failed), waiting: Number(r.waiting) }));
}

export async function liveFlows(platform: FlowPlatform, targetId?: string): Promise<LiveFlow[]> {
  const rows = targetId === undefined
    ? await prisma.$queryRaw<Row[]>`SELECT * FROM growth.auto_flows WHERE platform=${platform} AND status='on' ORDER BY created_at`
    : await prisma.$queryRaw<Row[]>`SELECT * FROM growth.auto_flows WHERE platform=${platform} AND status='on' AND target_id=${targetId} ORDER BY created_at`;
  return rows.map(toLive);
}

export async function getFlow(ws: string, id: string): Promise<(LiveFlow & { status: FlowStatus; mode: string }) | null> {
  const [r] = await prisma.$queryRaw<Row[]>`SELECT * FROM growth.auto_flows WHERE id=${id} AND workspace_id=${ws}`;
  return r ? { ...toLive(r), status: r.status, mode: r.mode } : null;
}

export async function saveFlow(ws: string, f: { id?: string; platform: FlowPlatform; clientId: string | null; connectionId: string; targetId: string; name: string; mode: string; config: FlowConfig; builtBy: string }): Promise<string> {
  const json = JSON.stringify(f.config);
  if (f.id) {
    const n = await prisma.$executeRaw`UPDATE growth.auto_flows SET client_id=${f.clientId}, connection_id=${f.connectionId}, target_id=${f.targetId}, name=${f.name}, mode=${f.mode}, config=${json}::jsonb, updated_at=now() WHERE id=${f.id} AND workspace_id=${ws} AND platform=${f.platform}`;
    if (!n) throw new Error("That automation no longer exists.");
    return f.id;
  }
  const id = randomUUID();
  await prisma.$executeRaw`INSERT INTO growth.auto_flows(id,workspace_id,platform,client_id,connection_id,target_id,name,mode,config,built_by) VALUES(${id},${ws},${f.platform},${f.clientId},${f.connectionId},${f.targetId},${f.name},${f.mode},${json}::jsonb,${f.builtBy})`;
  return id;
}

export async function setFlowStatus(ws: string, id: string, status: FlowStatus, note = "") {
  await prisma.$executeRaw`UPDATE growth.auto_flows SET status=${status}, note=${note}, activated_at=CASE WHEN ${status}='on' AND status<>'on' THEN now() ELSE activated_at END, last_error=CASE WHEN ${status}='on' THEN '' ELSE last_error END, updated_at=now() WHERE id=${id} AND workspace_id=${ws}`;
}

/** Remembers a question nobody had words for. Never fails the message it came from. */
export async function rememberMissed(m: { workspaceId: string; platform: string; scopeId: string; eventId: string; person: string; text: string }) {
  const t = m.text.trim();
  if (t.length < 3 || t.length > 300 || !/\p{L}/u.test(t)) return;
  await prisma.$executeRaw`INSERT INTO growth.auto_missed(workspace_id,platform,scope_id,event_id,person,text) VALUES(${m.workspaceId},${m.platform},${m.scopeId},${m.eventId},${m.person},${t}) ON CONFLICT DO NOTHING`.catch(() => 0);
}

/** "My next post": ties the automation to the first post published after it was switched on. */
export async function attachNext(f: LiveFlow, posts: { id: string; createdAt: string | null; label?: string }[]) {
  if (f.config.trigger.scope !== "next" || f.config.trigger.postId || !f.activatedAt) return;
  const since = f.activatedAt.getTime();
  const first = posts.filter((p) => p.createdAt && Date.parse(p.createdAt) >= since).sort((a, b) => Date.parse(a.createdAt!) - Date.parse(b.createdAt!))[0];
  if (!first) return;
  f.config.trigger.postId = first.id;
  f.config.trigger.postLabel = first.label ?? null;
  await prisma.$executeRaw`UPDATE growth.auto_flows SET config=${JSON.stringify(f.config)}::jsonb WHERE id=${f.id}`;
}
