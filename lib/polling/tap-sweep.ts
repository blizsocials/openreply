import { prisma } from "@/lib/db/client";
import { createInstagramContext } from "@/lib/instagram/provider";
import { instagramGraphBase } from "@/lib/meta/client";
import { metaFetch } from "@/lib/meta/facebook-login";
import { getDMQueue, MESSAGE_JOB_NAME, POSTBACK_JOB_NAME } from "@/lib/queue/client";
import { matchKeywords } from "@/lib/utils/keyword-matcher";

/**
 * Button taps and keyword messages, read from the chats themselves.
 *
 * Instagram tells an app about a tap only through a webhook, and webhooks reach
 * us only once the Meta app is published. Until then every person who followed
 * and tapped "I'm following, send it" was met with silence (found on 1 January
 * 2027: three taps, none answered). A tap also appears in the chat as a message
 * with the button's words, so the worker reads it there and hands it to the
 * same job a webhook would. When webhooks do arrive, the shared job id, the
 * per-message claim and "already answered" keep anyone from getting it twice.
 */

export type ChatMessage = { id: string; message?: string; created_time?: string; from?: { id?: string } };
export type TapRule = { id: string; requireFollow: boolean; followPromptButtonLabel: string | null; openingDmEnabled: boolean; openingDmButtonLabel: string | null; dmTriggerEnabled: boolean; keywords: string[]; matchAnyWord: boolean; wholeWordMatch: boolean };
export type Heard = { kind: "tap"; message: ChatMessage; options: { id: string; payload: string }[] } | { kind: "said-followed"; message: ChatMessage } | { kind: "keyword"; message: ChatMessage };

const DAY = 86_400_000;
const plain = (s: string) => s.toLowerCase().replace(/[\u2018\u2019\u02BC`]/g, "'").replace(/[\uFE0F]/g, "").replace(/\s+/g, " ").trim();
/** The labels a prompt uses when the automation has none of its own. */
const USUAL = ["I'm following, send it", "I'm following ✅"];
/** Instagram shows 20 characters of a button, so a longer label comes back cut short. */
const same = (label: string, said: string) => plain(label) === said || plain(label.slice(0, 20)) === said;
/** "Done", "I have followed", "followed already": what people type when they do not tap. */
const FOLLOWED = /^(ok(ay)?,? ?)?(i( have|'ve| am|'m)? ?)?(just |already |now )*(done|follow(ed|ing)?)( you| now| already| the page| back| done| sir| ma)*[.! 👍🙏💛✅❤️]*$/iu;

/** What the newest unanswered messages in a chat are asking for. `messages` are newest first. */
export function hear(messages: ChatMessage[], ownId: string, rules: TapRule[], now: number): Heard | null {
  const unanswered: ChatMessage[] = [];
  for (const m of messages) {
    if (m.from?.id === ownId) break;
    unanswered.push(m);
  }
  for (const m of unanswered) {
    const said = plain(m.message ?? "");
    // Instagram lets us answer for 24 hours after they last wrote.
    if (!said || !m.created_time || now - Date.parse(m.created_time) > DAY - 10 * 60_000) continue;
    const options = rules.flatMap((r) => {
      const gate = r.requireFollow && (r.followPromptButtonLabel ? [r.followPromptButtonLabel] : USUAL).some((l) => same(l, said));
      const open = r.openingDmEnabled && !!r.openingDmButtonLabel && same(r.openingDmButtonLabel, said);
      return gate ? [{ id: r.id, payload: `followcheck:${r.id}` }] : open ? [{ id: r.id, payload: `${r.requireFollow ? "followcheck" : "reveal"}:${r.id}:open` }] : [];
    });
    if (options.length) return { kind: "tap", message: m, options };
    if (said.length <= 40 && FOLLOWED.test(said)) return { kind: "said-followed", message: m };
    if (rules.some((r) => r.dmTriggerEnabled && !r.matchAnyWord && matchKeywords(m.message ?? "", r.keywords, r.wholeWordMatch).matched)) return { kind: "keyword", message: m };
  }
  return null;
}

/** When each account was last read, and the last change seen in each chat. In memory: after a restart the last day is read again, safely. */
const readAt = new Map<string, number>(), changed = new Map<string, string>();
const BUSY_MS = 20_000, QUIET_MS = 90_000;
let running = false;

async function ask<T>(token: string, path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${instagramGraphBase()}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const r = await metaFetch(url.toString(), { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
  const d = (await r.json().catch(() => null)) as (T & { error?: { code?: number; message?: string } }) | null;
  if (!r.ok || !d || d.error) throw new Error(d?.error?.message ?? `Instagram answered ${r.status}`);
  return d;
}

/** Runs every 20 seconds. An account is read that often for two hours after anything was sent, otherwise every 90 seconds. */
export async function sweepTaps(now = Date.now()): Promise<{ taps: number; keywords: number }> {
  const out = { taps: 0, keywords: 0 };
  if (running) return out;
  running = true;
  try {
    const automations = await prisma.automation.findMany({
      where: { isActive: true, OR: [{ requireFollow: true }, { openingDmEnabled: true }, { dmTriggerEnabled: true }], instagramAccount: { provider: "META" } },
      select: { id: true, requireFollow: true, followPromptButtonLabel: true, openingDmEnabled: true, openingDmButtonLabel: true, dmTriggerEnabled: true, keywords: true, matchAnyWord: true, wholeWordMatch: true, workspaceId: true, instagramAccount: true },
    });
    const accounts = [...new Map(automations.map((a) => [a.instagramAccount.id, a.instagramAccount])).values()];
    const due = accounts.filter((a) => now - (readAt.get(a.id) ?? 0) >= BUSY_MS - 1000);
    if (!due.length) return out;
    const busy = new Set((await prisma.dmLog.groupBy({ by: ["instagramAccountId"], where: { instagramAccountId: { in: due.map((a) => a.id) }, updatedAt: { gte: new Date(now - 2 * 3_600_000) } } })).map((x) => x.instagramAccountId));
    // Where Mercy answers the messages, a keyword is hers to answer too.
    const mercy = new Set((await prisma.dmAgent.findMany({ where: { enabled: true, instagramAccountId: { in: due.map((a) => a.id) } }, select: { instagramAccountId: true } })).map((m) => m.instagramAccountId));
    for (const account of due) {
      if (!busy.has(account.id) && now - (readAt.get(account.id) ?? 0) < QUIET_MS - 1000) continue;
      readAt.set(account.id, now);
      try {
        const r = await sweepAccount(account, automations.filter((a) => a.instagramAccount.id === account.id).map((a) => (mercy.has(account.id) ? { ...a, dmTriggerEnabled: false } : a)), now);
        out.taps += r.taps; out.keywords += r.keywords;
      } catch (e) {
        console.warn(`[Taps] @${account.username}:`, e instanceof Error ? e.message : e);
      }
    }
    return out;
  } finally {
    running = false;
  }
}

type Account = Parameters<typeof createInstagramContext>[0] & { id: string; instagramId: string; username: string };
async function sweepAccount(account: Account, rules: TapRule[], now: number) {
  const out = { taps: 0, keywords: 0 };
  const context = await createInstagramContext(account);
  if (context.provider !== "META") return out;
  // Names and times only, which even the slowest inbox answers; then just the chats that changed.
  const list = await ask<{ data?: { id: string; updated_time?: string; participants?: { data?: { id: string; username?: string }[] } }[] }>(context.accessToken, `${account.instagramId}/conversations`, { platform: "instagram", fields: "id,updated_time,participants", limit: "25" });
  const fresh = (list.data ?? []).filter((c) => c.updated_time && now - Date.parse(c.updated_time) < DAY && changed.get(c.id) !== c.updated_time).slice(0, 15);
  for (const chat of fresh) {
    const person = chat.participants?.data?.find((p) => p.id !== account.instagramId);
    if (!person) continue;
    const full = await ask<{ messages?: { data?: ChatMessage[] } }>(context.accessToken, chat.id, { fields: "messages.limit(8){id,message,from,created_time}" }).catch(() => null);
    if (!full) continue; // tried again next time
    const heard = hear(full.messages?.data ?? [], account.instagramId, rules, now);
    if (heard?.kind === "tap") {
      const payload = heard.options.length === 1 ? heard.options[0].payload : await newestOf(account.id, person.id, heard.options);
      await tap(account, person.id, payload, heard.message.id);
      out.taps++;
    } else if (heard?.kind === "said-followed") {
      const waiting = await waitingFor(account.id, person.id, rules, now);
      if (waiting) { await tap(account, person.id, `followcheck:${waiting}`, heard.message.id); out.taps++; }
    } else if (heard?.kind === "keyword") {
      await getDMQueue().add(MESSAGE_JOB_NAME, { instagramAccountId: account.instagramId, accountConnectionId: account.id, messageId: heard.message.id, messageText: heard.message.message ?? "", senderId: person.id }, { jobId: `message_${account.instagramId}_${Buffer.from(heard.message.id).toString("base64url")}` });
      out.keywords++;
    }
    changed.set(chat.id, chat.updated_time!);
  }
  if (changed.size > 5000) changed.clear();
  return out;
}

/** The same job, with the same id, a webhook would have made. */
const tap = (account: Account, userId: string, payload: string, mid: string) =>
  getDMQueue().add(POSTBACK_JOB_NAME, { instagramAccountId: account.instagramId, accountConnectionId: account.id, userId, payload, mid }, { jobId: `postback_${account.instagramId}_${userId}_${mid.replace(/:/g, "_")}` });

/** Two automations can share a button label. The one that last wrote to this person is the one they answered. */
async function newestOf(accountId: string, userId: string, options: { id: string; payload: string }[]) {
  const last = await prisma.dmLog.findFirst({ where: { instagramAccountId: accountId, commenterId: userId, automationId: { in: options.map((o) => o.id) }, NOT: { commentId: { startsWith: "reveal:" } } }, orderBy: { createdAt: "desc" }, select: { automationId: true } });
  return (options.find((o) => o.id === last?.automationId) ?? options[0]).payload;
}

/** The follow prompt this person has not had an answer to yet, if any. */
async function waitingFor(accountId: string, userId: string, rules: TapRule[], now: number): Promise<string | null> {
  const gates = rules.filter((r) => r.requireFollow).map((r) => r.id);
  if (!gates.length) return null;
  const logs = await prisma.dmLog.findMany({ where: { instagramAccountId: accountId, commenterId: userId, automationId: { in: gates }, status: "SENT", createdAt: { gte: new Date(now - 30 * DAY) } }, orderBy: { createdAt: "desc" }, select: { automationId: true, commentId: true } });
  const asked = logs.find((l) => !l.commentId.startsWith("reveal:"));
  return asked && !logs.some((l) => l.commentId.startsWith("reveal:") && l.automationId === asked.automationId) ? asked.automationId : null;
}
