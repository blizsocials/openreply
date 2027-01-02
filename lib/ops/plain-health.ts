/** Turns what the machines report into what a person needs to know, and the one thing to do about it. Pure, so it can be tested. */

export type Check = { id: string; good: boolean; title: string; tell: string; go?: { href: string; label: string } };
export type Trouble = { key: string; text: string; times: number; at: string; kind: "ads" | "message" | "sign-in" | "system"; go?: { href: string; label: string } };
type Health = { checks?: { database?: { status: string; connections?: { used: number; max: number; reserved: number } }; redis?: { status: string }; queue?: { status: string; counts?: { waiting?: number } }; worker?: { healthy?: boolean }; schedule?: { status: string; overdue?: number }; data?: { dailyReachHours?: number | null; postResultsHours?: number | null } } };
type Pulse = { brain?: { ok: boolean } | null; at?: string; errors?: string[] } | null;
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-NG")} ${n === 1 ? one : more}`;
const names = (l: string[]) => (l.length < 2 ? l[0] ?? "" : l.length === 2 ? l.join(" and ") : `${l.slice(0, 2).join(", ")} and ${many(l.length - 2, "other")}`);

export function checksFrom(h: Health, pulse: Pulse, signedOut: string[], mercyOn: boolean, now = Date.now()): Check[] {
  const c = h.checks ?? {}, late = c.schedule?.overdue ?? 0, waiting = c.queue?.counts?.waiting ?? 0, db = c.database?.connections, room = db ? db.max - db.reserved : 0, old = Math.max(c.data?.postResultsHours ?? 0, (c.data?.dailyReachHours ?? 0) - 48);
  const robot = c.worker?.healthy !== false && c.queue?.status !== "error" && c.redis?.status !== "error", awake = !!pulse?.brain?.ok && !!pulse.at && now - Date.parse(pulse.at) < 10 * 60_000;
  const out: Check[] = [
    { id: "posts", good: c.schedule?.status === "ok", title: "Posts go out on time", tell: c.schedule?.status === "ok" ? "Nothing is late." : late ? `${many(late, "post")} should have gone out already.` : "We could not check Schedule.", ...(c.schedule?.status === "ok" ? {} : { go: { href: "/schedule", label: "Open Schedule" } }) },
    { id: "replies", good: robot, title: "Comments and messages are answered", tell: robot ? (waiting ? `${many(waiting, "reply", "replies")} in line now.` : "Nobody is waiting in line.") : "The machine that replies has stopped. Tell Diana now.", },
    { id: "clients", good: !signedOut.length, title: "Every client is signed in", tell: signedOut.length ? `${names(signedOut)} ${signedOut.length === 1 ? "needs" : "need"} to sign in again. Nothing goes out for them until then.` : "All connections answer.", ...(signedOut.length ? { go: { href: "/clients", label: "Sign in again" } } : {}) },
  ];
  if (mercyOn) out.splice(2, 0, { id: "mercy", good: awake, title: "Mercy is awake", tell: awake ? "She looks at the chats every 30 seconds." : pulse?.brain && !pulse.brain.ok ? "She cannot think of answers right now. Reply to the DMs yourself." : "She has not looked at the chats for a while. Reply to the DMs yourself.", ...(awake ? {} : { go: { href: "/inbox", label: "Open Inbox" } }) });
  out.push({ id: "numbers", good: old < 36, title: "Results are fresh", tell: old < 36 ? "Measured in the last day." : `The last numbers are ${many(Math.round(old / 24), "day")} old.` });
  out.push({ id: "room", good: c.database?.status === "ok" && (!db || db.used < room * 0.85), title: "The app has room to work", tell: c.database?.status !== "ok" ? "The database is not answering. Wait two minutes and check again." : db ? `${db.used} of ${room} places in use.` : "All fine.", });
  return out;
}

type Raw = { dmFailures?: { id: string; status: string; errorMessage: string | null; updatedAt: string; automation: { name: string } }[]; webhookFailures?: { errorMessage: string | null; createdAt: string }[]; tokenRefreshFailures?: { message: string; createdAt: string }[]; workerAlerts?: { message: string; createdAt: string }[]; operationalEvents?: { source: string; level: string; message: string; createdAt: string; payload?: unknown }[] };
/** The same trouble is said once, with how many times it happened. */
export function troublesFrom(d: Raw): Trouble[] {
  const all: Omit<Trouble, "times">[] = [
    ...(d.dmFailures ?? []).filter((x) => x.status !== "SKIPPED_NO_MATCH").map((x) => ({ key: `dm:${x.automation.name}:${x.status}`, text: x.status === "FAILED" ? `"${x.automation.name}" could not send a message. ${plainError(x.errorMessage)}` : `"${x.automation.name}" held a message back because Instagram's hourly limit was reached.`, at: x.updatedAt, kind: "message" as const, go: { href: "/logs", label: "See messages" } })),
    ...(d.webhookFailures ?? []).map((x) => ({ key: "hook", text: "Something Instagram or Facebook told us could not be read.", at: x.createdAt, kind: "system" as const })),
    ...(d.tokenRefreshFailures ?? []).map((x) => ({ key: `token:${x.message}`, text: "A client's sign-in could not be renewed.", at: x.createdAt, kind: "sign-in" as const, go: { href: "/clients", label: "Open Clients" } })),
    ...(d.workerAlerts ?? []).map((x) => ({ key: `w:${gist(x.message)}`, text: plainError(x.message), at: x.createdAt, kind: "system" as const })),
    ...(d.operationalEvents ?? []).filter((x) => x.level !== "INFO" && x.source !== "TOKEN_REFRESH").map((x) => { const ads = (x.payload as { kind?: string } | null)?.kind === "ads_alert"; return { key: `o:${gist(x.message)}`, text: x.message.replace(/\.?\s*$/, "."), at: x.createdAt, kind: ads ? ("ads" as const) : ("system" as const), ...(ads ? { go: { href: "/ads", label: "Open Ads" } } : {}) }; }),
  ];
  const by = new Map<string, Trouble>();
  for (const t of all.sort((a, b) => b.at.localeCompare(a.at))) { const had = by.get(t.key); if (had) had.times++; else by.set(t.key, { ...t, times: 1 }); }
  return [...by.values()];
}
const gist = (s: string) => s.toLowerCase().replace(/[₦$£]?[\d.,]+%?/g, "#").slice(0, 120);
export function plainError(m: string | null | undefined): string {
  if (!m) return "Instagram did not say why.";
  if (/token|session|password|log ?in|oauth|expired/i.test(m)) return "The client has to sign in again.";
  if (/rate|limit|too many|slow/i.test(m)) return "Instagram asked us to slow down. It is tried again by itself.";
  if (/window|24.?h|outside/i.test(m)) return "More than 24 hours had passed since they wrote.";
  if (/not found|does not exist|deleted|cannot be found/i.test(m)) return "The comment or post was deleted.";
  if (/block|privacy|cannot (be )?message|permission/i.test(m)) return "This person does not accept messages from the page.";
  return m.length > 140 ? `${m.slice(0, 137)}...` : m;
}
