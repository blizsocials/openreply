/**
 * Email safety for campaign sending. Protects the sending domain's reputation
 * (and with it, the staff mailboxes on the same organisation) by:
 *  - checking every address before it is sent to (format, throwaway and role
 *    addresses, and whether its domain can receive mail at all);
 *  - remembering hard bounces so nobody is emailed twice at a dead address;
 *  - warming each from-address up gradually instead of a sudden spike;
 *  - pausing a campaign by itself when too many emails are refused.
 */
import { resolveMx, resolve4, resolve6 } from "node:dns/promises";

/** Daily ceiling for a from-address by day of warm-up (day 0 = first day). */
const WARMUP = [50, 100, 150, 250, 400, 600, 900, 1300, 1800, 2500, 3500, 5000];

export function warmupCap(startedAt: Date | null, now = new Date()): number {
  if (!startedAt) return WARMUP[0];
  const day = Math.floor((now.getTime() - startedAt.getTime()) / 86_400_000);
  return day < WARMUP.length ? WARMUP[Math.max(0, day)] : Number.POSITIVE_INFINITY;
}

/** Throwaway inbox providers; sending to them only harms reputation. */
const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com",
  "trashmail.com", "getnada.com", "dispostable.com", "sharklasers.com", "maildrop.cc", "throwawaymail.com",
  "fakeinbox.com", "mintemail.com", "mohmal.com", "emailondeck.com", "burnermail.io", "tempmailo.com",
]);
/** Addresses that are never a person who signed up. */
const ROLE = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|abuse|bounce[s]?|nobody)@/i;
const SYNTAX = /^[^\s@"<>(),;:]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

const domainCache = new Map<string, { ok: boolean; at: number }>();

async function domainReceives(domain: string): Promise<boolean> {
  const hit = domainCache.get(domain);
  if (hit && Date.now() - hit.at < 6 * 3_600_000) return hit.ok;
  let ok: boolean;
  try {
    ok = (await resolveMx(domain)).some((m) => m.exchange && m.exchange !== ".");
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "ENOTFOUND" || code === "ENODATA") {
      // No MX: mail may still be accepted at the domain's own address.
      ok = await resolve4(domain).then((a) => a.length > 0).catch(() => resolve6(domain).then((a) => a.length > 0).catch(() => false));
    } else {
      ok = true; // DNS trouble on our side is not the recipient's fault; try anyway.
    }
  }
  domainCache.set(domain, { ok, at: Date.now() });
  return ok;
}

/** Why this address should not be emailed, or null when it looks deliverable. */
export async function addressProblem(email: string): Promise<string | null> {
  const e = email.trim().toLowerCase();
  if (!SYNTAX.test(e)) return "Not a valid email address";
  const domain = e.split("@")[1];
  if (DISPOSABLE.has(domain)) return "Throwaway inbox";
  if (ROLE.test(e)) return "System address, not a person";
  if (!(await domainReceives(domain))) return "This email's domain cannot receive mail";
  return null;
}

/** Provider replies meaning the address itself is dead (never retry it). */
export const HARD_BOUNCE = /\b5\.1\.[0-9]\b|user unknown|unknown user|no such user|does not exist|doesn'?t exist|mailbox unavailable|mailbox not found|recipient (address )?rejected|invalid recipient|address rejected|undeliverable/i;

/** Pause a campaign when more than this share of attempts are refused... */
export const BRAKE_RATE = 0.05;
/** ...once at least this many have been attempted. */
export const BRAKE_MIN = 40;
