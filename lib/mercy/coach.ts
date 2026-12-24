import { prisma } from "@/lib/db/client";
import { aiReady, generate } from "@/lib/growth/ai";
import { MERCY_PLAYBOOK } from "./playbook";

/** The manual's eight rules, the yardstick for every lesson. */
const RULES = MERCY_PLAYBOOK.slice(MERCY_PLAYBOOK.indexOf("THE EIGHT RULES"), MERCY_PLAYBOOK.indexOf("HOW YOU WRITE")).replaceAll("{HANDOFF}", "the team").replaceAll("{LINK}", "the discovery link").replaceAll("{NAME}", "Mercy");

/**
 * Mercy coaching: compare last week's conversations that moved forward (hot,
 * booked, handed over) with ones that stalled or were lost, and suggest short
 * lessons for her notes. Nothing changes until staff press Apply.
 */
export type Coaching = { summary: string; wins: string[]; lostAt: string[]; lessons: { lesson: string; why: string }[]; stats: Record<string, number> };

const GOOD = ["hot", "booked", "handoff"];

export async function coachMercy(workspaceId: string, instagramAccountId: string, days = 7): Promise<Coaching | null> {
  if (!aiReady()) throw new Error("Add GEMINI_API_KEY in Vercel to switch on Mercy coaching.");
  const since = new Date(Date.now() - days * 86_400_000);
  const threads = await prisma.dmAgentThread.findMany({ where: { workspaceId, instagramAccountId, updatedAt: { gte: since } }, select: { conversationId: true, stage: true }, take: 60, orderBy: { updatedAt: "desc" } });
  if (!threads.length) return null;
  const turns = await prisma.dmAgentTurn.findMany({ where: { conversationId: { in: threads.map((t) => t.conversationId) }, status: { in: ["SENT", "HANDOFF", "DRAFT"] } }, orderBy: { createdAt: "asc" }, select: { conversationId: true, inbound: true, reply: true } });
  const stats: Record<string, number> = { conversations: threads.length };
  for (const t of threads) stats[t.stage] = (stats[t.stage] ?? 0) + 1;
  // Names and numbers are removed before anything goes to the AI.
  const scrub = (s: string) => s.replace(/\+?\d[\d\s-]{6,}\d/g, "[number]").replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]").slice(0, 400);
  const block = (good: boolean) => threads.filter((t) => GOOD.includes(t.stage) === good).slice(0, 12).map((t, i) => {
    const lines = turns.filter((x) => x.conversationId === t.conversationId).slice(-8).map((x) => `Customer: ${scrub(x.inbound)}\nMercy: ${scrub(x.reply)}`).join("\n");
    return `Conversation ${i + 1} (ended at stage: ${t.stage})\n${lines}`;
  }).join("\n\n");
  const raw = await generate(`You coach Mercy, an AI Instagram DM sales assistant for a Lagos agency. Study last week's real conversations.
CONVERSATIONS THAT MOVED FORWARD (hot, booked or handed to a person):
${block(true) || "none"}

CONVERSATIONS THAT STALLED OR WERE LOST:
${block(false) || "none"}

THE STANDARD (from the Blizsocials sales training manual):
${RULES}

Find what Mercy did in the good ones that the stalled ones lacked, exactly where people dropped off, and any reply that broke a rule of the standard (name the rule). Write at most 5 short lessons Mercy can follow in future replies. Each lesson must be a plain instruction under 160 characters, based only on these conversations and consistent with the standard, never inventing prices, offers or facts.
Reply with JSON only: {"summary":string (2 sentences),"wins":[string],"lostAt":[string] (the moments people went quiet),"lessons":[{"lesson":string,"why":string}]}`, { json: true, temperature: 0.3, timeoutMs: 50000 });
  let parsed: Omit<Coaching, "stats">;
  try { parsed = JSON.parse(raw); } catch { throw new Error("The coaching answer was not usable. Try again."); }
  const report: Coaching = { summary: parsed.summary ?? "", wins: parsed.wins ?? [], lostAt: parsed.lostAt ?? [], lessons: (parsed.lessons ?? []).slice(0, 5), stats };
  await prisma.$executeRaw`INSERT INTO growth.mercy_coaching(workspace_id,instagram_account_id,report) VALUES(${workspaceId},${instagramAccountId},${JSON.stringify(report)}::jsonb)`;
  return report;
}

export async function latestCoaching(workspaceId: string, instagramAccountId: string) {
  const [row] = await prisma.$queryRaw<{ id: string; report: Coaching; applied: string[]; created_at: Date }[]>`
    SELECT id, report, applied, created_at FROM growth.mercy_coaching WHERE workspace_id=${workspaceId} AND instagram_account_id=${instagramAccountId} ORDER BY created_at DESC LIMIT 1`;
  return row ?? null;
}

export function coachingText(username: string, c: Coaching) {
  return [`Mercy coaching for @${username}`, c.summary, ...c.lessons.map((l, i) => `${i + 1}. ${l.lesson}`), "Apply the ones you agree with on the Mercy page."].join("\n");
}
