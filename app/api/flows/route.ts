import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { withMember } from "@/lib/flows/http";
import { collectLinkedin } from "@/lib/flows/linkedin";
import { gates, missing, prepare } from "@/lib/flows/ready";
import { getFlow, listFlows, saveFlow, setFlowStatus } from "@/lib/flows/store";
import { configSchema, FLOW_PLATFORMS, type FlowPlatform } from "@/lib/flows/types";
import { bad, ok } from "@/lib/growth/http";
import { decodeFacebookLoginToken } from "@/lib/meta/facebook-login";
import { decryptToken } from "@/lib/meta/oauth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export type Target = { platform: FlowPlatform; connectionId: string; targetId: string; clientId: string | null; name: string; handle: string; avatar: string | null };

/** Every account an automation can run on, without any secret. */
async function targets(ws: string): Promise<Target[]> {
  const [accounts, conns] = await Promise.all([
    prisma.instagramAccount.findMany({ where: { workspaceId: ws, provider: "META" }, select: { id: true, username: true, accessToken: true } }),
    prisma.socialConnection.findMany({ where: { workspaceId: ws, platform: { in: [...FLOW_PLATFORMS] } }, select: { id: true, platform: true, externalId: true, instagramAccountId: true, name: true, handle: true, clientName: true, avatarUrl: true } }),
  ]);
  const pages = accounts.flatMap((a): Target[] => {
    try {
      const page = decodeFacebookLoginToken(decryptToken(a.accessToken))?.page;
      return page ? [{ platform: "facebook", connectionId: a.id, targetId: page, clientId: a.id, name: a.username, handle: "", avatar: null }] : [];
    } catch { return []; }
  });
  return [...pages, ...conns.map((c): Target => {
    const platform = c.platform as FlowPlatform;
    // WhatsApp and Telegram events arrive per connection; the rest per account.
    return { platform, connectionId: c.id, targetId: platform === "whatsapp" || platform === "telegram" ? c.id : c.externalId, clientId: c.instagramAccountId, name: c.clientName || c.name || c.handle || "Account", handle: c.handle ?? "", avatar: platform === "whatsapp" || !/^https:/.test(c.avatarUrl ?? "") ? null : c.avatarUrl };
  })];
}

export async function GET() {
  return withMember(async (c) => {
    const [flows, list] = await Promise.all([listFlows(c.workspaceId), targets(c.workspaceId)]);
    return ok({ flows, targets: list, gates: gates(), canApprove: c.boss });
  });
}

const save = z.object({ id: z.string().max(60).optional(), platform: z.enum(FLOW_PLATFORMS), connectionId: z.string().max(60), name: z.string().trim().min(1, "Give it a name").max(100), mode: z.enum(["easy", "detailed"]), config: configSchema, then: z.enum(["save", "on", "review"]).default("save"), builtBy: z.string().trim().max(60).default("") });

export async function POST(req: NextRequest) {
  return withMember(async (c) => {
    const p = save.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad(p.error.issues[0]?.message ?? "Check the details and try again.");
    const d = p.data;
    const before = d.id ? await getFlow(c.workspaceId, d.id) : null;
    if (d.id && !before) return bad("That automation no longer exists.", 404);
    if (before?.status === "on" && !c.boss) return bad("This one is live. Ask an admin to change it, or pause it first.", 403);
    const target = (await targets(c.workspaceId)).find((t) => t.platform === d.platform && t.connectionId === d.connectionId);
    if (d.connectionId && !target) return bad("That account is no longer connected. Reconnect it under Clients.");
    const wantsOn = d.then === "on" || before?.status === "on";
    if (wantsOn || d.then === "review") { const m = missing(d.platform, d.config, d.connectionId); if (m) return bad(m); }
    // A new "next post" choice waits for a new post.
    if (d.config.trigger.scope === "next" && (d.then === "on" || before?.config.trigger.scope !== "next")) d.config.trigger.postId = null;
    const id = await saveFlow(c.workspaceId, { id: d.id, platform: d.platform, clientId: target?.clientId ?? null, connectionId: d.connectionId, targetId: target?.targetId ?? "", name: d.name, mode: d.mode, config: d.config, builtBy: d.builtBy });
    if (d.then === "save") return ok({ id, status: before?.status ?? "draft" });
    if (d.then === "review" || !c.boss) { await setFlowStatus(c.workspaceId, id, "review"); return ok({ id, status: "review" }); }
    return turnOn(c.workspaceId, id);
  });
}

async function turnOn(ws: string, id: string) {
  const f = await getFlow(ws, id);
  if (!f) return bad("That automation no longer exists.", 404);
  try { await prepare(f); } catch (e) { return Response.json({ success: false, saved: true, id, error: e instanceof Error ? e.message : "Could not turn it on" }, { status: 409 }); }
  await setFlowStatus(ws, id, "on");
  if (f.platform === "linkedin") await collectLinkedin(f, 5).catch((e) => prisma.$executeRaw`UPDATE growth.auto_flows SET last_error=${(e instanceof Error ? e.message : "LinkedIn did not answer").slice(0, 300)} WHERE id=${id}`);
  return ok({ id, status: "on" });
}

const change = z.object({ id: z.string().min(1).max(60), action: z.enum(["on", "pause", "review", "send_back", "copy"]), note: z.string().trim().max(500).default("") });
export async function PATCH(req: NextRequest) {
  return withMember(async (c) => {
    const p = change.safeParse(await req.json().catch(() => null));
    if (!p.success) return bad("Choose an automation.");
    const { id, action, note } = p.data;
    const f = await getFlow(c.workspaceId, id);
    if (!f) return bad("That automation no longer exists.", 404);
    if (action === "copy") return ok({ id: await saveFlow(c.workspaceId, { ...f, id: undefined, name: `${f.name} copy`.slice(0, 100), builtBy: "" }) });
    if (action === "on" && c.boss) return turnOn(c.workspaceId, id);
    if (action === "send_back" && !c.boss) return bad("Only an admin can send it back.", 403);
    const status = action === "pause" ? (f.status === "on" ? "paused" : "draft") : action === "send_back" ? "draft" : "review";
    await setFlowStatus(c.workspaceId, id, status, action === "send_back" ? note : "");
    return ok({ id, status });
  });
}

export async function DELETE(req: NextRequest) {
  return withMember(async (c) => {
    if (!c.boss) return bad("Only an admin can delete an automation.", 403);
    const n = await prisma.$executeRaw`DELETE FROM growth.auto_flows WHERE id=${req.nextUrl.searchParams.get("id") ?? ""} AND workspace_id=${c.workspaceId}`;
    return n ? ok({ deleted: true }) : bad("That automation no longer exists.", 404);
  });
}
