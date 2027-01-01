import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { aiReady, generate } from "@/lib/growth/ai";
import { askAssistant } from "@/lib/growth/ask";
import { bad, ok, withWorkspace } from "@/lib/growth/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  return withWorkspace(async () => ok({ ready: aiReady() }));
}

// POST { tool: caption | rewrite | reply | summary | ideas, ... }
export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = await req.json();
    if (b.tool === "ask") {
      const question = String(b.question ?? "").trim().slice(0, 1500);
      if (!question) return bad("Ask something first.");
      return ok(await askAssistant(ws, question, (Array.isArray(b.history) ? (b.history as { me?: boolean; text?: string }[]) : []).map((h) => ({ me: !!h.me, text: String(h.text ?? "") }))));
    }
    const acct = b.instagramAccountId ? await prisma.instagramAccount.findFirst({ where: { id: b.instagramAccountId, workspaceId: ws }, select: { id: true, username: true, name: true } }) : null;

    if (b.tool === "caption") {
      const past = acct ? await prisma.scheduledPost.findMany({ where: { instagramAccountId: acct.id, caption: { not: "" } }, orderBy: { createdAt: "desc" }, take: 8, select: { caption: true } }) : [];
      const prompt = `Write 3 different Instagram captions for ${acct ? `@${acct.username} (${acct.name ?? ""})` : "a client"}.
Brief: ${String(b.brief ?? "").slice(0, 1500)}
Goal: ${b.goal || "engagement"}. Tone: ${b.tone || "match the brand's past captions"}.${b.keyword ? `\nEnd with a call to action asking people to comment "${b.keyword}" to get the link in their DMs.` : ""}
${past.length ? `Match the voice of these past captions:\n${past.map((p, i) => `${i + 1}. ${p.caption.slice(0, 500)}`).join("\n")}` : ""}
Each caption: a strong first line hook, short paragraphs, 3 to 8 relevant hashtags at the end. Return JSON: {"captions": ["...", "...", "..."]}`;
      const out = await generate(prompt, { json: true });
      try { return ok(JSON.parse(out)); } catch { return ok({ captions: [out] }); }
    }

    if (b.tool === "rewrite") {
      const draft = String(b.caption ?? "").slice(0, 2500);
      if (!draft.trim()) return bad("Write a caption first, then ask for a rewrite.");
      const past = acct ? await prisma.scheduledPost.findMany({ where: { instagramAccountId: acct.id, caption: { not: "" }, status: { in: ["PUBLISHED", "SCHEDULED"] } }, orderBy: { createdAt: "desc" }, take: 8, select: { caption: true } }) : [];
      const prompt = `Rewrite this social media caption for ${acct ? `@${acct.username} (${acct.name ?? ""})` : "our client"} in three different ways, keeping every fact, name, price, date and link exactly as given. Never add facts.
Caption: ${draft}
${past.length ? `Match the voice of these past captions:\n${past.map((p, i) => `${i + 1}. ${p.caption.slice(0, 400)}`).join("\n")}` : "Voice: warm, human and plain, never corporate."}
Rules: a strong first line, short connected sentences, no em dashes or en dashes, keep any hashtags at the end. Option 1 stays close to the original, option 2 is shorter and punchier, option 3 is warmer and more personal. Return JSON: {"captions": ["...", "...", "..."]}`;
      const out = await generate(prompt, { json: true, temperature: 0.7 });
      try { return ok(JSON.parse(out)); } catch { return ok({ captions: [out] }); }
    }

    if (b.tool === "reply") {
      // The conversation so far and the client's brand voice (Growth Studio), when there is one.
      const history = Array.isArray(b.history) ? (b.history as Array<{ fromMe?: boolean; text?: string }>).slice(-10).map((m) => `${m.fromMe ? "Us" : "Them"}: ${String(m.text ?? "").slice(0, 400)}`).join("\n") : "";
      const [voice] = acct ? await prisma.$queryRaw<{ profile: unknown }[]>`SELECT profile FROM growth.voices WHERE workspace_id=${ws} AND instagram_account_id=${acct.id}`.catch(() => []) : [];
      const prompt = `A customer wrote to ${acct ? `@${acct.username}` : "our client"} on ${b.channel || "Instagram"}${b.kind === "comment" ? " as a public comment, so the reply is public too" : ""}:
"${String(b.message ?? "").slice(0, 1500)}"
${history ? `The conversation so far, oldest first:\n${history}` : ""}
${voice ? `The brand's voice: ${JSON.stringify(voice.profile).slice(0, 2500)}` : ""}
${b.context ? `What the business wants you to know: ${String(b.context).slice(0, 1500)}` : ""}
Suggest 3 short replies the team could send, in the brand's voice: one friendly, one that moves toward a sale or booking, one that asks a helpful question. Answer what they actually asked. Do not promise prices or facts that were not given. Return JSON: {"replies": ["...", "...", "..."]}`;
      const out = await generate(prompt, { json: true, temperature: 0.7 });
      try { return ok(JSON.parse(out)); } catch { return ok({ replies: [out] }); }
    }

    if (b.tool === "polish") {
      const draft = String(b.text ?? "").slice(0, 1500);
      if (!draft.trim()) return bad("Type your reply first");
      const out = await generate(`Tidy this reply before it goes to a customer. Fix spelling and grammar, keep it short, warm and human, and keep the same language (if it is Pidgin or Yoruba, stay in it). Keep every fact, price, name, number and link exactly as written and add nothing new. No em dashes or en dashes.
Reply: ${draft}
Return JSON: {"text": "..."}`, { json: true, temperature: 0.3 });
      try { return ok(JSON.parse(out)); } catch { return bad("That did not work. Try again in a minute."); }
    }

    if (b.tool === "summary") {
      const prompt = `Write a monthly results summary for a client report, in first person as Diana, Creative Director of Blizsocials.
Go straight to the numbers, no storytelling. Never blend paid and organic numbers. If a number is missing, say it is not available rather than guessing. 4 to 6 short sentences, then 3 bullet points: what worked, what we will change, what we need from the client.
Numbers (JSON): ${JSON.stringify(b.numbers ?? {}).slice(0, 6000)}`;
      return ok({ text: await generate(prompt, { temperature: 0.4 }) });
    }

    if (b.tool === "ideas") {
      const comps = await prisma.competitor.findMany({ where: { workspaceId: ws, ...(acct ? { instagramAccountId: acct.id } : {}) }, take: 8 });
      const snaps = await Promise.all(comps.map((c) => prisma.competitorSnapshot.findFirst({ where: { competitorId: c.id }, orderBy: { date: "desc" } })));
      const tops = comps.flatMap((c, i) => (((snaps[i]?.topPosts as { top?: { caption?: string; like_count?: number; comments_count?: number; media_type?: string }[] } | null)?.top ?? []).slice(0, 4).map((p) => `@${c.username} (${p.media_type}, ${p.like_count ?? 0} likes, ${p.comments_count ?? 0} comments): ${(p.caption ?? "").slice(0, 300)}`)));
      if (!tops.length) return bad("Add competitors in Competitor watch first, so the ideas come from what is working in this niche.");
      const prompt = `These are the best-performing recent posts from competitors of ${acct ? `@${acct.username}` : "our client"}:
${tops.join("\n")}
${b.brief ? `About our client: ${String(b.brief).slice(0, 800)}` : ""}
Give 7 original content ideas for our client inspired by what is working (never copy). For each: a title, the format (Reel, carousel, image, story), the hook for the first line or first 3 seconds, and why it should work. Return JSON: {"ideas": [{"title": "", "format": "", "hook": "", "why": ""}]}`;
      const out = await generate(prompt, { json: true });
      try { return ok(JSON.parse(out)); } catch { return ok({ ideas: [{ title: out, format: "", hook: "", why: "" }] }); }
    }
    return bad("Unknown tool");
  });
}
