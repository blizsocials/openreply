import { after, NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { recordHeartbeat } from "@/lib/db/heartbeat";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";
import { refreshLongLivedToken } from "@/lib/meta/client";

const DAYS_BEFORE_EXPIRY = 10;

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET || process.env.NEXTAUTH_SECRET;

  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  await recordHeartbeat("refresh-tokens");
  after(async () => {
    const workspaceId = process.env.ACADEMY_LEADS_WORKSPACE_ID;
    if (!workspaceId) return;
    const { academyLeadEnabled, academyDeliveryStatus, flushAcademyLeads } = await import("@/lib/growth/academy-leads");
    if (!academyLeadEnabled(workspaceId)) return;
    try {
      await flushAcademyLeads(workspaceId);
      const { syncLeads } = await import("@/lib/growth/leads");
      const result = await syncLeads(workspaceId,true,3);
      const delivery = await academyDeliveryStatus(workspaceId);
      await prisma.operationalEvent.create({
        data: {
          workspaceId,
          source: "SYSTEM",
          level: result.warnings ? "WARNING" : "INFO",
          message: "Academy ad lead reconciliation completed",
          payload: { ...result, waiting: delivery.waiting, delivered: delivery.delivered },
        },
      });
    } catch (error) {
      console.warn("Academy ad lead reconciliation needs attention");
      await prisma.operationalEvent.create({
        data: {
          workspaceId,
          source: "SYSTEM",
          level: "ERROR",
          message: "Academy ad lead reconciliation failed",
          payload: { reason: error instanceof Error ? error.message.slice(0, 200) : "Unknown error" },
        },
      }).catch(() => {});
    }
  });

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() + DAYS_BEFORE_EXPIRY);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const usageReset = await prisma.workspace.updateMany({
    where: { usagePeriodStart: { lt: monthStart } },
    data: {
      usagePeriodStart: monthStart,
      dmsSentThisPeriod: 0,
    },
  });

  const accountsToRefresh = await prisma.instagramAccount.findMany({
    where: {
      accessToken: { not: "" },
      provider: "META",
      tokenExpiresAt: {
        not: null,
        lte: cutoffDate,
      },
    },
    select: {
      id: true,
      workspaceId: true,
      username: true,
      accessToken: true,
    },
  });

  const results: Array<{
    instagramAccountId: string;
    username: string;
    status: "refreshed" | "failed";
    error?: string;
  }> = [];

  for (const account of accountsToRefresh) {
    try {
      const currentToken = decryptToken(account.accessToken);
      const { accessToken: newToken, expiresIn } =
        await refreshLongLivedToken(currentToken);
      const encryptedToken = encryptToken(newToken);
      const newExpiry = new Date(Date.now() + expiresIn * 1000);

      await prisma.instagramAccount.update({
        where: { id: account.id },
        data: {
          accessToken: encryptedToken,
          tokenExpiresAt: newExpiry,
        },
      });

      results.push({
        instagramAccountId: account.id,
        username: account.username,
        status: "refreshed",
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      await prisma.operationalEvent.create({
        data: {
          workspaceId: account.workspaceId,
          source: "TOKEN_REFRESH",
          level: "ERROR",
          message: `Token refresh failed for @${account.username}: ${errorMessage}`,
          payload: {
            instagramAccountId: account.id,
            username: account.username,
          },
        },
      });

      results.push({
        instagramAccountId: account.id,
        username: account.username,
        status: "failed",
        error: errorMessage,
      });
    }
  }

  return NextResponse.json({
    success: true,
    data: {
      totalProcessed: accountsToRefresh.length,
      workspacesReset: usageReset.count,
      results,
    },
  });
}
