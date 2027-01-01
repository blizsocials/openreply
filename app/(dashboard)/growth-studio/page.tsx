"use client";

/**
 * Growth Studio: each client's brand voice, a week of content written in it,
 * and a digest of what their audience is saying. Drafts only; nothing posts.
 */

import { useState } from "react";
import { api, Box, ClientSelect, Msg, useClients, useLoad, when, Yellow, Ghost } from "@/components/growth/ui";

type Profile = { summary?: string; audience?: string; offers?: string[]; pillars?: string[]; tone?: string[]; dos?: string[]; donts?: string[]; phrases?: string[]; sampleCaption?: string };
type Post = { day: string; date: string; time: string; pillar: string; format: string; hook: string; caption: string; visual: string; hashtags: string[]; cta: string; goal: string };
type Plan = { id: string; week_of: string; brief: string; posts: Post[]; created_at: string; period?: "week" | "month"; client_status?: "approved" | "changes" | null; client_note?: string | null; drafted_at?: string | null; post_feedback?: Record<string, { reaction: "like" | "change"; note?: string }> | null };
type Digest = { mood: string; themes: { theme: string; count: number }[]; questions: string[]; complaints: string[]; buyingSignals: string[]; contentIdeas: string[] };
const list = (v?: string[]) => (v ?? []).join("\n");
const lines = (v: string) => v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

export default function GrowthStudio() {
  const clients = useClients();
  const [client, setClient] = useState("");
  const [tab, setTab] = useState<"voice" | "plan" | "listen">("plan");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [brief, setBrief] = useState("");
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [perWeek, setPerWeek] = useState(4);
  const [digest, setDigest] = useState<{ digest: Digest | null; count: number } | null>(null);
  const [copied, setCopied] = useState("");
  const { data, error, reload } = useLoad<{ voice: { profile: Profile; updated_at: string } | null; plans: Plan[]; aiReady: boolean }>(client ? `/api/growth-studio?client=${client}` : null);
  const me = clients.find((c) => c.id === client);
  const voice = data?.voice?.profile;
  const plan = data?.plans?.[0];

  async function act(action: string, body: Record<string, unknown> = {}) {
    setBusy(action); setMsg(null); setDone(null);
    try {
      const r = await api<Record<string, unknown>>("/api/growth-studio", { client, action, ...body });
      if (action === "listen") setDigest(r as { digest: Digest | null; count: number });
      if (action === "toSchedule") { const t = r as { created: number; skipped: number }; setDone(`Added ${t.created} post${t.created === 1 ? "" : "s"} to Schedule as drafts.${t.skipped ? ` ${t.skipped} skipped because their time has already passed.` : ""}`); }
      reload();
    }
    catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(""); }
  }
  function copy(id: string, value: string) { void navigator.clipboard?.writeText(value); setCopied(id); setTimeout(() => setCopied(""), 1500); }

  return (
    <div className="mx-auto grid max-w-5xl gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0"><h1 className="text-[22px] font-semibold leading-tight tracking-tight">Content plans</h1><p className="mt-0.5 text-[13.5px] text-muted">Written the way each client sounds. Nothing is posted from here.</p></div>
        <div className="w-full sm:w-56"><ClientSelect clients={clients} value={client} onChange={(v) => { setClient(v); setDigest(null); }} all="Choose a client" /></div>
        <nav className="flex w-full rounded-xl bg-[#EBEBEB] p-[3px] sm:w-auto" aria-label="Content plans">
          {([["plan", "Plan"], ["voice", "Brand voice"], ["listen", "Listening"]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`h-10 flex-1 whitespace-nowrap rounded-[9px] px-3.5 text-[13.5px] font-medium sm:flex-none ${tab === k ? "bg-white shadow-[0_1px_3px_#0002]" : "text-muted hover:text-foreground"}`}>{l}</button>
          ))}
        </nav>
      </div>
      {msg && <Msg error={msg} />}
      {done && <p className="rounded-xl bg-[#E7F5EA] p-4 text-sm font-semibold text-[#1F5A2E]" role="status">{done} <a href="/schedule" className="underline">Open Schedule</a></p>}
      {!client && <div className="panel grid justify-items-center gap-1 px-6 py-14 text-center"><b className="text-[15px] font-semibold">Who are we planning for?</b><p className="text-sm text-muted">Choose a client above to see their plan, voice and what people are asking.</p></div>}
      {client && error && <Msg error={error} />}
      {client && data && !data.aiReady && <Msg error="The AI is not switched on here yet. Tell Diana." />}

      {client && data && tab === "voice" && (
        <Box className="grid gap-4">
          <div><h2 className="text-xl font-bold">How @{me?.username} sounds</h2><p className="text-sm text-muted">Built from their recent captions and your notes. Every plan and caption uses this. Edit anything that is not quite right.{data.voice ? ` Updated ${when(data.voice.updated_at)}.` : ""}</p></div>
          <label className="text-sm font-semibold">Notes about the business (what they sell, prices, who they serve, anything the captions miss)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1500} className="mt-1 w-full rounded-xl border border-border p-3 font-normal" rows={3} /></label>
          <div><Yellow disabled={!!busy} onClick={() => void act("learn", { notes })}>{busy === "learn" ? "Learning…" : voice ? "Relearn from captions" : "Learn their voice"}</Yellow></div>
          {voice && <form className="grid gap-3" onSubmit={(e) => {
            e.preventDefault(); const f = new FormData(e.currentTarget);
            void act("saveVoice", { profile: { summary: f.get("summary"), audience: f.get("audience"), offers: lines(String(f.get("offers"))), pillars: lines(String(f.get("pillars"))), tone: lines(String(f.get("tone"))), dos: lines(String(f.get("dos"))), donts: lines(String(f.get("donts"))), phrases: lines(String(f.get("phrases"))), sampleCaption: f.get("sampleCaption") } });
          }} key={data.voice?.updated_at}>
            {([["summary", "Who they are", voice.summary], ["audience", "Who they talk to", voice.audience]] as const).map(([n, l, v]) => <label key={n} className="text-sm font-semibold">{l}<textarea name={n} defaultValue={v} rows={2} className="mt-1 w-full rounded-xl border border-border p-3 font-normal" /></label>)}
            <div className="grid gap-3 sm:grid-cols-2">
              {([["pillars", "Content pillars", voice.pillars], ["offers", "What they sell", voice.offers], ["tone", "Tone", voice.tone], ["phrases", "Words they use", voice.phrases], ["dos", "Always", voice.dos], ["donts", "Never", voice.donts]] as const).map(([n, l, v]) => <label key={n} className="text-sm font-semibold">{l} <span className="font-normal text-muted">(one per line)</span><textarea name={n} defaultValue={list(v as string[])} rows={4} className="mt-1 w-full rounded-xl border border-border p-3 font-normal" /></label>)}
            </div>
            <label className="text-sm font-semibold">A caption in their voice<textarea name="sampleCaption" defaultValue={voice.sampleCaption} rows={3} className="mt-1 w-full rounded-xl border border-border p-3 font-normal" /></label>
            <div><Ghost disabled={!!busy}>Save changes</Ghost></div>
          </form>}
        </Box>
      )}

      {client && data && tab === "plan" && (
        <div className="grid gap-4">
          <Box className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">{period === "month" ? "Next month" : "Next week"} for @{me?.username}</h2>
              <div className="flex rounded-xl bg-[#f1efe8] p-1 text-sm font-semibold" role="group" aria-label="Plan length">
                {(["week", "month"] as const).map((p) => (
                  <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={`h-9 rounded-lg px-4 ${period === p ? "bg-white shadow-sm" : "text-muted"}`}>{p === "week" ? "A week" : "A month"}</button>
                ))}
              </div>
            </div>
            {period === "month" && (
              <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">Posts a week
                <select value={perWeek} onChange={(e) => setPerWeek(Number(e.target.value))} className="h-10 rounded-xl border border-border bg-white px-3 font-semibold">
                  {[2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <span className="font-normal text-muted">For clients who approve once a month. About {Math.round((perWeek * 30) / 7)} posts.</span>
              </label>
            )}
            {!voice && <p className="rounded-xl bg-amber-50 p-3 text-sm">Set up the brand voice first (Brand voice tab), so the plan sounds like this client and not like a robot.</p>}
            <label className="text-sm font-semibold">What is happening this {period}? <span className="font-normal text-muted">A launch, an offer, an event, good news, a customer who said something nice</span>
              <textarea value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-xl border border-border p-3 font-normal" placeholder="New jollof combo launches Friday at N4,500. Running a spin-the-wheel reward this weekend." /></label>
            <div><Yellow disabled={!!busy || !voice} onClick={() => void act("plan", { brief, period, perWeek })}>{busy === "plan" ? (period === "month" ? "Planning the month, about a minute…" : "Planning the week…") : period === "month" ? "Plan the month" : "Plan my week"}</Yellow></div>
          </Box>
          {plan && <>
            <Box className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{plan.period === "month" ? new Date(plan.week_of).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : `Week of ${new Date(plan.week_of).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}`} · {plan.posts.length} posts · planned {when(plan.created_at)}</p>
                <p className="text-sm text-muted">
                  {plan.drafted_at ? "These posts are in Schedule as drafts at their planned times. Add the media there and schedule them."
                    : plan.client_status === "approved" ? "The client approved this plan."
                    : plan.client_status === "changes" ? `The client asked for changes${plan.client_note ? `: “${plan.client_note}”` : "."} Plan again with their note in the brief.`
                    : "Waiting for the client in their portal. When they approve, the posts go into Schedule as drafts by themselves. If they approved on WhatsApp or a call, add them yourself."}
                </p>
              </div>
              {plan.drafted_at ? <a href="/schedule" className="rounded-xl bg-[#111] px-4 py-2.5 text-sm font-bold text-white">Open Schedule</a>
                : plan.client_status !== "changes" && (
                  <div className="flex flex-wrap gap-2">
                    {!plan.client_status && <Ghost onClick={() => void act("toSchedule", { planId: plan.id, approved: true })}>Client approved elsewhere</Ghost>}
                    <Yellow disabled={!!busy} onClick={() => void act("toSchedule", { planId: plan.id, approved: plan.client_status === "approved" })}>{busy === "toSchedule" ? "Adding…" : "Add to Schedule as drafts"}</Yellow>
                  </div>
                )}
            </Box>
            {plan.posts.map((p, i) => (
              <Box key={i} className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2 text-sm"><b>{p.day}</b><span className="text-muted">{p.date ? new Date(`${p.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : ""} · {p.time}</span><span className="rounded-full bg-[#111] px-3 py-1 text-xs text-white">{p.format}</span><span className="rounded-full border border-border px-3 py-1 text-xs">{p.pillar}</span></div>
                {plan.post_feedback?.[String(i)]?.reaction === "like" && <p className="w-fit rounded-full bg-[#FDE7EF] px-3 py-1 text-xs font-bold text-[#B0124E]">♥ The client liked this one</p>}
                {plan.post_feedback?.[String(i)]?.reaction === "change" && <p className="rounded-xl bg-[#FFF6E0] p-3 text-sm"><b>The client asked:</b> {plan.post_feedback[String(i)].note}</p>}
                <p className="text-lg font-semibold">{p.hook}</p>
                <p className="whitespace-pre-wrap text-sm leading-6">{p.caption}</p>
                <p className="text-sm text-muted">{p.hashtags?.map((h) => (h.startsWith("#") ? h : "#" + h)).join(" ")}</p>
                <div className="rounded-xl bg-[#f6f3ea] p-3 text-sm"><b>Shoot or design:</b> {p.visual}<br /><b>Goal:</b> {p.goal}</div>
                <div className="flex flex-wrap gap-2"><Ghost onClick={() => copy(plan.id + i, `${p.caption}\n\n${(p.hashtags ?? []).map((h) => (h.startsWith("#") ? h : "#" + h)).join(" ")}`)}>{copied === plan.id + i ? "Copied" : "Copy caption"}</Ghost></div>
              </Box>
            ))}
          </>}
        </div>
      )}

      {client && data && tab === "listen" && (
        <Box className="grid gap-4">
          <div><h2 className="text-xl font-bold">What @{me?.username}&apos;s audience is saying</h2><p className="text-sm text-muted">Reads the last 14 days of comments that came through this client&apos;s automations and pulls out themes, repeated questions, complaints and people ready to buy.</p></div>
          <div><Yellow disabled={!!busy} onClick={() => void act("listen")}>{busy === "listen" ? "Listening…" : "Read the room"}</Yellow></div>
          {digest && !digest.digest && <p className="text-sm">No comments came through this client&apos;s automations in the last 14 days. Set up a comment automation on their next post to start hearing from the audience.</p>}
          {digest?.digest && <div className="grid gap-4">
            <p>Read {digest.count} comments · overall mood: <b>{digest.digest.mood}</b></p>
            {([["Buying signals (reply to these first)", digest.digest.buyingSignals], ["Questions people keep asking", digest.digest.questions], ["Complaints", digest.digest.complaints], ["Posts to make from this", digest.digest.contentIdeas]] as const).map(([t, v]) => v?.length ? <div key={t}><h3 className="font-semibold">{t}</h3><ul className="ml-5 list-disc text-sm leading-7">{v.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null)}
            {!!digest.digest.themes?.length && <div><h3 className="font-semibold">Themes</h3><div className="mt-2 flex flex-wrap gap-2">{digest.digest.themes.map((t) => <span key={t.theme} className="rounded-full border border-border px-3 py-1 text-sm">{t.theme} · {t.count}</span>)}</div></div>}
          </div>}
        </Box>
      )}
    </div>
  );
}
