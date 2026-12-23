"use client";

/**
 * Production Suite: hooks and full video scripts built on proof (outlier
 * videos, consistently viral creators, our own frameworks) and checked against
 * the platforms' guidance and research on attention, curiosity and sharing.
 * Drafts only; nothing posts.
 */

import { useState } from "react";
import { api, Box, ClientSelect, Ghost, Msg, Tabs, useClients, useLoad, when, Yellow } from "@/components/growth/ui";

type Principle = { id: string; name: string; rule: string; why: string; source: string; url: string };
type Proof = { id: string; source: string; url: string; creator: string; title: string; hook_text: string; on_screen: string; visual: string; hook_type: string; mechanism: string; metric: string; value: number; baseline: number; multiple: number; analysed: boolean };
type Framework = { id: string; name: string; pattern: string; example: string; source: string };
type Check = { id: string; name: string; pass: boolean; note: string; weight: number };
type Hook = { spoken: string; onScreen: string; visual: string; type: string; modelledOn?: string; framework?: string; why: string };
type ScoredHook = Hook & { score: number; checks: Check[] };
type Beat = { time: string; purpose: string; spoken: string; onScreen: string; visual: string; link: string; technique: string };
type Script = { title: string; lengthSeconds: number; emotion: string; openLoop: { question: string; closedAtBeat: number }; peakBeat: number; beats: Beat[]; ending: string; sendReason: string; caption: string };
type Playbook = { format?: string; repeatable?: string[]; hookPattern?: string; pacing?: string; retention?: string[]; ending?: string; series?: string; whyConsistent?: string; adapt?: string[]; avoid?: string; status?: string; error?: string };
type Creator = { channel_id: string; name: string; handle: string; subscribers: number; median_views: number; hit_rate: number; videos_checked: number; cadence_days: number; playbook: Playbook | null; updated_at: string };
type Trend = { id: string; url: string; title: string; channel: string; views: number; hours: number; perHour: number };
type UseCase = { id: string; name: string; goal: string; structure: string; hooks: string[]; origin: string };
type LibraryEntry = { type: string; name: string; meaning: string; proven: number; niches: string[]; medianMultiple: number; latest: string | null; stillWorking: boolean; trusted: boolean; standard: boolean; templates: { text: string; niches: string[]; multiple: number }[]; examples: { hook: string; creator: string; url: string; multiple: number; published: string | null; source: string; niche: string; watched: boolean }[] };
type Run = { id: string; topic: string; use_case: string; platform: string; hooks: ScoredHook[]; created_at: string };
type Scan = { id: string; terms: string[]; results: Trend[]; created_at: string };
type Results = { posts: number; usual: { reach: number; sendsPer1k: number; watchSeconds: number }; byType: { type: string; name: string; posts: number; reachVsUsual: number; sendsPer1k: number; watchSeconds: number | null; best: { permalink: string; opening: string; reach: number } | null; verdict: string }[]; top: { permalink: string; opening: string; reach: number; shares: number; hookType: string; source: string; multiple: number }[]; updatedAt: string | null };
type Data = { results: Results | null; runs: Run[]; scans: Scan[]; bank: { niches: string[]; stats: { niche: string; proofs: number; watched: number }[] }; useCases: UseCase[]; library: LibraryEntry[]; principles: Principle[]; hookTypes: { id: string; name: string; meaning: string }[]; aiReady: boolean; frameworks: Framework[]; creators: Creator[]; settings: { niche: string; keywords: string[]; region: string } | null; proofs: Proof[]; drafts: { id: string; topic: string; platform: string; hook: Hook; script: Script | null; score: number; created_at: string }[] };

const BLACK = "#0E0E0E";
const YELLOW = "#FFD701";
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)));
const field = "w-full rounded-xl border border-border bg-white px-3 py-2 text-sm outline-none focus:border-[#0E0E0E]";
const TABS = [["write", "Write"], ["results", "Our results"], ["library", "Hook Library"], ["creators", "Viral creators"], ["trends", "Trend radar"], ["proof", "Proof library"], ["frameworks", "Frameworks"], ["science", "The science"]] as const;
type Tab = (typeof TABS)[number][0];

function Score({ value }: { value: number }) {
  const bg = value >= 85 ? "#16A34A" : value >= 65 ? "#CA8A04" : "#DC2626";
  return <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: bg }} aria-label={`Score ${value} out of 100`}>{value}</span>;
}
function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="mt-3 grid gap-1.5 text-[13px]">
      {checks.map((c) => (
        <li key={c.id + c.note} className="flex gap-2">
          <span aria-hidden className="font-bold" style={{ color: c.pass ? "#16A34A" : "#DC2626" }}>{c.pass ? "✓" : "✕"}</span>
          <span><b>{c.name}.</b> {c.note}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ProductionSuite() {
  const clients = useClients();
  const [client, setClient] = useState("");
  const [tab, setTab] = useState<Tab>("write");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [libNiche, setLibNiche] = useState("");
  const [growing, setGrowing] = useState("");
  const { data, error, reload } = useLoad<Data>(`/api/production?client=${client}&niche=${encodeURIComponent(libNiche)}`);

  // Write
  const [topic, setTopic] = useState("");
  const [useCase, setUseCase] = useState("educate");
  const [facts, setFacts] = useState("");
  const [platform, setPlatform] = useState("Instagram Reel");
  const [length, setLength] = useState(30);
  const [hooks, setHooks] = useState<ScoredHook[] | null>(null);
  const [proofsUsed, setProofsUsed] = useState<Proof[]>([]);
  const [chosen, setChosen] = useState<ScoredHook | null>(null);
  const [script, setScript] = useState<{ script: Script; score: number; checks: Check[] } | null>(null);
  // Settings and forms
  const [niche, setNiche] = useState<string | null>(null);
  const [keywords, setKeywords] = useState<string | null>(null);
  const [creatorInput, setCreatorInput] = useState("");
  const [trends, setTrends] = useState<Trend[] | null>(null);
  const [proofForm, setProofForm] = useState({ url: "", creator: "", hookText: "", views: "", typicalViews: "", platform: "tiktok" });
  const [fw, setFw] = useState({ name: "", pattern: "", example: "", source: "Diana's hook research" });

  const nicheValue = niche ?? data?.settings?.niche ?? "";
  const keywordsValue = keywords ?? (data?.settings?.keywords ?? []).join(", ");
  const ready = !!data?.settings?.niche || (data?.settings?.keywords?.length ?? 0) > 0;

  async function act<T>(action: string, body: Record<string, unknown> = {}): Promise<T | null> {
    setBusy(action); setMsg(null); setNote(null);
    try { return await api<T>("/api/production", { client, action, ...body }); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong"); return null; }
    finally { setBusy(""); }
  }

  async function writeHooks() {
    const r = await act<{ hooks: ScoredHook[]; proofsUsed: Proof[] }>("hooks", { topic, facts, platform, lengthSeconds: length, useCase });
    if (r) { setHooks(r.hooks); setProofsUsed(r.proofsUsed); setChosen(null); setScript(null); reload(); }
  }
  async function writeScript(h: ScoredHook) {
    setChosen(h);
    const r = await act<{ script: Script; score: number; checks: Check[] }>("script", { topic, facts, platform, lengthSeconds: length, hook: h, useCase });
    if (r) setScript(r);
  }
  function copyScript() {
    if (!script) return;
    const s = script.script;
    const textOut = [s.title, `${s.lengthSeconds}s, ${platform}, emotion: ${s.emotion}`, "", ...s.beats.map((b) => `[${b.time}] ${b.link ? b.link.toUpperCase() + ": " : ""}${b.spoken}\n  On screen: ${b.onScreen}\n  Visual: ${b.visual}\n  (${b.technique})`), "", `Ending: ${s.ending}`, `Caption: ${s.caption}`].join("\n");
    void navigator.clipboard?.writeText(textOut);
    setNote("Script copied.");
  }
  const proofById = new Map([...(data?.proofs ?? []), ...proofsUsed].map((p) => [p.id, p]));

  return (
    <div className="mx-auto grid max-w-5xl gap-5">
      <header className="rounded-3xl p-6 text-white" style={{ background: BLACK }}>
        <p className="text-xs font-semibold" style={{ color: YELLOW }}>Grow</p>
        <h1 className="mt-1 text-3xl font-bold">Production Suite</h1>
        <p className="mt-2 max-w-2xl text-white/75">Hooks and full video scripts built on proof: videos that beat their creator&apos;s normal by 3 times or more, creators whose typical video gets a million views, and the research on what holds attention. Every draft is scored before anyone films it.</p>
      </header>

      <Box className="grid gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <label className="grid gap-1 text-sm font-semibold">Client<ClientSelect clients={clients} value={client} onChange={(v) => { setClient(v); setHooks(null); setScript(null); setTrends(null); setNiche(null); setKeywords(null); }} all="Choose a client" /></label>
          <Tabs tabs={TABS} value={tab} onChange={setTab} />
        </div>
        {client && (
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
            <label className="grid gap-1 text-sm font-semibold">Niche<input className={field} value={nicheValue} onChange={(e) => setNiche(e.target.value)} placeholder="e.g. logistics in Lagos" /></label>
            <label className="grid gap-1 text-sm font-semibold">Keywords people search (comma separated)<input className={field} value={keywordsValue} onChange={(e) => setKeywords(e.target.value)} placeholder="e.g. delivery business, small business tips" /></label>
            <Ghost disabled={!!busy} onClick={async () => { if (await act("settings", { niche: nicheValue, keywords: keywordsValue.split(",").map((k) => k.trim()).filter(Boolean) })) { setNote("Niche saved."); reload(); } }}>Save niche</Ghost>
          </div>
        )}
      </Box>

      {msg && <Msg error={msg} />}
      {note && <p className="rounded-xl bg-[#F4F2EC] p-3 text-sm">{note}</p>}
      {error && <Msg error={error} />}
      {data && !data.aiReady && <Msg error="Add GEMINI_API_KEY in Vercel to switch on the Production Suite's AI." />}
      {!client && tab !== "science" && tab !== "frameworks" && tab !== "library" && <Msg text="Choose a client to start." />}

      {client && tab === "write" && (
        <>
          <Box className="grid gap-3">
            <fieldset className="grid gap-2">
              <legend className="text-sm font-semibold">What is this video for?</legend>
              <div className="flex flex-wrap gap-1.5">
                {(data?.useCases ?? []).map((u) => (
                  <button key={u.id} type="button" aria-pressed={useCase === u.id} onClick={() => setUseCase(u.id)} className="rounded-full border px-3 py-1.5 text-xs font-semibold" style={useCase === u.id ? { background: BLACK, color: YELLOW, borderColor: BLACK } : { borderColor: "#D9D6CC", background: "#fff" }}>{u.name}</button>
                ))}
              </div>
              {(() => { const u = data?.useCases.find((x) => x.id === useCase); return u ? <p className="text-xs text-muted"><b>{u.goal}.</b> {u.structure} <i>({u.origin})</i></p> : null; })()}
            </fieldset>
            <label className="grid gap-1 text-sm font-semibold">What is the video about?<textarea className={field} rows={2} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. why most small businesses lose deliveries on Fridays" /></label>
            <label className="grid gap-1 text-sm font-semibold">Facts we can use<span className="text-xs font-normal text-muted">Only numbers, prices, results or quotes written here can appear in the script.</span><textarea className={field} rows={2} value={facts} onChange={(e) => setFacts(e.target.value)} placeholder="e.g. same-day delivery across Lagos; 10% off first order this month" /></label>
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-sm font-semibold">Platform<select className={field} value={platform} onChange={(e) => setPlatform(e.target.value)}>{["Instagram Reel", "TikTok", "YouTube Short", "Facebook Reel"].map((p) => <option key={p}>{p}</option>)}</select></label>
              <label className="grid gap-1 text-sm font-semibold">Length (seconds)<input type="number" min={7} max={90} className={field} value={length} onChange={(e) => setLength(Number(e.target.value))} /></label>
              <Yellow disabled={!!busy || !topic.trim()} onClick={() => void writeHooks()}>{busy === "hooks" ? "Writing 5 hooks…" : "Write 5 hooks"}</Yellow>
            </div>
            {!ready && <p className="text-xs text-muted">Tip: save the niche above and fill the Proof library and Viral creators first, so the hooks are modelled on real proof.</p>}
          </Box>

          {hooks && (
            <section className="grid gap-3" aria-label="Hooks">
              {hooks.map((h, i) => {
                const proof = proofById.get((h.modelledOn ?? "").replace(/[[\]]/g, ""));
                return (
                  <Box key={i} className="grid gap-2">
                    <div className="flex items-start gap-3">
                      <Score value={h.score} />
                      <div className="min-w-0 grow">
                        <p className="text-lg font-semibold leading-snug">“{h.spoken}”</p>
                        <p className="mt-1 text-sm"><b>On screen:</b> {h.onScreen}</p>
                        <p className="text-sm"><b>First second:</b> {h.visual}</p>
                        <p className="mt-1 text-xs text-muted">{h.type}{h.framework ? ` · framework: ${h.framework}` : ""} · {h.why}</p>
                        {proof && <p className="mt-1 text-xs">Modelled on <a className="font-semibold underline" href={proof.url} target="_blank" rel="noopener noreferrer">{proof.creator}</a>, {proof.multiple}x their normal {proof.metric}</p>}
                      </div>
                    </div>
                    <Checks checks={h.checks} />
                    <div className="flex flex-wrap gap-2">
                      <Yellow disabled={!!busy} onClick={() => void writeScript(h)}>{busy === "script" && chosen === h ? "Writing the script…" : "Write the full script"}</Yellow>
                      <Ghost onClick={() => { void navigator.clipboard?.writeText(`${h.spoken}\nOn screen: ${h.onScreen}\nVisual: ${h.visual}`); setNote("Hook copied."); }}>Copy</Ghost>
                    </div>
                  </Box>
                );
              })}
            </section>
          )}

          {script && chosen && (
            <Box className="grid gap-3">
              <div className="flex items-start gap-3">
                <Score value={script.score} />
                <div>
                  <h2 className="text-xl font-bold">{script.script.title}</h2>
                  <p className="text-sm text-muted">{script.script.lengthSeconds}s · emotion: {script.script.emotion} · question kept open: “{script.script.openLoop?.question}”</p>
                </div>
              </div>
              <ol className="grid gap-2">
                {script.script.beats.map((b, i) => (
                  <li key={i} className="rounded-xl border border-border p-3" style={i === script.script.peakBeat ? { borderColor: YELLOW, background: "#FFFBE6" } : undefined}>
                    <p className="text-xs font-semibold text-muted">{b.time} · {b.purpose}{i === script.script.peakBeat ? " · PEAK" : ""}{i === script.script.openLoop?.closedAtBeat ? " · PAYOFF" : ""}</p>
                    <p className="mt-1 font-semibold">{b.link ? <span className="mr-1 rounded bg-[#0E0E0E] px-1.5 py-0.5 text-[11px] text-white">{b.link}</span> : null}{b.spoken}</p>
                    <p className="text-sm"><b>On screen:</b> {b.onScreen}</p>
                    <p className="text-sm"><b>Visual:</b> {b.visual}</p>
                    <p className="text-xs text-muted">{b.technique}</p>
                  </li>
                ))}
              </ol>
              <p className="text-sm"><b>Ending:</b> {script.script.ending}</p>
              <p className="text-sm"><b>Who they will send it to:</b> {script.script.sendReason}</p>
              <p className="text-sm"><b>Caption:</b> {script.script.caption}</p>
              <Checks checks={script.checks} />
              <div className="flex flex-wrap gap-2">
                <Yellow onClick={copyScript}>Copy script</Yellow>
                <Ghost disabled={!!busy} onClick={async () => { if (await act("save", { topic, platform, hook: chosen, script: script.script, score: script.score })) { setNote("Saved to this client's drafts."); reload(); } }}>Save draft</Ghost>
                <Ghost disabled={!!busy} onClick={() => void writeScript(chosen)}>Rewrite</Ghost>
              </div>
            </Box>
          )}

          {!!data?.runs?.length && (
            <Box>
              <h2 className="font-semibold">Earlier hooks for this client</h2>
              <div className="mt-2 grid gap-2">
                {data.runs.map((r) => (
                  <details key={r.id} className="rounded-xl border border-border p-3">
                    <summary className="cursor-pointer text-sm"><b>{r.topic}</b> <span className="text-muted">· {r.platform} · {when(r.created_at)}</span></summary>
                    <ul className="mt-2 grid gap-2">
                      {r.hooks.map((h, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Score value={h.score} />
                          <span className="grow text-sm">“{h.spoken}”<br /><span className="text-xs text-muted">{h.onScreen} · {h.type}</span></span>
                          <Ghost onClick={() => { setTopic(r.topic); void writeScript(h); }}>Script</Ghost>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            </Box>
          )}

          {!!data?.drafts?.length && (
            <Box>
              <h2 className="font-semibold">Saved drafts</h2>
              <ul className="mt-2 grid gap-2 text-sm">
                {data.drafts.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-2 border-t border-border pt-2"><Score value={d.score} /><span className="grow"><b>{d.script?.title ?? d.topic}</b><br /><span className="text-muted">“{d.hook.spoken}” · {d.platform} · {when(d.created_at)}</span></span><a className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold" href={`/schedule?client=${client}&draft=${d.id}`}>Use in Schedule</a></li>)}
              </ul>
            </Box>
          )}
        </>
      )}

      {client && tab === "results" && (
        <>
          <Box className="grid gap-3">
            <p className="text-sm">This client&apos;s real posts from the last 60 days, measured every day. Each post is tagged with its hook type (from the Production Suite draft when the caption matches, otherwise from the caption&apos;s first line), so we can see which hooks actually win <b>for this client</b>. The writer uses these results, and posts that reach 2 times the usual join this client&apos;s proof.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Yellow disabled={!!busy} onClick={async () => { const r = await act<{ measured: number; classified: number }>("results"); if (r) { setNote(`Measured ${r.measured} posts; read the hook type of ${r.classified}.`); reload(); } }}>{busy === "results" ? "Measuring posts…" : "Measure now"}</Yellow>
              {data?.results?.updatedAt && <span className="text-xs text-muted">Last measured {when(data.results.updatedAt)}</span>}
            </div>
          </Box>
          {data?.results && data.results.posts > 0 ? (
            <>
              <Box className="grid gap-1 text-sm">
                <p><b>{data.results.posts}</b> posts measured. Usual reach <b>{fmt(data.results.usual.reach)}</b> · usual sends <b>{data.results.usual.sendsPer1k}</b> per 1,000 reached{data.results.usual.watchSeconds ? <> · usual Reel watch time <b>{data.results.usual.watchSeconds}s</b></> : null}</p>
              </Box>
              <Box className="grid gap-2">
                <h2 className="font-semibold">Which hooks win for this client</h2>
                {data.results.byType.map((t) => (
                  <div key={t.type} className="flex flex-wrap items-center gap-3 border-t border-border pt-2">
                    <span className="w-40 font-semibold">{t.name}</span>
                    <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={t.verdict === "winning" ? { background: "#DFF3DF", color: "#1E6B1E" } : t.verdict === "weak" ? { background: "#FDE2E2", color: "#8A1C1C" } : { background: "#F4F2EC" }}>{t.verdict}</span>
                    <span className="text-sm">{t.posts} posts · reach <b>{t.reachVsUsual}x</b> usual · {t.sendsPer1k} sends per 1,000{t.watchSeconds ? ` · ${t.watchSeconds}s watched` : ""}</span>
                    {t.best && <a className="text-xs underline" href={t.best.permalink} target="_blank" rel="noopener noreferrer">best: “{t.best.opening.slice(0, 60)}”</a>}
                  </div>
                ))}
              </Box>
              <Box className="grid gap-2">
                <h2 className="font-semibold">Top posts</h2>
                {data.results.top.map((p) => (
                  <div key={p.permalink} className="flex flex-wrap items-center gap-3 border-t border-border pt-2 text-sm">
                    <span className="rounded-full px-2.5 py-0.5 text-sm font-bold" style={{ background: YELLOW }}>{p.multiple}x</span>
                    <a className="grow font-semibold underline" href={p.permalink} target="_blank" rel="noopener noreferrer">“{p.opening || "No caption"}”</a>
                    <span className="text-muted">{fmt(p.reach)} reached · {p.shares} sends · {p.hookType || "untagged"}{p.source === "draft" ? " (from our draft)" : ""}</span>
                  </div>
                ))}
              </Box>
            </>
          ) : <Msg text="No results yet. Press Measure now (the worker also measures every client daily)." />}
        </>
      )}

      {tab === "library" && (
        <>
          <Box className="grid gap-3">
            <p className="text-sm">The Hook Bank: openings that did at least 3 times their creator&apos;s normal, collected across {data?.bank.niches.length ?? 24} niches and our clients&apos; own. <b>Standard rule</b>: proven by 3 or more creators, in 3 or more different niches, and still working in the last 60 days. <b>Trusted</b>: proven and still working. <b>Emerging</b>: recent but not yet proven enough.</p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-sm font-semibold">Niche<select className={field} value={libNiche} onChange={(e) => setLibNiche(e.target.value)}><option value="">All niches</option>{[...new Set([...(data?.bank.stats ?? []).map((x) => x.niche)])].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <Yellow disabled={!!growing} onClick={async () => {
                const ids = data?.bank.niches ?? [];
                for (let i = 0; i < ids.length; i += 3) {
                  setGrowing(`Collecting ${ids.slice(i, i + 3).join(", ")} (${Math.min(i + 3, ids.length)} of ${ids.length})…`);
                  await api("/api/production", { action: "bank", niches: ids.slice(i, i + 3) }).catch(() => null);
                }
                setGrowing(""); reload();
              }}>Grow the bank (all niches)</Yellow>
              <Ghost disabled={!!busy || !!growing} onClick={async () => { setBusy("tpl"); await api("/api/production", { action: "templatizeBank" }).catch(() => null); setBusy(""); reload(); }}>{busy === "tpl" ? "Working…" : "Turn new proof into templates"}</Ghost>
            </div>
            {growing && <p className="text-sm text-muted">{growing}</p>}
            {!!data?.bank.stats.length && <p className="text-xs text-muted">{data.bank.stats.reduce((t, x) => t + x.proofs, 0)} proven videos across {data.bank.stats.length} niches · {data.bank.stats.reduce((t, x) => t + x.watched, 0)} openings watched so far (more every day).</p>}
          </Box>
          {(data?.library ?? []).filter((e) => e.proven > 0).map((e) => (
            <Box key={e.type} className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold">{e.name}</h3>
                <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={e.standard ? { background: YELLOW, color: BLACK } : e.trusted ? { background: BLACK, color: YELLOW } : { background: "#F4F2EC" }}>{e.standard ? "Standard rule" : e.trusted ? "Trusted" : e.stillWorking ? "Emerging" : "Not recent"}</span>
                <span className="text-sm text-muted">{e.proven} proven · {e.niches.length} niches · median {e.medianMultiple}x normal{e.latest ? ` · latest ${new Date(e.latest).toLocaleDateString("en-GB")}` : ""}</span>
              </div>
              <p className="text-sm text-muted">{e.meaning}</p>
              {!!e.templates.length && (
                <details open={e.standard}>
                  <summary className="cursor-pointer text-sm font-semibold">{e.templates.length} proven templates</summary>
                  <div className="mt-2 grid gap-1">{e.templates.map((t) => (
                    <button key={t.text} type="button" onClick={() => { void navigator.clipboard?.writeText(t.text); setNote("Template copied."); }} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-[#FFFBE6] px-3 py-2 text-left text-sm">
                      <span className="font-semibold">{t.text}</span><span className="text-xs text-muted">{t.multiple}x{t.niches.length ? ` · ${t.niches.join(", ")}` : ""}</span>
                    </button>
                  ))}</div>
                </details>
              )}
              <details>
                <summary className="cursor-pointer text-sm font-semibold">The proof ({e.examples.length} strongest)</summary>
                <ul className="mt-2 grid gap-1 text-sm">{e.examples.map((x) => <li key={x.url}>“{x.hook}” · <a className="underline" href={x.url} target="_blank" rel="noopener noreferrer">{x.creator}</a> · {x.multiple}x · {x.niche || x.source}{x.watched ? " · opening watched" : " · from title"}</li>)}</ul>
              </details>
            </Box>
          ))}
          {data && !data.library.some((e) => e.proven > 0) && <Msg text="The bank is empty. Press Grow the bank, then Turn new proof into templates." />}
        </>
      )}

      {client && tab === "creators" && (
        <>
          <Box className="grid gap-3">
            <p className="text-sm">Only creators whose <b>typical</b> video is big are kept: the median of their last 20 uploads, so one lucky hit does not count. Each one is then studied across their biggest and most typical videos, and only what repeats is written into their playbook.</p>
            <div className="flex flex-wrap gap-2">
              <Yellow disabled={!!busy || !ready} onClick={async () => { const r = await act<{ checked: number; kept: number }>("discover"); if (r) { setNote(`Checked ${r.checked} channels in this niche; ${r.kept} are consistently viral. Their playbooks are being studied, one every minute or so.`); reload(); } }}>{busy === "discover" ? "Measuring channels…" : "Find consistently viral creators in this niche"}</Yellow>
            </div>
            <div className="flex flex-wrap gap-2">
              <input className={`${field} max-w-md`} value={creatorInput} onChange={(e) => setCreatorInput(e.target.value)} placeholder="Add a creator: YouTube link or @handle" />
              <Ghost disabled={!!busy || !creatorInput.trim()} onClick={async () => { const r = await act<{ name: string }>("creator", { input: creatorInput }); if (r) { setNote(`${r.name} added and queued for study.`); setCreatorInput(""); reload(); } }}>Measure and add</Ghost>
            </div>
          </Box>
          {(data?.creators ?? []).map((c) => (
            <Box key={c.channel_id} className="grid gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="text-lg font-bold">{c.name}</h3>
                {c.median_views >= 1e6 && <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: YELLOW }}>Million-view typical</span>}
                <a className="text-sm underline" href={`https://www.youtube.com/channel/${c.channel_id}`} target="_blank" rel="noopener noreferrer">Channel</a>
              </div>
              <p className="text-sm">Typical video <b>{fmt(c.median_views)}</b> views · {c.hit_rate}% of their last {c.videos_checked} passed 1M · posts every {c.cadence_days} days · {fmt(c.subscribers)} subscribers</p>
              {c.playbook && !c.playbook.status && (
                <div className="grid gap-1 rounded-xl bg-[#F4F2EC] p-3 text-sm">
                  <p><b>Format:</b> {c.playbook.format}</p>
                  <p><b>Hook pattern:</b> {c.playbook.hookPattern}</p>
                  <p><b>Pacing:</b> {c.playbook.pacing}</p>
                  <p><b>What repeats:</b> {(c.playbook.repeatable ?? []).join("; ")}</p>
                  <p><b>Keeps people watching:</b> {(c.playbook.retention ?? []).join("; ")}</p>
                  <p><b>Ending:</b> {c.playbook.ending}</p>
                  <p><b>Series:</b> {c.playbook.series}</p>
                  <p><b>Why it keeps working:</b> {c.playbook.whyConsistent}</p>
                  <p><b>How our client can use it:</b> {(c.playbook.adapt ?? []).join("; ")}</p>
                  <p><b>Would be copying:</b> {c.playbook.avoid}</p>
                </div>
              )}
              {c.playbook?.status === "queued" && <p className="text-sm text-muted">Waiting to be studied.</p>}
              {c.playbook?.status === "studying" && <p className="text-sm text-muted">Watching their videos now…</p>}
              {(c.playbook?.status === "failed" || !c.playbook) && (
                <div className="flex items-center gap-2 text-sm">{c.playbook?.error && <span className="text-red-700">{c.playbook.error}</span>}<Ghost disabled={!!busy} onClick={async () => { if (await act("study", { channel: c.channel_id })) reload(); }}>Study this creator</Ghost></div>
              )}
            </Box>
          ))}
          {data && !data.creators.length && <Msg text="No creators yet. Find them in this niche or add one you admire." />}
        </>
      )}

      {client && tab === "trends" && (
        <>
          <Box className="flex flex-wrap items-center gap-3">
            <p className="grow text-sm">Shorts from the past 7 days in this niche, ranked by views per hour, so you catch a topic while it is still climbing.</p>
            <Yellow disabled={!!busy || !ready} onClick={async () => { const r = await act<{ trends: Trend[] }>("trends"); if (r) { setTrends(r.trends); reload(); } }}>{busy === "trends" ? "Scanning…" : "Scan the niche now"}</Yellow>
          </Box>
          {trends && !trends.length && <Msg text="Nothing new in this niche this week. Try broader keywords." />}
          {trends?.map((t, i) => (
            <Box key={t.id} className="flex flex-wrap items-center gap-3">
              <span className="text-2xl font-bold" style={{ width: 36 }}>{i + 1}</span>
              <div className="min-w-0 grow"><a className="font-semibold underline" href={t.url} target="_blank" rel="noopener noreferrer">{t.title}</a><p className="text-sm text-muted">{t.channel} · {fmt(t.views)} views in {t.hours} hours</p></div>
              <span className="rounded-full px-3 py-1 text-sm font-bold" style={{ background: BLACK, color: YELLOW }}>{fmt(t.perHour)}/hour</span>
              <Ghost onClick={() => { setTopic(`Our take on: ${t.title}`); setTab("write"); }}>Make our version</Ghost>
            </Box>
          ))}
          {!!data?.scans?.length && (
            <Box>
              <h2 className="font-semibold">Earlier scans</h2>
              <div className="mt-2 grid gap-2">
                {data.scans.map((sc) => (
                  <details key={sc.id} className="rounded-xl border border-border p-3">
                    <summary className="cursor-pointer text-sm"><b>{when(sc.created_at)}</b> <span className="text-muted">· {sc.terms.join(", ")} · {sc.results.length} videos</span></summary>
                    <ol className="mt-2 grid gap-1 text-sm">
                      {sc.results.map((t) => <li key={t.id}><a className="underline" href={t.url} target="_blank" rel="noopener noreferrer">{t.title}</a> · {t.channel} · {fmt(t.perHour)}/hour <button type="button" className="ml-1 text-xs font-semibold underline" onClick={() => { setTopic(`Our take on: ${t.title}`); setTab("write"); }}>Make our version</button></li>)}
                    </ol>
                  </details>
                ))}
              </div>
            </Box>
          )}
        </>
      )}

      {client && tab === "proof" && (
        <>
          <Box className="grid gap-3">
            <p className="text-sm">The library keeps only outliers: videos and posts that did at least 3 times their creator&apos;s normal. Every hook the writer makes points back to one of these.</p>
            <div className="flex flex-wrap gap-2">
              <Yellow disabled={!!busy || !ready} onClick={async () => { const r = await act<{ youtube: { added: number; note?: string }; instagram: { added: number } }>("collect"); if (r) { setNote(`Added ${r.youtube.added} from YouTube and ${r.instagram.added} from Competitor watch.${r.youtube.note ? " " + r.youtube.note : ""}`); reload(); } }}>{busy === "collect" ? "Searching…" : "Find new proof now"}</Yellow>
            </div>
            <details className="rounded-xl border border-border p-3">
              <summary className="cursor-pointer text-sm font-semibold">Add a TikTok or Reel you found</summary>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input className={field} placeholder="Link to the video" value={proofForm.url} onChange={(e) => setProofForm({ ...proofForm, url: e.target.value })} />
                <input className={field} placeholder="Creator" value={proofForm.creator} onChange={(e) => setProofForm({ ...proofForm, creator: e.target.value })} />
                <textarea className={`${field} sm:col-span-2`} rows={2} placeholder="What is said or shown in the first 3 seconds" value={proofForm.hookText} onChange={(e) => setProofForm({ ...proofForm, hookText: e.target.value })} />
                <input className={field} inputMode="numeric" placeholder="This video's views" value={proofForm.views} onChange={(e) => setProofForm({ ...proofForm, views: e.target.value })} />
                <input className={field} inputMode="numeric" placeholder="Their usual views per video" value={proofForm.typicalViews} onChange={(e) => setProofForm({ ...proofForm, typicalViews: e.target.value })} />
                <select className={field} value={proofForm.platform} onChange={(e) => setProofForm({ ...proofForm, platform: e.target.value })}><option value="tiktok">TikTok</option><option value="instagram">Instagram</option><option value="youtube">YouTube</option></select>
                <Ghost disabled={!!busy} onClick={async () => { if (await act("proof", { ...proofForm, views: Number(proofForm.views.replace(/\D/g, "")), typicalViews: Number(proofForm.typicalViews.replace(/\D/g, "")) })) { setProofForm({ url: "", creator: "", hookText: "", views: "", typicalViews: "", platform: "tiktok" }); setNote("Added to the library."); reload(); } }}>Add to library</Ghost>
              </div>
            </details>
          </Box>
          {(data?.proofs ?? []).map((p) => (
            <Box key={p.id} className="grid gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full px-2.5 py-0.5 text-sm font-bold" style={{ background: YELLOW }}>{p.multiple}x</span>
                <a className="font-semibold underline" href={p.url} target="_blank" rel="noopener noreferrer">{p.creator || p.source}</a>
                <span className="text-xs text-muted">{fmt(p.value)} {p.metric} vs usual {fmt(p.baseline)} · {p.source}{p.hook_type ? ` · ${p.hook_type}` : ""}</span>
              </div>
              <p className="text-sm">“{p.hook_text || p.title}”</p>
              {p.mechanism && <p className="text-xs text-muted">{p.mechanism}</p>}
              {p.source === "youtube" && !p.analysed && <div><Ghost disabled={!!busy} onClick={async () => { if (await act("analyse", { id: p.id })) reload(); }}>{busy === "analyse" ? "Watching…" : "Watch the opening"}</Ghost></div>}
            </Box>
          ))}
          {data && !data.proofs.length && <Msg text="No proof yet. Save the niche, then press Find new proof now." />}
        </>
      )}

      {tab === "frameworks" && (
        <>
          <Box className="grid gap-2">
            <p className="text-sm">Our own hook and script frameworks. The writer uses them alongside the proof, and every draft says which one it used, so over time the results show which frameworks win.</p>
            <input className={field} placeholder="Name, e.g. Triple hook" value={fw.name} onChange={(e) => setFw({ ...fw, name: e.target.value })} />
            <textarea className={field} rows={3} placeholder="The pattern, step by step" value={fw.pattern} onChange={(e) => setFw({ ...fw, pattern: e.target.value })} />
            <textarea className={field} rows={2} placeholder="An example (optional)" value={fw.example} onChange={(e) => setFw({ ...fw, example: e.target.value })} />
            <input className={field} placeholder="Where it comes from" value={fw.source} onChange={(e) => setFw({ ...fw, source: e.target.value })} />
            <div><Yellow disabled={!!busy || !fw.name || !fw.pattern} onClick={async () => { if (await api("/api/production", { action: "framework", ...fw }).then(() => true).catch((e) => { setMsg(e.message); return false; })) { setFw({ name: "", pattern: "", example: "", source: "Diana's hook research" }); reload(); } }}>Save framework</Yellow></div>
          </Box>
          {(data?.frameworks ?? []).map((f) => <Box key={f.id}><h3 className="font-semibold">{f.name}</h3><p className="whitespace-pre-line text-sm">{f.pattern}</p>{f.example && <p className="mt-1 text-sm text-muted">Example: {f.example}</p>}<p className="mt-1 text-xs text-muted">{f.source}</p></Box>)}
        </>
      )}

      {tab === "science" && (
        <section className="grid gap-3" aria-label="The science">
          <Box><p className="text-sm">Every draft is scored against these rules. Each comes from the platforms themselves or from published research, never from opinion.</p></Box>
          {(data?.principles ?? []).map((p) => (
            <Box key={p.id}>
              <h3 className="font-semibold">{p.name}</h3>
              <p className="text-sm">{p.rule}</p>
              <p className="mt-1 text-sm text-muted">{p.why}</p>
              {p.url ? <a className="mt-1 inline-block text-xs underline" href={p.url} target="_blank" rel="noopener noreferrer">{p.source}</a> : <p className="mt-1 text-xs">{p.source}</p>}
            </Box>
          ))}
        </section>
      )}
    </div>
  );
}
