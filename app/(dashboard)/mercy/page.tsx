"use client";

/** Mercy: the AI sales agent that answers Instagram DMs, with a practice chat and every reply logged. */

import { useEffect, useState } from "react";
import { api, Box, Ghost, Msg, Stat, Tabs, useLoad, when, Yellow } from "@/components/growth/ui";
import { MercyCoach } from "@/components/growth/mercy-coach";

type Agent = { id: string; instagramAccountId: string; enabled: boolean; mode: string; name: string; handoffName: string; handoffEmails: string; bookingUrl: string; extraKnowledge: string };
type Turn = { id: string; conversationId: string; inbound: string; reply: string; status: string; kind: string; stage: string; latencyMs: number | null; createdAt: string; error: string | null };
type Thread = { conversationId: string; username: string | null; personName: string | null; stage: string; summary: string; pausedUntil: string | null; updatedAt: string };
type Data = { accounts: { id: string; username: string }[]; agents: Agent[]; turns: Turn[]; threads: Thread[]; pulse: { at: string; checked: number; errors: string[]; brain?: { ok: boolean; error?: string } } | null; stuck: { id: string; inbound: string; error: string | null; who: string | null }[]; week: { replies: number; drafts: number; handoffs: number; conversations: number; medianSeconds: number | null; p95Seconds: number | null; under5min: number | null } };

const TABS = [["setup", "Setup"], ["practice", "Practice chat"], ["replies", "Replies"], ["leads", "Leads"]] as const;
type Tab = (typeof TABS)[number][0];
const BLANK = { enabled: false, mode: "draft", name: "Mercy", handoffName: "Loveth", handoffEmails: "", bookingUrl: "https://blizsocials.com/discover", extraKnowledge: "" };

export default function MercyPage() {
  const { data, error, reload } = useLoad<Data>("/api/mercy");
  const [tab, setTab] = useState<Tab>("setup");
  const [acct, setAcct] = useState("");
  const [f, setF] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!data || acct) return;
    const bliz = data.accounts.find((a) => a.username.toLowerCase() === "blizsocials") ?? data.accounts[0];
    if (bliz) Promise.resolve().then(() => setAcct(bliz.id));
  }, [data, acct]);
  useEffect(() => {
    if (!data || !acct) return;
    const a = data.agents.find((x) => x.instagramAccountId === acct);
    Promise.resolve().then(() => setF(a ? { enabled: a.enabled, mode: a.mode, name: a.name, handoffName: a.handoffName, handoffEmails: a.handoffEmails, bookingUrl: /calendly\.com/i.test(a.bookingUrl) ? "https://blizsocials.com/discover" : a.bookingUrl, extraKnowledge: a.extraKnowledge } : BLANK));
  }, [data, acct]);

  async function save(next = f) {
    setSaving(true); setNote(null);
    try { await api("/api/mercy", { ...next, instagramAccountId: acct }); setF(next); setNote("Saved"); reload(); }
    catch (e) { setNote(e instanceof Error ? e.message : "Failed"); } finally { setSaving(false); }
  }

  if (error) return <Msg error={error} />;
  if (!data) return <Msg />;
  const w = data.week;
  const input = "h-9 w-full rounded-lg border border-border px-2 text-sm";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        <select className="h-9 rounded-lg border border-border px-2 text-sm" value={acct} onChange={(e) => setAcct(e.target.value)}>
          {data.accounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}
        </select>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${f.enabled ? (f.mode === "live" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900") : "bg-gray-100 text-gray-700"}`}>
          {f.enabled ? (f.mode === "live" ? `${f.name} is answering live` : `${f.name} is drafting for approval`) : `${f.name} is off`}
        </span>
      </div>

      {f.enabled && (data.pulse ? <p className="text-sm text-muted">Last looked at the chats {when(data.pulse.at)}.</p> : <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm font-medium text-red-800">{f.name} has not looked at the chats today. Tell Diana.</p>)}
      {f.enabled && data.pulse?.brain && !data.pulse.brain.ok && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm font-medium text-red-800">{f.name} can see the chats but cannot think of replies: {data.pulse.brain.error}</p>}
      {data.stuck.length > 0 && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800"><p className="font-semibold">{data.stuck.length === 1 ? "One customer is" : `${data.stuck.length} customers are`} waiting because {f.name} could not answer. Please take it in the Inbox.</p><ul className="mt-2 space-y-1">{data.stuck.map((s) => <li key={s.id}>@{s.who ?? "someone"}: {s.inbound.slice(0, 120)}{s.error && <span className="block opacity-80">{s.error}</span>}</li>)}</ul></div>}

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Replies this week" value={w.replies} />
        <Stat label="Conversations" value={w.conversations} />
        <Stat label="Handed to the team" value={w.handoffs} />
        <Stat label="Reply time (median / slowest 5%)" value={w.medianSeconds == null ? "—" : `${w.medianSeconds}s / ${w.p95Seconds}s`} />
      </div>

      {tab === "setup" && (
        <Box className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Yellow disabled={saving} onClick={() => save({ ...f, enabled: true, mode: "live" })}>Answer live, day and night</Yellow>
            <Ghost disabled={saving} onClick={() => save({ ...f, enabled: true, mode: "draft" })}>Draft for approval</Ghost>
            <Ghost disabled={saving} onClick={() => save({ ...f, enabled: false })}>Switch off</Ghost>
          </div>
          <p className="text-xs text-muted">Live: {f.name} replies within about a minute, 24 hours a day. Draft: replies wait in the Replies tab for a person to send. When anyone on the team replies in a chat, {f.name} steps back from that chat for 12 hours.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">Agent name<input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label className="text-sm">Hands strong leads to<input className={input} value={f.handoffName} onChange={(e) => setF({ ...f, handoffName: e.target.value })} /></label>
            <label className="text-sm">Discovery call link<input className={input} value={f.bookingUrl} onChange={(e) => setF({ ...f, bookingUrl: e.target.value })} /></label>
            <label className="text-sm">Email hot leads to (comma separated)<input className={input} placeholder="loveth@…, clients@blizsocials.com" value={f.handoffEmails} onChange={(e) => setF({ ...f, handoffEmails: e.target.value })} /></label>
          </div>
          <label className="block text-sm">Extra notes for {f.name} (offers this month, holidays, anything new)
            <textarea className="w-full rounded-lg border border-border p-2 text-sm" rows={3} value={f.extraKnowledge} onChange={(e) => setF({ ...f, extraKnowledge: e.target.value })} placeholder="e.g. December: studio days booked out until 6 January." />
          </label>
          <div className="flex items-center gap-3"><Yellow disabled={saving} onClick={() => save()}>Save</Yellow>{note && <span className="text-sm text-muted">{note}</span>}</div>
          <p className="text-xs text-muted">{f.name} knows every package and price on blizsocials.com, your real case studies, and the Sales and Client Relations Training Manual. Every reply is checked against the manual&apos;s rules before it goes out (call link only after a yes, price when asked, one question, no pressure or discounts). When a lead goes quiet she sends one kind nudge, then writes the day 3 and day 7 follow-ups for the team to send from the Instagram app. She never invents prices or results, says honestly that she is an AI assistant if asked, and anyone can type &quot;human&quot; to reach {f.handoffName}.</p>
        </Box>
      )}

      {tab === "setup" && acct && data?.agents.some((x) => x.instagramAccountId === acct) && <MercyCoach client={acct} name={f.name} onApplied={reload} />}

      {tab === "practice" && <Practice cfg={f} />}

      {tab === "replies" && (
        <Box className="space-y-3">
          {data.turns.length === 0 && <p className="text-sm text-muted">No DMs answered yet.</p>}
          {data.turns.some((t) => t.status === "DRAFT" && t.kind.startsWith("follow_up_day")) && (
            <p className="rounded-lg bg-[#FFF6C2] p-3 text-xs">Day 3 and day 7 follow-ups can only be sent from the Instagram app, because Instagram stops apps replying 24 hours after the customer&apos;s last message. Copy the message, open the chat, send it, then press Mark as sent.</p>
          )}
          {data.turns.map((t) => <TurnRow key={t.id} t={t} username={data.threads.find((x) => x.conversationId === t.conversationId)?.username ?? null} onDone={reload} />)}
        </Box>
      )}

      {tab === "leads" && (
        <Box className="space-y-2">
          {data.threads.length === 0 && <p className="text-sm text-muted">No conversations yet.</p>}
          {data.threads.map((t) => (
            <div key={t.conversationId} className="rounded-xl border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><b>{t.personName || `@${t.username ?? "someone"}`}</b>{t.username && <span className="text-muted">@{t.username}</span>}<span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">{t.stage}</span>{t.pausedUntil && new Date(t.pausedUntil) > new Date() && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800">team is replying</span>}<span className="ml-auto text-xs text-muted">{when(t.updatedAt)}</span></div>
              {t.summary && <p className="mt-1 text-muted">{t.summary}</p>}
            </div>
          ))}
        </Box>
      )}
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { reply: "", follow_up: "follow-up", follow_up_day3: "day 3 value touch", follow_up_day7: "day 7 close" };

function TurnRow({ t, username, onDone }: { t: Turn; username: string | null; onDone: () => void }) {
  const [text, setText] = useState(t.reply);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const inApp = t.kind.startsWith("follow_up_day");
  async function act(discard?: boolean, sentInApp?: boolean) {
    setBusy(true); setErr(null);
    try { await api("/api/mercy/send", { turnId: t.id, text, discard, sentInApp }); onDone(); } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setErr("Copy failed. Select the text and copy it."); }
  }
  return (
    <div className="rounded-xl border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted"><span className="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-800">{t.status}</span><span>{KIND_LABEL[t.kind] || t.stage}</span>{t.latencyMs != null && t.status !== "DRAFT" && <span>answered in {Math.round(t.latencyMs / 1000)}s</span>}<span className="ml-auto">{when(t.createdAt)}</span></div>
      {t.inbound && <p className="mt-2"><span className="text-muted">They said:</span> {t.inbound}</p>}
      {t.status === "DRAFT" ? (
        <div className="mt-2 space-y-2">
          <textarea className="w-full rounded-lg border border-border p-2 text-sm" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          {inApp ? (
            <div className="flex flex-wrap items-center gap-2">
              <Yellow disabled={busy} onClick={() => void copy()}>{copied ? "Copied" : "Copy message"}</Yellow>
              {username && <a href={`https://ig.me/m/${encodeURIComponent(username)}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold">Open chat in Instagram</a>}
              <Ghost disabled={busy} onClick={() => act(false, true)}>Mark as sent</Ghost>
              <Ghost disabled={busy} onClick={() => act(true)}>Discard</Ghost>
              {err && <span className="text-red-700">{err}</span>}
            </div>
          ) : (
            <div className="flex gap-2"><Yellow disabled={busy} onClick={() => act()}>Send</Yellow><Ghost disabled={busy} onClick={() => act(true)}>Discard</Ghost>{err && <span className="text-red-700">{err}</span>}</div>
          )}
        </div>
      ) : t.reply ? <p className="mt-1"><span className="text-muted">Reply:</span> {t.reply}</p> : null}
    </div>
  );
}

function Practice({ cfg }: { cfg: typeof BLANK }) {
  const [lines, setLines] = useState<{ from: "them" | "us"; text: string }[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState<string | null>(null);
  async function send() {
    if (!msg.trim()) return;
    const next = [...lines, { from: "them" as const, text: msg.trim() }];
    setLines(next); setMsg(""); setBusy(true); setMeta(null);
    try {
      const d = await api<{ reply: string; stage: string; handoff: boolean; handoffReason: string; summary: string; ms: number }>("/api/mercy/test", { lines: next, ...cfg });
      if (d.reply) setLines([...next, { from: "us", text: d.reply }]);
      setMeta(`Stage: ${d.stage}${d.handoff ? ` · hands to ${cfg.handoffName}: ${d.handoffReason}` : ""} · ${(d.ms / 1000).toFixed(1)}s${d.summary ? ` · Team note: ${d.summary}` : ""}`);
    } catch (e) { setMeta(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }
  return (
    <Box className="space-y-3">
      <p className="text-xs text-muted">Play a customer. Nothing here is sent to Instagram.</p>
      <div className="max-h-[480px] space-y-2 overflow-y-auto">
        {lines.map((l, i) => (
          <div key={i} className={`flex ${l.from === "us" ? "justify-start" : "justify-end"}`}>
            <p className={`max-w-[80%] whitespace-pre-line rounded-2xl px-3 py-2 text-sm ${l.from === "us" ? "bg-gray-100" : "bg-[#FFD701] text-black"}`}>{l.text}</p>
          </div>
        ))}
        {busy && <p className="text-xs text-muted">{cfg.name} is typing…</p>}
      </div>
      {meta && <p className="text-xs text-muted">{meta}</p>}
      <div className="flex gap-2">
        <input className="h-10 flex-1 rounded-lg border border-border px-3 text-sm" placeholder="e.g. Hi, how much is social media management?" value={msg} onChange={(e) => setMsg(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void send(); }} />
        <Yellow disabled={busy} onClick={() => void send()}>Send</Yellow>
        <Ghost onClick={() => { setLines([]); setMeta(null); }}>Restart</Ghost>
      </div>
    </Box>
  );
}
