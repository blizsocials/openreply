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

export async function generate(prompt: string, opts: { temperature?: number; json?: boolean; fast?: boolean; timeoutMs?: number } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("The AI assistant needs a free Gemini key. Create one at aistudio.google.com/apikey and add it in Vercel as GEMINI_API_KEY.");
  // Busy or rate-limited: try again, then fall back to the lighter free model.
  const models = opts.fast ? ["gemini-flash-lite-latest", "gemini-flash-lite-latest", MODEL()] : [MODEL(), MODEL(), "gemini-flash-lite-latest"];
  let r: Response | null = null;
  for (const [i, m] of models.entries()) {
    if (i) await new Promise((res) => setTimeout(res, 1500));
    try { r = await call(m); } catch (e) { if (i === models.length - 1) throw new Error("The AI took too long to answer. Try again."); continue; }
    if (![429, 500, 502, 503, 504].includes(r.status)) break;
  }
  const d = await r!.json().catch(() => ({}));
  if (!r!.ok) throw new Error(d.error?.message ?? `AI request failed (${r!.status})`);
  const text: string = d.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  return text.replace(/[\u2013\u2014]/g, ",").trim();

  function call(model: string) {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key as string },
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: HOUSE_STYLE }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: opts.temperature ?? 0.8, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
    }),
  });
  }
}
