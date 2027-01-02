import { NextRequest } from "next/server";
import { driveConnection } from "@/lib/connect/gdrive";
import { bad, ok } from "@/lib/growth/http";
import { cleanPublishedVideos, clearOldStore, driveStore, oldStore } from "@/lib/publishing/clean-videos";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";
export const maxDuration = 60;
const say = (e: unknown) => ({ error: e instanceof Error ? e.message : "No answer" });

/** What videos we are keeping, where, and for which posts. */
export async function GET() {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx || !canManageWorkspace(ctx.role)) return bad("Only an owner or admin can do this", 403);
  const c = await driveConnection(ctx.workspaceId);
  const [drive, old] = await Promise.all([c ? driveStore(c.id).catch(say) : [], oldStore().then((l) => l.map(({ name, size, at, used }) => ({ name, size, at, used }))).catch(say)]);
  return ok({ drive, old });
}

/** { what: "old" } empties the older storage; anything else runs the 48 hour rule now. */
export async function POST(req: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx || !canManageWorkspace(ctx.role)) return bad("Only an owner or admin can do this", 403);
  const { what } = (await req.json().catch(() => ({}))) as { what?: string };
  try { return ok(what === "old" ? await clearOldStore() : await cleanPublishedVideos()); } catch (e) { return bad(say(e).error, 502); }
}
