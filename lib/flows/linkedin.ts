import { prisma } from "@/lib/db/client";
import { linkedinAccessToken, linkedinComments, linkedinReply } from "@/lib/connect/linkedin";
import { firstName, fill } from "@/lib/flows/decide";
import { getFlow, liveFlows, type LiveFlow } from "@/lib/flows/store";

/**
 * LinkedIn reply desk. LinkedIn does not allow automatic comments, so nothing
 * is ever sent from here by itself: each comment gets a ready reply and a
 * person presses Send.
 */
const DRAFTS = {
  warm: "Thank you {first_name}, that means a lot. What made you think of it?",
  expert: "Good point, {first_name}. In our experience it depends on where the business is today. What does yours look like right now?",
  straight: "Yes, {first_name}. Tell us what you need and we will point you to the right person.",
};
export const draftFor = (f: Pick<LiveFlow, "config">, name: string | null) => fill(f.config.desk.draft || DRAFTS[f.config.desk.tone], name ?? "");

export async function linkedinPosts(workspaceId: string, connectionId: string, take = 10) {
  const rows = await prisma.scheduledPost.findMany({ where: { workspaceId, status: "PUBLISHED", publishedAt: { gte: new Date(Date.now() - 45 * 86_400_000) } }, orderBy: { publishedAt: "desc" }, take: 60, select: { id: true, caption: true, publishedAt: true, externalPostIds: true } });
  return rows.map((p) => ({ id: ((p.externalPostIds ?? {}) as Record<string, string>)[connectionId] ?? "", label: p.caption.slice(0, 90) || "Post", createdAt: p.publishedAt?.toISOString() ?? null, permalink: null, thumb: null })).filter((p) => p.id.startsWith("urn:li:")).slice(0, take);
}

/** Collects new comments for one desk. Kept to a few posts because LinkedIn limits daily requests. */
export async function collectLinkedin(f: LiveFlow, posts: number) {
  const list = f.config.trigger.scope === "post" && f.config.trigger.postId ? [{ id: f.config.trigger.postId, label: f.config.trigger.postLabel ?? "" }] : await linkedinPosts(f.workspaceId, f.connectionId, posts);
  const token = await linkedinAccessToken(f.connectionId);
  let added = 0;
  for (const p of list) {
    const comments = await linkedinComments(token, f.targetId, p.id);
    const answered = new Set(comments.filter((c) => c.fromPage && c.parent).map((c) => c.parent));
    for (const c of comments) {
      if (c.fromPage || answered.has(c.urn) || Date.now() - c.at > 30 * 86_400_000) continue;
      added += await prisma.$executeRaw`INSERT INTO growth.auto_runs(workspace_id,flow_id,event_id,kind,person,person_name,in_text,out_text,meta,status,created_at)
        VALUES(${f.workspaceId},${f.id},${c.urn},'desk',${c.actor},${c.actorName ?? ""},${c.text.slice(0, 1000)},${draftFor(f, c.actorName ? firstName(c.actorName) : null)},${JSON.stringify({ postUrn: p.id, postLabel: p.label })}::jsonb,'waiting',${new Date(c.at || Date.now())})
        ON CONFLICT (flow_id,event_id,kind) DO NOTHING`;
    }
  }
  await prisma.$executeRaw`UPDATE growth.auto_flows SET last_error='', checked_at=now() WHERE id=${f.id}`;
  return added;
}

export async function linkedinTick() {
  for (const f of await liveFlows("linkedin")) {
    await collectLinkedin(f, 3).catch((x) => prisma.$executeRaw`UPDATE growth.auto_flows SET last_error=${(x instanceof Error ? x.message : "LinkedIn check failed").slice(0, 300)}, checked_at=now() WHERE id=${f.id}`);
  }
}

/** A person pressed Send. */
export async function sendLinkedin(ws: string, runId: number, text: string) {
  const [r] = await prisma.$queryRaw<{ flow_id: string; event_id: string; meta: { postUrn?: string } }[]>`
    UPDATE growth.auto_runs SET status='processing', out_text=${text} WHERE id=${runId} AND workspace_id=${ws} AND status='waiting' AND kind='desk' RETURNING flow_id, event_id, meta`;
  if (!r) throw new Error("Someone already answered this one.");
  const f = await getFlow(ws, r.flow_id);
  try {
    if (!f || !r.meta.postUrn) throw new Error("This LinkedIn Page is no longer connected");
    await linkedinReply(await linkedinAccessToken(f.connectionId), f.targetId, r.meta.postUrn, text, r.event_id);
    await prisma.$executeRaw`UPDATE growth.auto_runs SET status='sent', completed_at=now() WHERE id=${runId}`;
  } catch (x) {
    await prisma.$executeRaw`UPDATE growth.auto_runs SET status='waiting', error=${(x instanceof Error ? x.message : "Could not send").slice(0, 300)} WHERE id=${runId}`;
    throw x;
  }
}
