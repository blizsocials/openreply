import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { actuals, cleanGoals, currentMonth, GOAL_METRICS, monthElapsed, progress, readGoals, saveGoals } from "@/lib/growth/goals";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";

/** Monthly goals per client: GET every client's goals and progress for a month; POST sets one client's goals. */
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const month = req.nextUrl.searchParams.get("month") ?? currentMonth();
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return bad("Choose a month.");
    const accounts = await prisma.instagramAccount.findMany({ where: { workspaceId: ws }, select: { id: true, username: true, name: true }, orderBy: { username: "asc" } });
    const elapsed = monthElapsed(month);
    const clients = await Promise.all(accounts.map(async (a) => {
      const goals = await readGoals(ws, a.id, month);
      const set = Object.keys(goals).length > 0;
      return { id: a.id, username: a.username, name: a.name, goals, progress: set ? progress(goals, await actuals(ws, a.id, month), elapsed) : [] };
    }));
    return ok({ month, elapsed, metrics: GOAL_METRICS, clients });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => null)) as { client?: string; month?: string; goals?: unknown } | null;
    const month = String(b?.month ?? "");
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return bad("Choose a month.");
    const acc = await prisma.instagramAccount.findFirst({ where: { id: String(b?.client ?? ""), workspaceId: ws }, select: { id: true } });
    if (!acc) return bad("Choose a client.");
    const goals = cleanGoals(b?.goals);
    await saveGoals(ws, acc.id, month, goals);
    return ok({ goals });
  });
}
