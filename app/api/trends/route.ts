import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { upcomingMoments } from "@/lib/growth/moments";
import { nigeriaSearches } from "@/lib/growth/searches";
import { addTeamTrend, draftFromPitch, ideasForMoment, listPitches, scanClient } from "@/lib/growth/trend-pitches";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

// GET ?client=<instagram account id> → that client's live trend pitches (all clients without one).
export async function GET(req: NextRequest) {
  // ?view=now: what is coming up and what Nigeria is searching for, the same for every client.
  if (req.nextUrl.searchParams.get("view") === "now") return withWorkspace(async (ws) => ok({
    moments: upcomingMoments(new Date(), 60),
    searches: await nigeriaSearches().catch(() => []),
    voices: (await prisma.$queryRaw<{ id: string }[]>`SELECT instagram_account_id AS id FROM growth.voices WHERE workspace_id=${ws}`).map((v) => v.id),
  }));
  return withWorkspace(async (ws) => ok(await listPitches(ws, req.nextUrl.searchParams.get("client"))));
}

// POST { action: scan | add | send | draft | dismiss, ... }
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) return bad("Expected JSON");
    const action = text(b.action, 20);
    if (action === "scan") {
      const client = text(b.client, 40);
      const r = await scanClient(ws, client);
      if (r.reason) return bad(r.reason);
      return ok(r);
    }
    if (action === "add") {
      const client = text(b.client, 40);
      const title = text(b.title, 300);
      const url = text(b.url, 600);
      if (title.length < 4) return bad("Describe the trend in a few words.");
      if (url && !/^https?:\/\/\S+\.\S+/.test(url)) return bad("The link must start with https://");
      const r = await addTeamTrend(ws, client, { title, url, note: text(b.note, 300) });
      if (!r.fit) return bad(r.reason ?? "It does not fit this brand.");
      return ok(r.pitch);
    }
    if (action === "moment") return ok(await ideasForMoment(ws, text(b.client, 40), text(b.moment, 60)));
    const id = text(b.id, 40);
    if (!isId(id)) return bad("Choose a trend.");
    if (action === "send") {
      const n = await prisma.$executeRaw`UPDATE growth.trend_pitches SET status='sent', sent_at=now() WHERE id=${id}::uuid AND workspace_id=${ws} AND status='new'`;
      if (!n) return bad("This trend was already sent or handled.");
      return ok({ sent: true });
    }
    if (action === "draft") return ok({ postId: await draftFromPitch(ws, id, false) });
    if (action === "dismiss") {
      await prisma.$executeRaw`UPDATE growth.trend_pitches SET status='dismissed' WHERE id=${id}::uuid AND workspace_id=${ws} AND status IN ('new','sent','declined')`;
      return ok({ dismissed: true });
    }
    return bad("Unknown action");
  });
}
