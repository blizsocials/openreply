import { bad } from "@/lib/growth/http";
import { canManageWorkspace, getCurrentWorkspaceContext, type WorkspaceContext } from "@/lib/workspace-access";

/** Route helper that also knows whether this person may turn things on. */
export async function withMember(fn: (c: WorkspaceContext & { boss: boolean }) => Promise<Response>): Promise<Response> {
  const c = await getCurrentWorkspaceContext();
  if (!c) return bad("Unauthorized", 401);
  try { return await fn({ ...c, boss: canManageWorkspace(c.role) }); }
  catch (e) { return bad(e instanceof Error ? e.message : "Something went wrong", 500); }
}
