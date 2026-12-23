/**
 * Blizsocials uptime watch, run by the always-on worker every 5 minutes.
 *
 * The GitHub Actions alarm runs irregularly (GitHub delays scheduled jobs), so
 * the worker checks the public systems itself and rings the same free ntfy
 * topic. A system must fail twice in a row (about 10 minutes) before anyone is
 * woken, and a second message says when it is back.
 */

const NTFY_TOPIC = process.env.NTFY_TOPIC ?? "bliz-alerts-e3da9ac37f";

type Check = {
  name: string;
  url: string;
  /** Status codes that mean "working". */
  ok: (status: number) => boolean;
  /** Optional extra look at the body (for the health page's own verdict). */
  body?: (text: string) => string | null;
  headers?: Record<string, string>;
};

const CHECKS: Check[] = [
  {
    name: "Automations",
    url: "https://automations.blizsocials.com/api/health",
    // Judged by what the health page says, whatever its status code.
    ok: () => true,
    // The health page answers 200 but says "degraded" when posts are overdue
    // or the database is struggling; report what it says.
    body: (text) => {
      try {
        const h = JSON.parse(text) as { status?: string; checks?: Record<string, unknown> };
        if (h.status === "ok") return null;
        const bad = Object.entries(h.checks ?? {})
          .filter(([, v]) => (typeof v === "string" ? v !== "ok" : (v as { healthy?: boolean; status?: string })?.healthy === false || ((v as { status?: string })?.status ?? "ok") !== "ok"))
          .map(([k]) => k);
        return `health says ${h.status ?? "unknown"}${bad.length ? ` (${bad.join(", ")})` : ""}`;
      } catch {
        return "health page did not answer properly";
      }
    },
  },
  { name: "Website", url: "https://blizsocials.com/", ok: (s) => s >= 200 && s < 400 },
  { name: "Academy", url: "https://blizsocials.com/creatoracademy/", ok: (s) => s >= 200 && s < 400 },
  { name: "Enquiry form", url: "https://blizsocials.com/discover", ok: (s) => s >= 200 && s < 400 },
  // Without a sign-in the Academy's server routes must refuse politely (401).
  // A 5xx means the Cloudflare worker behind them is broken.
  { name: "Academy server", url: "https://blizsocials.com/api/academy/meetings/", ok: (s) => s === 401 },
];

const failures = new Map<string, number>();
const alerted = new Set<string>();

async function probe(check: Check): Promise<string | null> {
  try {
    const res = await fetch(check.url, {
      redirect: "follow",
      cache: "no-store",
      headers: { "User-Agent": "Blizsocials-uptime/1.0", ...(check.headers ?? {}) },
      signal: AbortSignal.timeout(25_000),
    });
    const text = check.body ? await res.text() : "";
    if (!check.ok(res.status)) return `answered ${res.status}`;
    return check.body ? check.body(text) : null;
  } catch (error) {
    return error instanceof Error && error.name === "TimeoutError" ? "no answer in 25 seconds" : "could not be reached";
  }
}

async function ring(title: string, body: string, priority: string, tags: string) {
  await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, {
    method: "POST",
    headers: { Title: title, Priority: priority, Tags: tags },
    body,
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});
}

export async function runUptimeWatch(): Promise<{ down: string[] }> {
  const results = await Promise.all(CHECKS.map(async (c) => [c, await probe(c)] as const));
  const newlyDown: string[] = [];
  const recovered: string[] = [];
  const down: string[] = [];
  for (const [check, problem] of results) {
    if (problem) {
      const n = (failures.get(check.name) ?? 0) + 1;
      failures.set(check.name, n);
      down.push(`${check.name}: ${problem}`);
      if (n >= 2 && !alerted.has(check.name)) {
        alerted.add(check.name);
        newlyDown.push(`${check.name}: ${problem}\n${check.url}`);
      }
    } else {
      failures.delete(check.name);
      if (alerted.delete(check.name)) recovered.push(check.name);
    }
  }
  if (newlyDown.length) {
    await ring("Blizsocials system down", `Down for about 10 minutes:\n\n${newlyDown.join("\n\n")}`, "5", "rotating_light");
  }
  if (recovered.length) {
    await ring("Blizsocials back up", `Working again: ${recovered.join(", ")}`, "3", "white_check_mark");
  }
  return { down };
}
