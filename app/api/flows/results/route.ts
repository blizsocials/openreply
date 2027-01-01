import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { withMember } from "@/lib/flows/http";
import { groupMissed } from "@/lib/flows/missed";
import { getFlow, saveFlow } from "@/lib/flows/store";
import { bad, ok } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

type Stage = { label: string; value: number };

/** What one automation achieved, step by step, and who it could not answer. */
export async function GET(req: NextRequest) {
  return withMember(async (c) => {
    const q = req.nextUrl.searchParams, id = q.get("id") ?? "", days = q.get("days") === "30" ? 30 : 7;
    const since = new Date(Date.now() - days * 86_400_000);
    const missed = await prisma.$queryRaw<{ text: string; person: string }[]>`SELECT text, person FROM growth.auto_missed WHERE workspace_id=${c.workspaceId} AND scope_id=${id} AND done=false AND created_at > ${since} ORDER BY created_at DESC LIMIT 500`;
    const groups = groupMissed(missed);
    const unanswered = new Set(missed.map((m) => m.person || m.text)).size;
    if (q.get("kind") === "instagram") {
      const a = await prisma.automation.findFirst({ where: { id, workspaceId: c.workspaceId }, select: { name: true, isActive: true, matchAnyWord: true, trackedLinks: { select: { id: true } } } });
      if (!a) return bad("That automation no longer exists.", 404);
      const [logs, clicks] = await Promise.all([
        prisma.dmLog.findMany({ where: { workspaceId: c.workspaceId, automationId: id, createdAt: { gte: since } }, select: { commenterId: true, status: true, errorMessage: true, commenterName: true, commentText: true, createdAt: true, publicReplySentAt: true }, orderBy: { createdAt: "desc" }, take: 5000 }),
        prisma.linkClick.findMany({ where: { workspaceId: c.workspaceId, automationId: id, createdAt: { gte: since } }, select: { recipientHash: true, ipHash: true, id: true }, take: 5000 }),
      ]);
      const people = (f: (l: (typeof logs)[number]) => boolean) => new Set(logs.filter(f).map((l) => l.commenterId)).size;
      const answered = people((l) => l.status === "SENT");
      const stages: Stage[] = [
        { label: "asked", value: people(() => true) + unanswered },
        { label: "used your words", value: people(() => true) },
        { label: "got the message", value: answered },
        ...(a.trackedLinks.length ? [{ label: "opened the link", value: new Set(clicks.map((x) => x.recipientHash ?? x.ipHash ?? x.id)).size }] : []),
      ];
      return ok({ name: a.name, platform: "instagram", on: a.isActive, stages, groups, unanswered, recent: logs.slice(0, 20).map((l) => ({ person: l.commenterName ?? "Someone", said: l.commentText, status: l.status === "SENT" ? "sent" : l.status === "FAILED" ? "failed" : l.status === "PENDING" ? "processing" : "skipped", error: l.errorMessage ?? "", at: l.createdAt })) });
    }
    const f = await getFlow(c.workspaceId, id);
    if (!f) return bad("That automation no longer exists.", 404);
    const [s] = await prisma.$queryRaw<{ matched: number; answered: number; back: number; handed: number }[]>`
      SELECT count(DISTINCT person)::int AS matched, count(DISTINCT person) FILTER (WHERE status='sent' AND kind IN ('public','private','desk'))::int AS answered,
        count(DISTINCT person) FILTER (WHERE kind='private' AND meta->>'step'='true')::int AS back, count(DISTINCT person) FILTER (WHERE kind='handover')::int AS handed
      FROM growth.auto_runs WHERE flow_id=${id} AND created_at > ${since} AND kind NOT IN ('hidden','reminder')`;
    const recent = await prisma.$queryRaw<{ person_name: string; in_text: string; status: string; error: string; created_at: Date }[]>`SELECT person_name, in_text, status, error, created_at FROM growth.auto_runs WHERE flow_id=${id} ORDER BY created_at DESC LIMIT 20`;
    const chat = !["youtube", "threads", "linkedin", "x"].includes(f.platform);
    const stages: Stage[] = [
      { label: "asked", value: s.matched + unanswered },
      { label: f.platform === "linkedin" ? "got a ready reply" : "used your words", value: s.matched },
      { label: "got an answer", value: s.answered },
      ...(chat ? [{ label: "wrote back", value: s.back }, { label: "went to the team", value: s.handed }] : []),
    ];
    return ok({ name: f.name, platform: f.platform, on: f.status === "on", stages, groups, unanswered, recent: recent.map((r) => ({ person: r.person_name || "Someone", said: r.in_text, status: r.status, error: r.error, at: r.created_at })) });
  });
}

const fix = z.object({ kind: z.enum(["instagram", "flow"]), id: z.string().min(1).max(60), words: z.string().trim().min(2).max(50) });
/** One tap: answer everyone who asks this way from now on. */
export async function POST(req: NextRequest) {
  return withMember(async (c) => {
    if (!c.boss) return bad("Ask an admin to add this.", 403);
    const p = fix.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad("Choose the words to add.");
    const { kind, id, words } = p.data;
    if (kind === "instagram") {
      const a = await prisma.automation.findFirst({ where: { id, workspaceId: c.workspaceId }, select: { keywords: true } });
      if (!a) return bad("That automation no longer exists.", 404);
      if (a.keywords.length >= 10) return bad("Instagram automations hold up to 10 words. Remove one you no longer need first.");
      if (!a.keywords.some((k) => k.toLowerCase() === words.toLowerCase())) await prisma.automation.update({ where: { id }, data: { keywords: [...a.keywords, words] } });
    } else {
      const f = await getFlow(c.workspaceId, id);
      if (!f) return bad("That automation no longer exists.", 404);
      if (f.config.trigger.words.length >= 20) return bad("This automation already has 20 words. Remove one first.");
      if (!f.config.trigger.words.some((k) => k.toLowerCase() === words.toLowerCase())) { f.config.trigger.words.push(words); await saveFlow(c.workspaceId, { ...f, builtBy: "" }); }
    }
    const rows = await prisma.$queryRaw<{ id: bigint; text: string }[]>`SELECT id, text FROM growth.auto_missed WHERE workspace_id=${c.workspaceId} AND scope_id=${id} AND done=false LIMIT 1000`;
    const hit = rows.filter((r) => groupMissed([{ text: r.text, person: "x" }])[0]?.words === words).map((r) => r.id);
    if (hit.length) await prisma.$executeRaw`UPDATE growth.auto_missed SET done=true WHERE id = ANY(${hit})`;
    return ok({ added: true });
  });
}
