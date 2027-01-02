/**
 * Blizsocials AI assistant on Google's free Gemini tier. Set GEMINI_API_KEY
 * (free from aistudio.google.com) in Vercel; GEMINI_MODEL picks the model.
 * Free-tier prompts may be used by Google to improve its products, so we
 * never send passwords, payment details or private customer data.
 */

import { askWeb, canAskWeb } from "@/lib/ops/ask-web";

const MODEL = () => process.env.GEMINI_MODEL || "gemini-flash-latest";

export const aiReady = () => !!process.env.GEMINI_API_KEY || canAskWeb();

const HOUSE_STYLE = `You write for Blizsocials, a social media agency in Lagos, Nigeria, run by its Creative Director, Diana.
Rules: warm, human, never corporate or robotic. No em dashes or en dashes. Nigerian English is fine where natural. Never invent facts, prices, quotes or results. Keep it concise.`;

/**
 * Every free model has its own small allowance for the day, so when one is
 * used up the next one answers. The first of each list is what we prefer:
 * the better writers for work people read, the lighter ones for everything else.
 */
const LITE = "gemini-flash-lite-latest";
const LIGHT = [LITE, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const STRONG = () => [...new Set([MODEL(), "gemini-3.8-flash", "gemini-3.6-flash"])];
export function modelsFor(o: { fast?: boolean; bulk?: boolean }): string[] {
  const [a, b, c] = LIGHT, s = STRONG();
  // Background work never touches the last one, so Mercy always has something left to answer a customer with.
  return o.bulk ? [a, b] : o.fast ? [a, b, c, ...s] : [s[0], s[1], a, ...s.slice(2), b, c];
}
/** Models that said no, and until when there is no point asking again. */
const resting = new Map<string, number>();
/** Google starts a new day at midnight in California. */
export function nextAllowance(now = new Date()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return now.getTime() + 86_400_000 - (((p.hour % 24) * 60 + p.minute) * 60 + p.second) * 1000;
}
let lastTrail: string[] = [];
/** What every model said the last time none of them answered, for the team. */
export const aiTrail = () => lastTrail;
const at = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "numeric", hour12: true, timeZone: "Africa/Lagos" });

export async function generate(prompt: string, opts: { temperature?: number; json?: boolean; fast?: boolean; bulk?: boolean; timeoutMs?: number; deadlineMs?: number } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key && canAskWeb()) return askWeb<string>("ai", { prompt, opts });
  if (!key) throw new Error("The AI assistant needs a free Gemini key. Create one at aistudio.google.com/apikey and add it in Vercel as GEMINI_API_KEY.");
  // deadlineMs caps all attempts together, so a request never outlives the server limit.
  const started = Date.now(), deadline = opts.deadlineMs ?? 52_000, left = () => deadline - (Date.now() - started);
  const quick = deadline <= 30_000; // a customer is waiting: every model gets a turn before the time is up
  const all = modelsFor(opts), awake = all.filter((m) => (resting.get(m) ?? 0) < Date.now());
  let slow = false, spent = 0, refused = "";
  const trail: string[] = [], note = (m: string, what: string) => void trail.push(`${m}: ${what} at ${Math.round((Date.now() - started) / 1000)}s`);
  // Twice round: what was busy a moment ago often answers the second time.
  for (const [i, model] of [...(awake.length ? awake : all), ...awake].entries()) {
    if (left() < 4000) break;
    if ((resting.get(model) ?? 0) > Date.now() && awake.length) continue;
    if (i && i >= awake.length) await new Promise((r) => setTimeout(r, Math.min(2500, Math.max(0, left() - 4000))));
    let r: Response;
    try { r = await call(model); } catch (e) {
      const why = e as Error & { cause?: { code?: string; message?: string } };
      note(model, `no answer (${[why.name, why.message, why.cause?.code, why.cause?.message].filter(Boolean).join(", ").slice(0, 160)})`); slow = true;
      // Somebody is waiting for this one, so for the next minute a slow model is not asked first again.
      if (quick && awake.length > 1) resting.set(model, Date.now() + 60_000);
      continue;
    }
    const d = (await r.json().catch(() => ({}))) as { error?: { message?: string; details?: unknown }; candidates?: { content?: { parts?: { text?: string }[] } }[] };
    if (r.ok) {
      const text = d.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (!text.trim()) continue;
      // Ranges read as "2 to 3"; any other long dash becomes a comma that sits where a comma should.
      return text.replace(/(\d)\s*[\u2013\u2014]\s*(?=\d)/g, "$1 to ").replace(/\s*[\u2013\u2014]\s*/g, ", ").trim();
    }
    note(model, `${r.status} ${(d.error?.message ?? "").replace(/\s+/g, " ").slice(0, 140)}`);
    if (r.status === 429) { const day = /per ?day/i.test(JSON.stringify(d.error ?? {})); if (day) spent++; resting.set(model, day ? nextAllowance() : Date.now() + 20_000); continue; }
    // A model that is retired or not open to us is skipped for the day.
    if (r.status === 404 || r.status === 403) { resting.set(model, nextAllowance()); refused = d.error?.message ?? ""; continue; }
    if (r.status >= 500) continue;
    throw new Error(d.error?.message ?? `AI request failed (${r.status})`);
  }
  for (const m of all) { const t = resting.get(m) ?? 0; if (t > Date.now() && !trail.some((x) => x.startsWith(`${m}:`))) trail.push(`${m}: resting until ${new Date(t).toISOString().slice(11, 19)}`); }
  lastTrail = trail; console.warn("AI gave no answer", trail.join(" | "));
  if (spent && all.every((m) => (resting.get(m) ?? 0) > Date.now() + 60_000)) throw new Error(`Today's free AI allowance is used up. It starts again at ${at(nextAllowance())}.`);
  if (refused && !slow && !spent) throw new Error(refused);
  throw new Error(slow ? "The AI took too long to answer. Try again." : "The AI is busy right now. Try again in a minute.");

  function call(model: string) {
    // No single model may use up the time the others need.
    const wait = Math.round(Math.max(3000, Math.min(opts.timeoutMs ?? 30_000, left(), quick ? Math.max(5000, left() * 0.36) : Math.max(12_000, left() * 0.6)))); // whole milliseconds only: a fraction is refused, and the model is never asked
    return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key as string },
      signal: AbortSignal.timeout(wait),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: HOUSE_STYLE }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: opts.temperature ?? 0.8, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
      }),
    });
  }
}

/**
 * Asks Gemini about a public YouTube video (Gemini watches it directly; free
 * tier allowed). Used by Hook Lab to read what happens in a video's opening.
 */
export async function generateFromYoutube(videoUrl: string, prompt: string, opts: { timeoutMs?: number } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key && canAskWeb()) return askWeb<string>("watch", { url: videoUrl, prompt, opts });
  if (!key) throw new Error("Hook Lab needs the free Gemini key (GEMINI_API_KEY in Vercel).");
  let last = "";
  // Reading a video's opening is bulk work: the lighter model first.
  for (const model of [...LIGHT.slice(0, 2), MODEL()]) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 50000),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ fileData: { fileUri: videoUrl } }, { text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      }),
    }).catch(() => null);
    if (!r) { last = "The video check took too long."; continue; }
    const d = await r.json().catch(() => ({}));
    if (r.ok) return (d.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "").trim();
    last = d.error?.message ?? `Video check failed (${r.status})`;
    if (![403, 404, 429, 500, 502, 503, 504].includes(r.status)) break;
  }
  throw new Error(last);
}
