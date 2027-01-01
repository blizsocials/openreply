/**
 * Comment reconciliation (polling safety net).
 *
 * Instagram webhooks are best-effort and never fire for a large class of
 * comments (collapsed "load more" comments, non-follower / low-signal accounts,
 * anything Instagram filters). Those comments are otherwise invisible: never
 * replied to, never DM'd.
 *
 * This sweep is deliberately narrow. For each active campaign it looks only at
 * that campaign's post, only at recent comments, and acts on a comment ONLY when
 * both are true:
 *   1. the comment matches the campaign keyword, and
 *   2. the account owner has not already replied to it.
 * The reply check reads the comment's actual replies on Instagram, so a comment
 * you (or the tool) already answered is skipped — the poll never re-touches
 * handled comments. Each sweep is capped so it can never flood the comment API
 * (which Instagram rate-limits aggressively, error 368).
 *
 * It runs on an interval in the worker process because Vercel's free crons only
 * fire once a day. Matching and sending reuse the worker's processComment, so
 * rate limiting and logging behave exactly as for webhook-delivered comments.
 *
 * Known limitation, handled not fixed: comments removed by Instagram's Hidden
 * Words / spam filter may not be returned by the Graph API at all. Disable that
 * filter on the account to widen results.
 */

import { MAX_COMMENT_SEND_ATTEMPTS } from "@/lib/queue/comment-delivery";
import { hasLegacyUnconfirmedDelivery } from "@/lib/instagram/delivery-errors";
import { prisma } from "@/lib/db/client";
import { getDMQueue } from "@/lib/queue/client";
import {
  getRecentMediaComments,
  getUserMedia,
  MetaApiError,
  type InstagramComment,
} from "@/lib/instagram/provider";
import {
  createInstagramContext,
  type InstagramContext,
} from "@/lib/instagram/provider";
import { matchKeywords } from "@/lib/utils/keyword-matcher";

// Only consider comments from the last few days — older ones are outside
// Instagram's private-reply window anyway, so a DM to them would just fail.
const LOOKBACK_HOURS = Number(process.env.COMMENT_POLL_LOOKBACK_HOURS ?? 72);
// Hard cap on how many new comments a single campaign can enqueue per sweep, so
// a viral post drains gradually instead of bursting into the comment API.
const MAX_NEW_PER_SWEEP = Number(process.env.COMMENT_POLL_MAX_PER_SWEEP ?? 30);
// For "any post" campaigns. The list of posts carries each one's comment count,
// so the last 30 posts can be watched with one question and only those whose
// count moved are opened. It used to be the newest 6, which for somebody who
// posts three times a day is two days: a Reel that took off later got no answers.
const RECENT_MEDIA_LIMIT = 30;
/** A post is read again for this long after its count moves, so a reply that failed is retried. */
const WARM_MS = 30 * 60_000;
/** The newest few are opened this often whatever the count says, in case it lags. */
const ANYWAY_MS = 8 * 60_000;
const counts = new Map<string, { n: number; warmUntil: number; readAt: number }>();
/** Which of these posts are worth opening now. Newest first in, newest first out. */
export function worthReading(media: { id: string; comments_count?: number }[], now: number): string[] {
  return media.filter((m, i) => {
    const was = counts.get(m.id), n = m.comments_count;
    const moved = n === undefined || (was ? n !== was.n : n > 0);
    const warmUntil = moved ? now + WARM_MS : was?.warmUntil ?? 0;
    const read = now < warmUntil || (i < 6 && now - (was?.readAt ?? 0) >= ANYWAY_MS);
    counts.set(m.id, { n: n ?? 0, warmUntil, readAt: read ? now : was?.readAt ?? 0 });
    return read;
  }).map((m) => m.id);
}

interface SweepStat {
  campaign: string;
  keywords: string;
  matched: number;
  alreadyReplied: number;
  enqueued: number;
  errors: string[];
}

function errMessage(error: unknown): string {
  if (error instanceof MetaApiError)
    return `Meta ${error.code}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return "Unknown error";
}

/** One reconciliation pass across every active campaign. */
export async function reconcileComments(options: { backoff?: boolean } = {}): Promise<void> {
  const automations = await prisma.automation.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      postId: true,
      matchAnyPost: true,
      matchAnyWord: true,
      keywords: true,
      wholeWordMatch: true,
      publicReplyEnabled: true,
      workspaceId: true,
      instagramAccount: {
        select: {
          id: true,
          instagramId: true,
          username: true,
          accessToken: true,
          provider: true,
          workspaceId: true,
          zernioAccountId: true,
        },
      },
    },
  });

  const sinceMs = Date.now() - LOOKBACK_HOURS * 60 * 60 * 1000;
  const tokenCache = new Map<string, InstagramContext | null>();
  // One pass reads each account's feed and each post's comments once, however
  // many campaigns watch them (5 campaigns on one account used to mean 5x calls).
  const mediaCache = new Map<string, Promise<string[]>>();
  const commentCache = new Map<string, Promise<InstagramComment[]>>();
  const now = Date.now();
  const accountsSeen = new Set<string>();

  for (const automation of automations) {
    const accountId = automation.instagramAccount.id;
    if (!accountsSeen.has(accountId)) {
      accountsSeen.add(accountId);
      if (options.backoff && !sweepDue(accountId, now)) continue;
      if (!options.backoff) sweepDueCache.set(accountId, true);
    } else if (!sweepDueCache.get(accountId)) continue;
    const stat = await sweepCampaign({
      automation: automation,
      sinceMs: sinceMs,
      tokenCache: tokenCache,
      mediaCache,
      commentCache,
    }).catch(
      (error): SweepStat => ({
        campaign: automation.name,
        keywords: automation.keywords.join(","),
        matched: 0,
        alreadyReplied: 0,
        enqueued: 0,
        errors: [errMessage(error)],
      })
    );
    await recordSweep(automation.workspaceId, stat);
  }
  if (options.backoff) for (const id of accountsSeen) if (sweepDueCache.get(id)) settleAccount(id, newestSeen.get(id) ?? 0, now);
  newestSeen.clear();
  sweepDueCache.clear();
}

/*
 * Quiet-account back-off. An account with no new comments is swept less often:
 * every 90 s while active, then at most 3 minutes apart when quiet. Any
 * new comment snaps it back to every sweep. Webhooks, once the Meta app is
 * published, deliver comments instantly; this sweep is the safety net.
 */
// A quiet account now costs one question a pass, so nobody waits more than about 3 minutes.
const QUIET_STEPS = [1, 1, 2, 2]; // sweeps to skip after 0, 1, 2, 3+ quiet passes
const accountState = new Map<string, { quiet: number; lastNewest: number; nextAt: number }>();
const sweepDueCache = new Map<string, boolean>();
const newestSeen = new Map<string, number>();
const SWEEP_MS = Number(process.env.COMMENT_POLL_INTERVAL_MS ?? 90_000);
export function sweepDue(accountId: string, now: number): boolean {
  const s = accountState.get(accountId);
  const due = !s || now >= s.nextAt;
  sweepDueCache.set(accountId, due);
  return due;
}
function settleAccount(accountId: string, newest: number, now: number) {
  const s = accountState.get(accountId) ?? { quiet: 0, lastNewest: 0, nextAt: 0 };
  if (newest > s.lastNewest) { s.quiet = 0; s.lastNewest = newest; } else s.quiet += 1;
  const skip = QUIET_STEPS[Math.min(s.quiet, QUIET_STEPS.length - 1)];
  s.nextAt = now + (skip - 1) * SWEEP_MS + SWEEP_MS * 0.5;
  accountState.set(accountId, s);
  newestSeen.delete(accountId);
}
export function __resetSweepState() { counts.clear(); accountState.clear(); sweepDueCache.clear(); newestSeen.clear(); }

async function sweepCampaign({
  automation,
  sinceMs,
  tokenCache,
  mediaCache = new Map(),
  commentCache = new Map(),
}: {
  automation: {
    id: string;
    name: string;
    postId: string | null;
    matchAnyPost: boolean;
    matchAnyWord: boolean;
    keywords: string[];
    wholeWordMatch: boolean;
    publicReplyEnabled: boolean;
    instagramAccount: {
      id: string;
      instagramId: string;
      username: string;
      accessToken: string;
      provider: "META" | "ZERNIO";
      workspaceId: string;
      zernioAccountId: string | null;
    };
  };
  sinceMs: number;
  tokenCache: Map<string, InstagramContext | null>;
  mediaCache?: Map<string, Promise<string[]>>;
  commentCache?: Map<string, Promise<InstagramComment[]>>;
}): Promise<SweepStat> {
  const account = automation.instagramAccount;
  const stat: SweepStat = {
    campaign: automation.name,
    keywords: automation.matchAnyWord
      ? "(any word)"
      : automation.keywords.join(","),
    matched: 0,
    alreadyReplied: 0,
    enqueued: 0,
    errors: [],
  };

  // Decrypt the account token once per sweep.
  let accessToken = tokenCache.get(account.id);
  if (accessToken === undefined) {
    try {
      accessToken = await createInstagramContext(account);
    } catch {
      accessToken = null;
    }
    tokenCache.set(account.id, accessToken);
  }
  if (!accessToken) {
    stat.errors.push("Failed to decrypt access token");
    return stat;
  }

  // Which media this campaign covers: its own post, or the recent feed if it
  // matches any post.
  const mediaIds: string[] = [];
  if (automation.postId) {
    mediaIds.push(automation.postId);
    mediaIds.push(...(await adMediaFor(automation.postId)));
  } else if (automation.matchAnyPost) {
    try {
      const ctx = accessToken;
      let feed = mediaCache.get(account.id);
      if (!feed) {
        feed = getUserMedia({ context: ctx, limit: RECENT_MEDIA_LIMIT }).then((media) => worthReading(media, Date.now()));
        mediaCache.set(account.id, feed);
        feed.catch(() => mediaCache.delete(account.id));
      }
      mediaIds.push(...(await feed));
    } catch (error) {
      stat.errors.push(`Media list: ${errMessage(error)}`);
    }
  }
  if (mediaIds.length === 0) return stat;

  const queue = getDMQueue();

  for (const mediaId of mediaIds) {
    let comments: InstagramComment[];
    try {
      let pending = commentCache.get(mediaId);
      if (!pending) {
        pending = getRecentMediaComments({ context: accessToken, mediaId: mediaId, sinceMs: sinceMs });
        commentCache.set(mediaId, pending);
        pending.catch(() => commentCache.delete(mediaId));
      }
      comments = await pending;
      const newest = comments.reduce((m, x) => Math.max(m, Date.parse(x.timestamp) || 0), 0);
      if (newest > (newestSeen.get(account.id) ?? 0)) newestSeen.set(account.id, newest);
    } catch (error) {
      stat.errors.push(`Comments ${mediaId}: ${errMessage(error)}`);
      continue;
    }

    // Keep only comments that (a) aren't the account's own, (b) match the
    // keyword, and (c) have no reply from the account owner yet.
    const needsAction = comments.filter((c) => {
      const authorId = c.from?.id;
      if (!authorId || authorId === account.instagramId) return false;

      const matched = automation.matchAnyWord
        ? true
        : matchKeywords(
            c.text ?? "",
            automation.keywords,
            automation.wholeWordMatch
          ).matched;
      if (!matched) return false;
      stat.matched += 1;

      const ownerReplied = (c.replies?.data ?? []).some(
        (r) => r.from?.id === account.instagramId
      );
      if (ownerReplied) {
        stat.alreadyReplied += 1;
        return false;
      }
      return true;
    });
    if (needsAction.length === 0) continue;

    // Second guard against races: skip comments this campaign has already fully
    // handled. "Fully handled" depends on the campaign: if it posts a public
    // reply, the completion signal is publicReplySentAt (a DM alone is not
    // enough — the reply still has to land); otherwise a SENT DM is enough. This
    // is what lets a comment whose DM sent but whose public reply failed come
    // back and retry the reply.
    const logs = await prisma.dmLog.findMany({
      where: {
        automationId: automation.id,
        commentId: { in: needsAction.map((c) => c.id) },
      },
      select: {
        commentId: true, status: true, attempts: true, errorMessage: true,
        dmDeliveryUnconfirmed: true, publicReplySentAt: true,
        publicReplyDeliveryUnconfirmed: true,
      },
    });
    const handledSet = new Set(logs.filter((log) => {
      const dmStopped = log.status === "SENT" || log.status === "SKIPPED_PLAN_LIMIT" ||
        log.dmDeliveryUnconfirmed || log.attempts >= MAX_COMMENT_SEND_ATTEMPTS ||
        (log.status === "FAILED" && hasLegacyUnconfirmedDelivery(log.errorMessage));
      const replyStopped = !automation.publicReplyEnabled ||
        log.publicReplySentAt || log.publicReplyDeliveryUnconfirmed;
      return dmStopped && replyStopped;
    }).map((log) => log.commentId));

    // Oldest first, so whoever commented earliest gets answered first, capped.
    const fresh = needsAction
      .filter((c) => !handledSet.has(c.id))
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
      .slice(0, MAX_NEW_PER_SWEEP);

    for (const c of fresh) {
      // No deterministic jobId here: a retained completed/failed job from an
      // earlier sweep would otherwise be treated as a duplicate and silently
      // drop this add, so the comment would never be retried. Dedup is handled
      // above and by the worker's atomic, durable per-leg claims. Send attempts
      // are counted in DmLog across jobs, so a sweep cannot reset the budget.
      await queue.add("process-comment", {
        instagramAccountId: account.instagramId,
        accountConnectionId: account.id,
        commentId: c.id,
        commentText: c.text ?? "",
        commenterId: c.from!.id,
        commenterName: c.from?.username,
        mediaId,
        // When the sweep is looking at an ad, the campaign is bound to the post
        // the ad was made from: without this the worker matches nothing and
        // drops the comment, so the sweep would enqueue it again every five
        // minutes and never deliver it.
        originalMediaId:
          automation.postId && mediaId !== automation.postId
            ? automation.postId
            : undefined,
        source: "POLLING",
      });
      stat.enqueued += 1;
    }
  }

  return stat;
}

/**
 * Ad copies of a post, as seen in webhooks already received.
 *
 * Boosting a post gives it a second media id: comments left on the ad arrive
 * with the ad's `media.id` and the post's id in `original_media_id`. The sweep
 * would otherwise only ever look at the post itself, so a comment Meta fails to
 * deliver on the ad is lost for good — exactly the case this safety net exists
 * for, and the one where volume is highest.
 *
 * The ad ids are recovered from the webhooks themselves rather than from the
 * ads API, which would need ads_management on top of the permissions the app
 * already asks for. The trade-off: an ad becomes visible to the sweep only once
 * a single comment on it has arrived. That is enough for the failure being
 * covered here, where some webhooks arrive and others do not.
 */
export async function adMediaFor(postId: string): Promise<string[]> {
  try {
    const rows = await prisma.$queryRaw<{ mediaId: string | null }[]>`
      SELECT DISTINCT change->'value'->'media'->>'id' AS "mediaId"
      FROM "WebhookEvent" w,
           jsonb_array_elements(w.payload::jsonb->'entry') entry,
           jsonb_array_elements(entry->'changes') change
      WHERE change->>'field' = 'comments'
        AND change->'value'->'media'->>'original_media_id' = ${postId}
        AND w."createdAt" > now() - interval '90 days'
    `;
    return rows
      .map((r) => r.mediaId)
      .filter((id): id is string => Boolean(id) && id !== postId);
  } catch {
    // A failure here must not stop the sweep: the post itself is still checked.
    return [];
  }
}

async function recordSweep(
  workspaceId: string,
  stat: SweepStat
): Promise<void> {
  // Only log when something happened or something went wrong.
  if (stat.enqueued === 0 && stat.errors.length === 0) return;

  await prisma.operationalEvent
    .create({
      data: {
        workspaceId,
        source: "SYSTEM",
        level: stat.errors.length > 0 ? "WARNING" : "INFO",
        message: `Comment sweep "${stat.campaign}" [${stat.keywords}]: ${stat.enqueued} enqueued, ${stat.matched} matched, ${stat.alreadyReplied} already replied`,
        payload: { ...stat },
      },
    })
    .catch(() => {});
}
