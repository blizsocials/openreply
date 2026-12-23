import { prisma } from "@/lib/db/client";

/**
 * Blizsocials: the free database has 20 connection slots. Serverless
 * instances that went to sleep can leave sessions open for hours, and once the
 * slots are full nobody can sign in and even deploys fail. The always-on worker
 * ends our own sessions that have sat idle for more than two minutes.
 */
export async function closeStaleConnections(): Promise<number> {
  const rows = await prisma.$queryRaw<{ closed: boolean }[]>`SELECT pg_terminate_backend(pid) AS closed FROM pg_stat_activity
    WHERE backend_type = 'client backend' AND state = 'idle' AND usename = current_user AND pid <> pg_backend_pid()
      AND state_change < now() - interval '2 minutes'`;
  return rows.filter((r) => r.closed).length;
}
