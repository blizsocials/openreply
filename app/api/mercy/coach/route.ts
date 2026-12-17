import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { coachMercy, latestCoaching } from "@/lib/mercy/coach";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const client = req.nextUrl.searchParams.get("client") ?? "";
    return ok(client ? await latestCoaching(ws, client) : null);
  });
}

// POST {client, action:"run"} runs coaching now; {client, action:"apply", id, lessons:[string]} adds approved lessons to Mercy's notes.
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => ({}))) as { client?: string; action?: string; id?: string; lessons?: unknown };
    const agent = await prisma.dmAgent.findFirst({ where: { workspaceId: ws, instagramAccountId: String(b.client ?? "") } });
    if (!agent) return bad("Set up Mercy for this client first.");
    if (b.action === "run") {
      const report = await coachMercy(ws, agent.instagramAccountId);
      return report ? ok(await latestCoaching(ws, agent.instagramAccountId)) : bad("No conversations in the last 7 days to learn from yet.");
    }
    if (b.action === "apply") {
      const lessons = Array.isArray(b.lessons) ? b.lessons.map((x) => String(x).trim().slice(0, 200)).filter(Boolean).slice(0, 5) : [];
      if (!lessons.length) return bad("Pick at least one lesson.");
      const head = "LESSONS FROM REAL CONVERSATIONS";
      const base = agent.extraKnowledge.includes(head) ? agent.extraKnowledge : `${agent.extraKnowledge}${agent.extraKnowledge ? "\n\n" : ""}${head}`;
      const next = `${base}\n${lessons.map((l) => `- ${l}`).join("\n")}`;
      if (next.length > 4000) return bad("Mercy's notes are full (4,000 characters). Remove old lessons in Setup, then apply again.");
      await prisma.dmAgent.update({ where: { id: agent.id }, data: { extraKnowledge: next } });
      if (b.id) await prisma.$executeRaw`UPDATE growth.mercy_coaching SET applied = applied || ${JSON.stringify(lessons)}::jsonb WHERE id=${b.id}::uuid AND workspace_id=${ws}`;
      return ok({ extraKnowledge: next });
    }
    return bad("Unknown action");
  });
}
