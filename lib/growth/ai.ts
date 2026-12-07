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

export async function generate(prompt: string, opts: { temperature?: number; json?: boolean } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("The AI assistant needs a free Gemini key. Create one at aistudio.google.com/apikey and add it in Vercel as GEMINI_API_KEY.");
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: HOUSE_STYLE }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: opts.temperature ?? 0.8, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error?.message ?? `AI request failed (${r.status})`);
  const text: string = d.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  return text.replace(/[–—]/g, ",").trim();
}
