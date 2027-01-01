import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { aiReady } from "@/lib/growth/ai";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import {
  HOOK_TYPES, PRINCIPLES, USE_CASES, BANK_NICHES, analyseBatch, bankStats, collectBank, hookLibrary, listRuns, listScans, saveRun, saveScan, templatize, addFramework, addManualProof, analyseProof, collectInstagram, collectYoutube,
  getSettings, listDrafts, getDraft, listFrameworks, listProofs, saveDraft, saveSettings, writeHooks, writeScript,
  type Hook, type Script,
} from "@/lib/growth/production";
import { addCreator, discoverCreators, listCreators, queueStudy, trendRadar } from "@/lib/growth/virality";
import { ownWinnersText, pullResults, resultsSummary } from "@/lib/growth/results";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Production Suite: evidence-based hooks and full video scripts. Drafts only; nothing posts. */

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function account(ws: string, id: string) {
  if (!id) return null;
  return prisma.instagramAccount.findFirst({ where: { id, workspaceId: ws }, select: { id: true, username: true } });
}
async function voiceOf(ws: string, id: string) {
  const [row] = await prisma.$queryRaw<{ profile: Record<string, unknown> }[]>`SELECT profile FROM growth.voices WHERE workspace_id=${ws} AND instagram_account_id=${id}`;
  return row?.profile ?? null;
}

export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    if (req.nextUrl.searchParams.get("lists")) return ok({ useCases: USE_CASES, principles: PRINCIPLES, frameworks: await listFrameworks(ws) });
    const acc = await account(ws, req.nextUrl.searchParams.get("client") ?? "");
    const draftId = req.nextUrl.searchParams.get("draft") ?? "";
    if (acc && draftId) return ok({ draft: await getDraft(ws, acc.id, draftId) });
    const niche = req.nextUrl.searchParams.get("niche") ?? "";
    const base = { principles: PRINCIPLES, hookTypes: HOOK_TYPES, useCases: USE_CASES, library: await hookLibrary(ws, niche), bank: { niches: BANK_NICHES.map((n) => n.id), stats: await bankStats(ws) }, aiReady: aiReady(), frameworks: await listFrameworks(ws), creators: await listCreators(ws) };
    if (!acc) return ok({ ...base, settings: null, proofs: [], drafts: [], runs: [], scans: [], results: null });
    const [settings, proofs, drafts, runs, scans, results] = await Promise.all([getSettings(ws, acc.id), listProofs(ws, acc.id), listDrafts(ws, acc.id), listRuns(ws, acc.id), listScans(ws, acc.id), resultsSummary(ws, acc.id).catch(() => null)]);
    return ok({ ...base, settings, proofs, drafts, runs, scans, results });
  });
}

export async function POST(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = text(b.action, 40);
    if (action === "bank") {
      const ids = (Array.isArray(b.niches) ? b.niches : []).map((x) => text(x, 40)).filter((x) => BANK_NICHES.some((n) => n.id === x)).slice(0, 3);
      if (!ids.length) return bad("Choose niches to collect.");
      const added = await collectBank(ws, ids);
      return ok({ added, templated: await templatize(ws).catch(() => 0) });
    }
    if (action === "templatizeBank") return ok({ templated: await templatize(ws) });
    if (action === "framework") {
      const name = text(b.name, 120), pattern = text(b.pattern, 1500);
      if (!name || !pattern) return bad("Give the framework a name and describe its pattern.");
      await addFramework(ws, { name, pattern, example: text(b.example, 1000), source: text(b.source, 300) || "Blizsocials research" });
      return ok({ saved: true });
    }
    const acc = await account(ws, text(b.client, 60));
    if (!acc) return bad("Choose a client first.");
    switch (action) {
      case "settings": {
        const keywords = (Array.isArray(b.keywords) ? b.keywords : []).map((k) => text(k, 60)).filter(Boolean).slice(0, 8);
        await saveSettings(ws, acc.id, text(b.niche, 200), keywords, text(b.region, 2).toUpperCase() || "NG");
        return ok({ saved: true });
      }
      case "collect": {
        const [yt, ig] = await Promise.all([collectYoutube(ws, acc.id).catch((e) => ({ added: 0, note: e instanceof Error ? e.message : "YouTube search failed" })), collectInstagram(ws, acc.id).catch(() => ({ added: 0 }))]);
        const templated = await templatize(ws).catch(() => 0);
        return ok({ youtube: yt, instagram: ig, templated });
      }
      case "discover": {
        const st = await getSettings(ws, acc.id);
        const terms = [st.niche, ...st.keywords].filter(Boolean);
        if (!terms.length) return bad("Add the client's niche and keywords first.");
        return ok(await discoverCreators(ws, terms, st.niche, st.region));
      }
      case "creator": {
        const st = await getSettings(ws, acc.id);
        return ok({ name: await addCreator(ws, text(b.input, 300), st.niche) });
      }
      case "study":
        await queueStudy(ws, text(b.channel, 100));
        return ok({ queued: true });
      case "trends": {
        const st = await getSettings(ws, acc.id);
        const terms = [st.niche, ...st.keywords].filter(Boolean);
        if (!terms.length) return bad("Add the client's niche and keywords first.");
        const trends = await trendRadar(ws, terms, st.region);
        await saveScan(ws, acc.id, terms, trends).catch(() => null);
        return ok({ trends });
      }
      case "results":
        return ok(await pullResults(ws, acc.id));
      case "analyseBatch":
        return ok(await analyseBatch(ws, acc.id));
      case "templatize":
        return ok({ templated: await templatize(ws) });
      case "analyse":
        await analyseProof(ws, text(b.id, 60));
        return ok({ done: true });
      case "proof":
        await addManualProof(ws, acc.id, { url: text(b.url, 600), creator: text(b.creator, 200), hookText: text(b.hookText, 600), views: Number(b.views) || 0, typicalViews: Number(b.typicalViews) || 0, platform: text(b.platform, 20) });
        return ok({ saved: true });
      case "hooks":
      case "script": {
        const topic = text(b.topic, 600);
        if (!topic) return bad("Say what the video is about.");
        const input = { ws, account: acc.id, username: acc.username, useCase: text(b.useCase, 40), ownWinners: await ownWinnersText(ws, acc.id).catch(() => ""), topic, platform: text(b.platform, 30) || "Instagram Reel", lengthSeconds: Math.min(90, Math.max(7, Number(b.lengthSeconds) || 30)), facts: text(b.facts, 2000), voice: await voiceOf(ws, acc.id) };
        if (action === "hooks") {
          const r = await writeHooks(input);
          await saveRun(ws, acc.id, topic, input.useCase, input.platform, r.hooks).catch(() => null);
          return ok(r);
        }
        const hook = b.hook as Hook | undefined;
        if (!hook?.spoken) return bad("Pick a hook first.");
        return ok(await writeScript({ ...input, hook }));
      }
      case "save": {
        const hook = b.hook as Hook | undefined;
        if (!hook?.spoken) return bad("Nothing to save.");
        const id = await saveDraft(ws, acc.id, text(b.topic, 600), text(b.platform, 30), hook, (b.script as Script | null) ?? null, Number(b.score) || 0);
        return ok({ id });
      }
      default:
        return bad("Unknown action");
    }
  });
}
