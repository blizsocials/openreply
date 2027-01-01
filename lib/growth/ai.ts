/**
 * Blizsocials AI assistant on Google's free Gemini tier. Set GEMINI_API_KEY
 * (free from aistudio.google.com) in Vercel; GEMINI_MODEL picks the model.
 * Free-tier prompts may be used by Google to improve its products, so we
 * never send passwords, payment details or private customer data.
 */

const MODEL = () => process.env.GEMINI_MODEL || "gemini-flash-latest";

export const aiReady = () => !!process.env.GEMINI_API_KEY;

const HOUSE_STYLE = `You write for Blizsocials, a social media agency in Lagos, Nigeria, run by its Creative Director, Diana.
Rules: warm, human, never corporate or robotic. No em dashes or en dashes. Nigerian English is fine where natural. Never invent facts, prices, quotes or results. Keep it concise.`;

export async function generate(prompt: string, opts: { temperature?: number; json?: boolean; fast?: boolean; bulk?: boolean; web?: boolean; timeoutMs?: number; deadlineMs?: number } = {}) {
  // deadlineMs caps all attempts together, so a request never outlives the server limit.
  // web lets Gemini look things up on Google. It cannot be combined with JSON mode, so the caller reads the JSON out of the text.
  const started = Date.now();
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("The AI assistant needs a free Gemini key. Create one at aistudio.google.com/apikey and add it in Vercel as GEMINI_API_KEY.");
  // Busy or rate-limited: try again, then fall back to the lighter free model.
  // Overloaded ("high demand") answers are common on the free tier: wait a little longer between tries.
  // The free tier gives the main model very few requests a day (20 in Dec 2026);
  // bulk jobs (scoring, templating, analysis) use only the lighter model so the
  // main model stays available for the writing people actually see.
  const LITE = "gemini-flash-lite-latest";
  const models = opts.bulk ? [LITE, LITE, LITE] : opts.fast ? [LITE, LITE, MODEL()] : [MODEL(), LITE, MODEL(), LITE];
  let r: Response | null = null;
  for (const [i, m] of models.entries()) {
    if (i) await new Promise((res) => setTimeout(res, 1500 * i));
    if (opts.deadlineMs && Date.now() - started > opts.deadlineMs - 5000) break;
    try { r = await call(m); } catch (e) { if (i === models.length - 1) throw new Error("The AI took too long to answer. Try again."); continue; }
    if (![429, 500, 502, 503, 504].includes(r.status)) break;
  }
  if (!r) throw new Error("The AI is busy right now. Try again in a minute.");
  const d = await r!.json().catch(() => ({}));
  if (!r!.ok) throw new Error(d.error?.message ?? `AI request failed (${r!.status})`);
  const text: string = d.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  // Ranges read as "2 to 3"; any other long dash becomes a comma that sits where a comma should.
  return text.replace(/(\d)\s*[\u2013\u2014]\s*(?=\d)/g, "$1 to ").replace(/\s*[\u2013\u2014]\s*/g, ", ").trim();

  function call(model: string) {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key as string },
    ...(opts.timeoutMs || opts.deadlineMs ? { signal: AbortSignal.timeout(Math.max(3000, Math.min(opts.timeoutMs ?? 1e9, opts.deadlineMs ? opts.deadlineMs - (Date.now() - started) : 1e9))) } : {}),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: HOUSE_STYLE }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      ...(opts.web ? { tools: [{ google_search: {} }] } : {}),
      generationConfig: { temperature: opts.temperature ?? 0.8, ...(opts.json && !opts.web ? { responseMimeType: "application/json" } : {}) },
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
  if (!key) throw new Error("Hook Lab needs the free Gemini key (GEMINI_API_KEY in Vercel).");
  let last = "";
  // Reading a video's opening is bulk work: the lighter model first.
  for (const model of ["gemini-flash-lite-latest", "gemini-flash-lite-latest", MODEL()]) {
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
    if (![429, 500, 502, 503, 504].includes(r.status)) break;
  }
  throw new Error(last);
}
