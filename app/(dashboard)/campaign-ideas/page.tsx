"use client";

/**
 * Content studio, Campaigns: one free campaign a month per client. Strategist
 * picks first, then AI ideas built from the tools we already run. Choosing one
 * turns it into that month's content plan.
 */

import Link from "next/link";
import { useMemo, useState } from "react";
import { api, Box, ClientSelect, Ghost, Msg, useClients, useLoad, Yellow } from "@/components/growth/ui";

type Post = { date?: string; time?: string; pillar?: string; format?: string; hook?: string; caption?: string; visual?: string; hashtags?: string[]; cta?: string; goal?: string };
type Campaign = {
  source: "strategist" | "ai"; name: string; bigIdea: string; whyNow: string; audience: string; freeForClient: string;
  mechanics: string[]; tools: { tool: string; setup: string }[]; kpis: { metric: string; target: string }[];
  weeks: { focus: string; posts: Post[] }[]; pitch: string; watchOut: string[];
  rewards?: { type: string; title: string; copy: string; days: number; question?: string; options?: string[] }; rewardsCampaignId?: string;
};
type Item = { key?: string; id: string | null; campaign: Campaign; status: string; plan_id: string | null };
type Data = { month: string; label: string; picks: Item[]; ideas: Item[]; aiReady: boolean };

const STATUS_LABEL: Record<string, string> = { suggested: "Idea", chosen: "In Content plans", running: "Running", done: "Done", dropped: "Dropped" };
const STATUS_STYLE: Record<string, string> = { suggested: "bg-[#F1EFE8] text-[#444]", chosen: "bg-[#FFF6C2] text-[#5C4600]", running: "bg-[#E7F5EA] text-[#1F7A3A]", done: "bg-[#0E0E0E] text-white", dropped: "bg-[#FDECEA] text-[#B42318]" };

function monthsAhead(): { key: string; label: string }[] {
  const now = new Date(Date.now() + 3600_000);
  return [0, 1, 2].map((i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) };
  });
}
const dayLabel = (d?: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "");

export default function CampaignIdeasPage() {
  const clients = useClients();
  const months = useMemo(() => monthsAhead(), []);
  const [client, setClient] = useState("");
  const [month, setMonth] = useState(months[1].key);
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const { data, error, reload } = useLoad<Data>(client ? `/api/campaign-ideas?client=${client}&month=${month}` : null);

  async function act(action: string, body: Record<string, unknown>, label: string) {
    setBusy(label); setMsg(null);
    try {
      const r = await api<Record<string, unknown>>("/api/campaign-ideas", { client, month, action, ...body });
      if (action === "plan") setMsg(`Added ${r.posts} posts to Content plans as ${data?.label ?? "this month"}'s plan. Open Content plans to send it to the client or add it to Schedule.`);
      if (action === "suggest") setMsg(`${r.added} new campaign ideas are below.`);
      if (action === "rewards") setMsg("The Rewards page is ready as a draft. Open Rewards to check the design, then publish it and copy its link.");
      reload();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(""); }
  }

  const items = [...(data?.picks ?? []), ...(data?.ideas ?? [])];

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Campaigns</h1>
        <p className="mt-1 text-sm text-muted">One free campaign a month for every client, built from what we already run: Rewards pages, comment keywords with Mercy, collabs, trial reels and broadcasts. Pick one and it becomes that month&apos;s content plan.</p>
      </div>

      <Box className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="text-sm font-semibold">Client<ClientSelect clients={clients} value={client} onChange={(v) => { setClient(v); setMsg(null); }} all="Choose a client" /></label>
          <div className="text-sm font-semibold">
            Month
            <div className="mt-1 flex gap-1.5" role="radiogroup" aria-label="Month">
              {months.map((m) => (
                <button key={m.key} type="button" role="radio" aria-checked={month === m.key} onClick={() => setMonth(m.key)} className="min-h-[40px] rounded-full border px-3 text-sm font-semibold" style={month === m.key ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { background: "#fff", borderColor: "#E2E0D8" }}>
                  {m.label.split(" ")[0]}
                </button>
              ))}
            </div>
          </div>
        </div>
        {client && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={1000} placeholder="Anything the AI should know this month? e.g. new product on the 15th, owner travelling" className="h-11 grow rounded-xl border border-border px-3 text-sm" />
            <Yellow disabled={!!busy || !data?.aiReady} onClick={() => act("suggest", { brief }, "suggest")}>{busy === "suggest" ? "Thinking, about a minute…" : "Get 3 new ideas"}</Yellow>
          </div>
        )}
        {msg && <p className="rounded-xl bg-[#FFFBE0] p-3 text-sm">{msg}</p>}
      </Box>

      {!client ? <Msg text="Choose a client to see their campaigns." /> : error ? <Msg error={error} /> : !data ? <Msg /> : items.length === 0 ? (
        <Box><p className="text-sm text-muted">No campaigns for {data.label} yet. Press Get 3 new ideas, or wait: ideas for next month are written automatically from the 20th for every client with a brand voice.</p></Box>
      ) : (
        <div className="space-y-3">
          {items.map((it) => <CampaignCard key={it.key ?? it.id} it={it} label={data.label} busy={busy} onPlan={() => act("plan", it.key ? { key: it.key } : { id: it.id }, `plan:${it.key ?? it.id}`)} onStatus={(s) => act("status", it.key ? { key: it.key, status: s } : { id: it.id, status: s }, `status:${it.key ?? it.id}`)} onRewards={() => act("rewards", it.key ? { key: it.key } : { id: it.id }, `rewards:${it.key ?? it.id}`)} />)}
        </div>
      )}
    </div>
  );
}

function CampaignCard({ it, label, busy, onPlan, onStatus, onRewards }: { it: Item; label: string; busy: string; onPlan: () => void; onStatus: (s: string) => void; onRewards: () => void }) {
  const c = it.campaign;
  const [open, setOpen] = useState(c.source === "strategist" && it.status === "suggested");
  const [post, setPost] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const count = c.weeks.reduce((n, w) => n + w.posts.length, 0);
  const copy = async (what: string, value: string) => { try { await navigator.clipboard.writeText(value); setCopied(what); setTimeout(() => setCopied(""), 1500); } catch { /* the text stays selectable */ } };
  const id = it.key ?? it.id ?? c.name;

  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-white">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="block w-full p-4 text-left">
        <div className="flex flex-wrap items-center gap-2">
          {c.source === "strategist" && <span className="rounded-full bg-[#FFD701] px-2.5 py-0.5 text-[11px] font-extrabold text-black">Strategist pick</span>}
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS_STYLE[it.status] ?? STATUS_STYLE.suggested}`}>{STATUS_LABEL[it.status] ?? it.status}</span>
          <span className="text-[12px] text-muted">{count} posts over {c.weeks.length} weeks</span>
        </div>
        <h2 className="mt-2 text-lg font-extrabold leading-snug" style={{ fontFamily: "var(--font-display)" }}>{c.name}</h2>
        <p className={`mt-1 text-sm text-[#333] ${open ? "" : "line-clamp-2"}`}>{c.bigIdea}</p>
        {!open && <span className="mt-2 inline-block text-[13px] font-semibold underline">See the full campaign</span>}
      </button>

      {open && (
        <div className="space-y-4 border-t border-border p-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <Fact title="Why now">{c.whyNow}</Fact>
            <Fact title="Who it is for">{c.audience}</Fact>
            <Fact title="What it costs">{c.freeForClient}</Fact>
          </div>

          <Section title="How it runs">
            <ol className="space-y-1.5">{c.mechanics.map((m, i) => <li key={i} className="flex gap-2"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0E0E0E] text-[11px] font-bold text-[#FFD701]">{i + 1}</span><span>{m}</span></li>)}</ol>
          </Section>

          {c.rewards && (
            <Section title="Rewards page">
              <div className="rounded-xl border border-[#E8D9A0] bg-[#FFFBE6] p-3">
                <p className="text-[12px] font-bold text-[#5C4600]">{c.rewards.type}, runs {c.rewards.days} days</p>
                <p className="mt-1 font-bold">{c.rewards.title}</p>
                <p className="mt-0.5 text-[13px] text-[#444]">{c.rewards.copy}</p>
                {c.rewards.question && <p className="mt-1.5 text-[13px]"><b>Question:</b> {c.rewards.question}</p>}
                {c.rewards.options?.length ? <p className="mt-1 text-[13px] text-[#444]">{c.rewards.options.join(", ")}</p> : null}
                <div className="mt-2.5">
                  {c.rewardsCampaignId ? (
                    <Link href="/rewards" className="inline-flex min-h-[44px] items-center rounded-xl bg-[#0E0E0E] px-4 text-sm font-bold text-white">Open the draft in Rewards</Link>
                  ) : (
                    <Yellow disabled={!!busy} onClick={onRewards}>{busy === `rewards:${id}` ? "Setting up…" : "Set up in Rewards"}</Yellow>
                  )}
                </div>
                <p className="mt-2 text-[12px] text-[#6B6A66]">Creates a draft for this client in Rewards with everything filled in. You check the design and publish it there; nothing goes public from here.</p>
              </div>
            </Section>
          )}

          {c.tools.length > 0 && (
            <Section title="Set up in the tool">
              <div className="space-y-2">{c.tools.map((t, i) => (
                <div key={i} className="rounded-xl bg-[#F7F6F1] p-3">
                  <div className="flex items-center justify-between gap-2"><b>{t.tool}</b><button type="button" onClick={() => copy(`tool${i}`, t.setup)} className="text-[12px] font-semibold underline">{copied === `tool${i}` ? "Copied" : "Copy"}</button></div>
                  <p className="mt-1 text-[13px] text-[#444]">{t.setup}</p>
                </div>
              ))}</div>
            </Section>
          )}

          <Section title="How we will know it worked">
            <div className="grid gap-2 sm:grid-cols-2">{c.kpis.map((k, i) => <div key={i} className="flex items-baseline justify-between gap-3 rounded-xl border border-border px-3 py-2"><span>{k.metric}</span><b className="shrink-0 text-right">{k.target}</b></div>)}</div>
          </Section>

          <Section title={`The ${c.weeks.length} weeks`}>
            <div className="space-y-3">{c.weeks.map((w, wi) => (
              <div key={wi}>
                <p className="text-[13px] font-bold">Week {wi + 1}<span className="font-medium text-muted">, {w.focus}</span></p>
                <ul className="mt-1.5 divide-y divide-border overflow-hidden rounded-xl border border-border">{w.posts.map((p, pi) => {
                  const pid = `${wi}-${pi}`;
                  return (
                    <li key={pid}>
                      <button type="button" onClick={() => setPost(post === pid ? null : pid)} aria-expanded={post === pid} className="flex w-full items-start gap-3 px-3 py-2.5 text-left">
                        <span className="w-20 shrink-0 text-[12px] font-semibold text-muted">{dayLabel(p.date)}<br />{p.format}</span>
                        <span className="grow font-semibold leading-snug">{p.hook}</span>
                      </button>
                      {post === pid && (
                        <div className="space-y-2 bg-[#FAF9F5] px-3 pb-3 pt-1 text-[13px]">
                          {p.caption && <p className="whitespace-pre-wrap">{p.caption}</p>}
                          {p.visual && <p><b>Shoot or design:</b> {p.visual}</p>}
                          {p.goal && <p><b>Goal:</b> {p.goal}</p>}
                          {p.hashtags?.length ? <p className="text-muted">{p.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")}</p> : null}
                        </div>
                      )}
                    </li>
                  );
                })}</ul>
              </div>
            ))}</div>
          </Section>

          {c.watchOut.length > 0 && (
            <Section title="Watch out for">
              <ul className="list-disc space-y-1 pl-5 text-[#444]">{c.watchOut.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </Section>
          )}

          {c.pitch && (
            <Section title={c.source === "strategist" ? "Brief for the team" : "Message to send the client"}>
              <div className="rounded-xl border border-dashed border-[#CFC9B0] bg-[#F7F6F0] p-3 whitespace-pre-wrap">{c.pitch}</div>
              <button type="button" onClick={() => copy("pitch", c.pitch)} className="mt-2 text-[13px] font-semibold underline">{copied === "pitch" ? "Copied" : "Copy message"}</button>
            </Section>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {it.plan_id ? (
              <Link href="/growth-studio" className="inline-flex min-h-[44px] items-center rounded-xl bg-[#0E0E0E] px-4 text-sm font-bold text-white">Open it in Content plans</Link>
            ) : (
              <Yellow disabled={!!busy} onClick={onPlan}>{busy === `plan:${id}` ? "Adding…" : `Make it ${label.split(" ")[0]}'s content plan`}</Yellow>
            )}
            {(it.id || it.key) && (
              <select aria-label="Campaign status" value={it.status} disabled={!!busy} onChange={(e) => onStatus(e.target.value)} className="h-11 rounded-xl border border-border px-3 text-sm">
                {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            )}
            <Ghost onClick={() => setOpen(false)}>Close</Ghost>
          </div>
        </div>
      )}
    </article>
  );
}

const Fact = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-xl bg-[#F7F6F1] p-3"><p className="text-[12px] font-bold text-muted">{title}</p><p className="mt-1 text-[13.5px] leading-snug">{children}</p></div>
);
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section><h3 className="mb-2 text-[13px] font-extrabold" style={{ fontFamily: "var(--font-display)" }}>{title}</h3>{children}</section>
);
