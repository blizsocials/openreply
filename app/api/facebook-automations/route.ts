import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { decryptToken } from "@/lib/meta/oauth";
import { decodeFacebookLoginToken } from "@/lib/meta/facebook-login";
import { listFacebookPageAutomationPosts, subscribeFacebookPageAutomation } from "@/lib/meta/facebook-inbox";
import { getFacebookWebhookReadiness } from "@/lib/meta/facebook-webhook-readiness";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Rule = { id: string; instagram_account_id: string; page_id: string; post_id: string | null; name: string; kind: string; keyword: string; reply_text: string; active: boolean; created_at: Date };
type Count = { rule_id: string; status: string; count: bigint };
type Delivery = { status: string; error: string; created_at: Date; completed_at: Date | null };
const newRule = z.object({ accountId: z.string().min(1), name: z.string().trim().min(1).max(80), kind: z.enum(["comment", "message"]), postScope: z.string().optional(), keyword: z.string().trim().min(2).max(80), replyText: z.string().trim().min(1).max(2000) });
const toggle = z.object({ id: z.string().min(1), active: z.boolean() });

export async function GET(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (request.nextUrl.searchParams.has("readiness")) {
    try { return NextResponse.json({ success: true, data: { ...await getFacebookWebhookReadiness(), sendingEnabled: process.env.FACEBOOK_AUTOMATIONS_ENABLED === "true" } }); }
    catch (error) { return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not check Facebook webhooks" }, { status: 502 }); }
  }
  const accountId = request.nextUrl.searchParams.get("accountId");
  if (accountId) {
    const account = await prisma.instagramAccount.findFirst({ where: { id: accountId, workspaceId: ctx.workspaceId, provider: "META" }, select: { accessToken: true } });
    let composite = "";
    try { composite = decryptToken(account?.accessToken ?? ""); } catch { /* invalid connection */ }
    if (!decodeFacebookLoginToken(composite)) return NextResponse.json({ success: false, error: "This client has no linked Facebook Page." }, { status: 404 });
    try { return NextResponse.json({ success: true, data: { posts: await listFacebookPageAutomationPosts(composite) } }); }
    catch (error) { return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not load Page posts" }, { status: 502 }); }
  }
  const ruleId = request.nextUrl.searchParams.get("ruleId");
  if (ruleId) {
    const history = await prisma.$queryRaw<Delivery[]>`
      SELECT d.status, d.error, d.created_at, d.completed_at
      FROM growth.facebook_automation_deliveries d
      JOIN growth.facebook_automation_rules r ON r.id=d.rule_id AND r.workspace_id=${ctx.workspaceId}
      WHERE d.workspace_id=${ctx.workspaceId} AND d.rule_id=${ruleId}
      ORDER BY d.created_at DESC LIMIT 20`;
    return NextResponse.json({ success: true, data: history.map((d) => ({ status: d.status, error: d.error, createdAt: d.created_at, completedAt: d.completed_at })) });
  }
  const accounts = await prisma.instagramAccount.findMany({ where: { workspaceId: ctx.workspaceId, provider: "META" }, select: { id: true, username: true, accessToken: true } });
  const pages = accounts.flatMap((a) => {
    try {
      const fb = decodeFacebookLoginToken(decryptToken(a.accessToken));
      return fb ? [{ accountId: a.id, pageId: fb.page, name: a.username }] : [];
    } catch { return []; }
  });
  const [rules, counts] = await Promise.all([
    prisma.$queryRaw<Rule[]>`SELECT id, instagram_account_id, page_id, post_id, name, kind, keyword, reply_text, active, created_at FROM growth.facebook_automation_rules WHERE workspace_id=${ctx.workspaceId} ORDER BY created_at DESC LIMIT 100`,
    prisma.$queryRaw<Count[]>`SELECT rule_id, status, count(*) AS count FROM growth.facebook_automation_deliveries WHERE workspace_id=${ctx.workspaceId} GROUP BY rule_id, status`,
  ]);
  return NextResponse.json({ success: true, data: { pages, rules: rules.map((r) => ({ id: r.id, accountId: r.instagram_account_id, pageId: r.page_id, postId: r.post_id, name: r.name, kind: r.kind, keyword: r.keyword, replyText: r.reply_text, active: r.active, createdAt: r.created_at, sent: Number(counts.find((c) => c.rule_id === r.id && c.status === "sent")?.count ?? 0), failed: Number(counts.find((c) => c.rule_id === r.id && c.status === "failed")?.count ?? 0), processing: Number(counts.find((c) => c.rule_id === r.id && c.status === "processing")?.count ?? 0) })) } });
}

export async function POST(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) return NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 });
  const parsed = newRule.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Choose a Page, trigger, keyword and reply." }, { status: 400 });
  const account = await prisma.instagramAccount.findFirst({ where: { id: parsed.data.accountId, workspaceId: ctx.workspaceId, provider: "META" }, select: { accessToken: true } });
  let pageId: string | undefined;
  try { pageId = decodeFacebookLoginToken(decryptToken(account?.accessToken ?? ""))?.page; } catch { /* invalid Page token */ }
  if (!pageId) return NextResponse.json({ success: false, error: "This client has no linked Facebook Page. Refresh the Meta connection." }, { status: 400 });
  if (parsed.data.kind === "comment" && !parsed.data.postScope) return NextResponse.json({ success: false, error: "Choose one Page post or explicitly select all Page posts." }, { status: 400 });
  const postId = parsed.data.kind === "comment" && parsed.data.postScope !== "all" ? parsed.data.postScope ?? null : null;
  if (postId) {
    try {
      const posts = await listFacebookPageAutomationPosts(decryptToken(account!.accessToken));
      if (!posts.some((post) => post.id === postId)) return NextResponse.json({ success: false, error: "That post is not in this Page's recent posts. Refresh the post list." }, { status: 400 });
    } catch (error) { return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not verify Page post" }, { status: 502 }); }
  }
  const id = randomUUID();
  await prisma.$executeRaw`INSERT INTO growth.facebook_automation_rules (id,workspace_id,instagram_account_id,page_id,post_id,name,kind,keyword,reply_text) VALUES (${id},${ctx.workspaceId},${parsed.data.accountId},${pageId},${postId},${parsed.data.name},${parsed.data.kind},${parsed.data.keyword},${parsed.data.replyText})`;
  return NextResponse.json({ success: true, data: { id, active: false } }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) return NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 });
  const parsed = toggle.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Choose a rule and its status." }, { status: 400 });
  if (parsed.data.active) {
    if (process.env.FACEBOOK_AUTOMATIONS_ENABLED !== "true") return NextResponse.json({ success: false, error: "Facebook automatic replies are held until the Meta app is published and the Blizsocials Page test passes." }, { status: 409 });
    try {
      const readiness = await getFacebookWebhookReadiness();
      if (!readiness.ready) return NextResponse.json({ success: false, error: "The Meta app Page webhook is not active with this callback, feed, messages and Academy leadgen. Finish app-level webhook setup before activating a rule." }, { status: 409 });
    } catch (error) { return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not check Facebook webhooks" }, { status: 502 }); }
    const rows = await prisma.$queryRaw<Array<{ instagram_account_id: string; page_id: string }>>`
      SELECT instagram_account_id,page_id FROM growth.facebook_automation_rules WHERE id=${parsed.data.id} AND workspace_id=${ctx.workspaceId} LIMIT 1`;
    const rule = rows[0];
    if (!rule) return NextResponse.json({ success: false, error: "Rule not found." }, { status: 404 });
    const account = await prisma.instagramAccount.findFirst({ where: { id: rule.instagram_account_id, workspaceId: ctx.workspaceId, provider: "META" }, select: { accessToken: true } });
    let composite = "";
    try { composite = decryptToken(account?.accessToken ?? ""); } catch { /* invalid connection */ }
    if (decodeFacebookLoginToken(composite)?.page !== rule.page_id) return NextResponse.json({ success: false, error: "Page connection changed. Refresh Meta access before activation." }, { status: 409 });
    try {
      const subscription = await subscribeFacebookPageAutomation(composite);
      if (!subscription.success) throw new Error("Facebook did not confirm the Page webhook subscription");
    }
    catch (error) { return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not subscribe the Page to automation events" }, { status: 502 }); }
  }
  const count = await prisma.$executeRaw`UPDATE growth.facebook_automation_rules SET active=${parsed.data.active}, activated_at=CASE WHEN ${parsed.data.active} THEN now() ELSE NULL END, updated_at=now() WHERE id=${parsed.data.id} AND workspace_id=${ctx.workspaceId}`;
  if (!count) return NextResponse.json({ success: false, error: "Rule not found." }, { status: 404 });
  return NextResponse.json({ success: true });
}
