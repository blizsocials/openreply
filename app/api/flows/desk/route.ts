import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { withMember } from "@/lib/flows/http";
import { collectLinkedin, sendLinkedin } from "@/lib/flows/linkedin";
import { liveFlows } from "@/lib/flows/store";
import { bad, ok } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Row = { id: bigint; flow_id: string; flow_name: string; platform: string; kind: string; person_name: string; in_text: string; out_text: string; meta: Record<string, string>; error: string; created_at: Date };

/** Everything waiting for a person: LinkedIn replies to send, questions kept back, and hand-overs. */
export async function GET(req: NextRequest) {
  return withMember(async (c) => {
    if (req.nextUrl.searchParams.get("refresh") === "1") {
      for (const f of (await liveFlows("linkedin")).filter((x) => x.workspaceId === c.workspaceId)) {
        // LinkedIn limits daily requests, so a manual check is allowed every 15 minutes.
        const [r] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT (checked_at IS NULL OR checked_at < now() - interval '15 minutes') AS ok FROM growth.auto_flows WHERE id=${f.id}`;
        if (r?.ok) await collectLinkedin(f, 5).catch((e) => prisma.$executeRaw`UPDATE growth.auto_flows SET last_error=${(e instanceof Error ? e.message : "LinkedIn did not answer").slice(0, 300)}, checked_at=now() WHERE id=${f.id}`);
      }
    }
    const rows = await prisma.$queryRaw<Row[]>`
      SELECT r.id, r.flow_id, f.name AS flow_name, f.platform, r.kind, r.person_name, r.in_text, r.out_text, r.meta, r.error, r.created_at
      FROM growth.auto_runs r JOIN growth.auto_flows f ON f.id=r.flow_id WHERE r.workspace_id=${c.workspaceId} AND r.status='waiting' ORDER BY r.created_at DESC LIMIT 100`;
    return ok(rows.map((r) => ({ id: Number(r.id), flowId: r.flow_id, flowName: r.flow_name, platform: r.platform, kind: r.kind, person: r.person_name, said: r.in_text, draft: r.out_text, meta: r.meta, error: r.error, at: r.created_at })));
  });
}

export async function POST(req: NextRequest) {
  return withMember(async (c) => {
    const b = (await req.json().catch(() => null)) as { id?: unknown; action?: unknown; text?: unknown } | null;
    const id = Number(b?.id);
    if (!Number.isSafeInteger(id) || id <= 0) return bad("Choose a message.");
    if (b?.action === "send") {
      const text = String(b.text ?? "").trim();
      if (!text) return bad("Write the reply first.");
      await sendLinkedin(c.workspaceId, id, text.slice(0, 1250));
      return ok({ sent: true });
    }
    await prisma.$executeRaw`UPDATE growth.auto_runs SET status='dismissed', completed_at=now() WHERE id=${id} AND workspace_id=${c.workspaceId} AND status='waiting'`;
    return ok({ done: true });
  });
}
