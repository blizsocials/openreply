import { prisma } from "@/lib/db/client";
import { hideThreadsReply, replyOnThreads, threadsAccessToken, threadsRecent, threadsReplies } from "@/lib/connect/threads";
import { runEvent } from "@/lib/flows/run";
import { attachNext, liveFlows } from "@/lib/flows/store";

/** Closed until Meta allows reading and sending replies on Threads. */
export const threadsOpen = () => process.env.THREADS_REPLIES_ENABLED === "true";

export async function threadsTick() {
  if (!threadsOpen()) return;
  for (const f of await liveFlows("threads")) {
    try {
      const token = await threadsAccessToken(f.connectionId);
      if (f.config.trigger.scope === "next" && !f.config.trigger.postId) await attachNext(f, (await threadsRecent(f.connectionId)).map((t) => ({ id: t.id, createdAt: t.at, label: t.text.slice(0, 90) })));
      const posts = f.config.trigger.scope === "any" ? (await threadsRecent(f.connectionId)).slice(0, 5).map((p) => p.id) : f.config.trigger.postId ? [f.config.trigger.postId] : [];
      const me = await prisma.socialConnection.findUnique({ where: { id: f.connectionId }, select: { handle: true } });
      for (const postId of posts) {
        for (const r of await threadsReplies(token, postId)) {
          if (r.username && r.username === me?.handle?.replace(/^@/, "")) continue;
          await runEvent("threads", f.targetId, { id: r.id, kind: "comment", text: r.text, person: r.username || r.id, name: r.username, postId, at: r.at }, {
            privateAllowed: false,
            sendPublic: async (text) => { await replyOnThreads(token, r.id, text); },
            hide: () => hideThreadsReply(token, r.id),
          }, [f]);
        }
      }
      await prisma.$executeRaw`UPDATE growth.auto_flows SET last_error='', checked_at=now() WHERE id=${f.id}`;
    } catch (x) {
      await prisma.$executeRaw`UPDATE growth.auto_flows SET last_error=${(x instanceof Error ? x.message : "Threads check failed").slice(0, 300)}, checked_at=now() WHERE id=${f.id}`;
    }
  }
}
