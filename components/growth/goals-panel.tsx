"use client";

/** This month's goal per client, on Results: progress bars against pace, and a quick editor. */

import { useState } from "react";
import { api, useLoad } from "@/components/growth/ui";

type Metric = { id: "reach" | "followers" | "leads" | "sends"; label: string; short: string };
type Progress = { metric: Metric["id"]; label: string; target: number; actual: number | null; pct: number | null; onPace: boolean | null };
type Client = { id: string; username: string; name: string | null; goals: Partial<Record<Metric["id"], number>>; progress: Progress[] };
type Data = { month: string; elapsed: number; metrics: Metric[]; clients: Client[] };

const n = (v: number | null) => (v == null ? "no data yet" : v.toLocaleString("en-NG"));

export function GoalBar({ p, elapsed }: { p: Progress; elapsed: number }) {
  const width = Math.min(100, p.pct ?? 0);
  const colour = p.onPace == null ? "#BDB9AE" : p.onPace ? "#1F7A3A" : "#C2620A";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="font-semibold">{p.label}</span>
        <span className="shrink-0 text-muted"><b className="text-foreground">{n(p.actual)}</b> of {p.target.toLocaleString("en-NG")}</span>
      </div>
      <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#EDEDED]" role="progressbar" aria-label={p.label} aria-valuenow={p.pct ?? 0} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full" style={{ width: `${width}%`, background: colour }} />
        {elapsed < 1 && <div className="absolute inset-y-0 w-0.5 bg-[#0E0E0E]/60" style={{ left: `${Math.round(elapsed * 100)}%` }} title="Where we should be by today" />}
      </div>
      <p className="mt-1 text-[11.5px]" style={{ color: colour }}>{p.onPace == null ? "Waiting for data" : p.onPace ? `${p.pct}%, on pace` : `${p.pct}%, behind pace`}</p>
    </div>
  );
}

export default function GoalsPanel({ accountId }: { accountId: string }) {
  const { data, reload } = useLoad<Data>("/api/goals");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!data) return null;
  const clients = accountId === "all" ? data.clients : data.clients.filter((c) => c.id === accountId);
  const withGoals = clients.filter((c) => c.progress.length);
  const without = clients.filter((c) => !c.progress.length);
  const monthName = new Date(`${data.month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });

  function edit(c: Client) {
    setEditing(c.id); setErr(null);
    setDraft(Object.fromEntries(data!.metrics.map((m) => [m.id, c.goals[m.id] ? String(c.goals[m.id]) : ""])));
  }
  async function save() {
    if (!editing) return;
    setBusy(true); setErr(null);
    try { await api("/api/goals", { client: editing, month: data!.month, goals: Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v.replace(/[^0-9]/g, ""))])) }); setEditing(null); reload(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save"); }
    finally { setBusy(false); }
  }

  if (!editing && !withGoals.length && without.length) return (
    <section className="panel flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 print:hidden" aria-label={`${monthName} goals`}>
      <div className="mr-auto"><h2 className="text-[15px] font-semibold">{monthName} goals</h2><p className="text-[13.5px] text-muted">{without.length === 1 ? `None set for @${without[0].username} yet.` : "None set yet. Pick a client to start."}</p></div>
      {without.length === 1 ? <button type="button" onClick={() => edit(without[0])} className="h-11 rounded-xl bg-[#FFD701] px-5 text-sm font-semibold hover:bg-[#F5CD00]">Set goals</button>
        : <select aria-label="Set goals for" value="" onChange={(e) => { const c = without.find((x) => x.id === e.target.value); if (c) edit(c); }} className="h-11 rounded-xl border border-border bg-surface px-3 text-sm font-medium"><option value="">Set goals for</option>{without.map((c) => <option key={c.id} value={c.id}>@{c.username}</option>)}</select>}
    </section>
  );

  return (
    <section className="panel p-4 sm:p-5 print:hidden" aria-labelledby="goals-title">
      <div>
        <h2 id="goals-title" className="text-lg font-semibold" style={{ fontFamily: "var(--font-display)" }}>{monthName} goals</h2>
        <p className="mt-0.5 text-sm text-muted">What we are aiming for this month. The dark line on each bar marks where it should be by today. Organic results only.</p>
      </div>

      {editing ? (
        <div className="mt-4 space-y-3 rounded-xl border border-border p-4">
          <p className="text-sm font-semibold">Goals for @{clients.find((c) => c.id === editing)?.username} in {monthName}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.metrics.map((m) => (
              <label key={m.id} className="text-[13px] font-semibold">{m.label}
                <input inputMode="numeric" value={draft[m.id] ?? ""} onChange={(e) => setDraft({ ...draft, [m.id]: e.target.value })} placeholder="No goal" className="mt-1 h-11 w-full rounded-xl border border-border px-3 text-sm font-normal" />
              </label>
            ))}
          </div>
          <p className="text-[12px] text-muted">Leave a box empty for no goal on it. Clients see these goals in their portal.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={() => void save()} className="min-h-[44px] rounded-xl bg-[#FFD701] px-4 text-sm font-bold disabled:opacity-60">{busy ? "Saving…" : "Save goals"}</button>
            <button type="button" onClick={() => setEditing(null)} className="min-h-[44px] rounded-xl border border-border px-4 text-sm font-semibold">Cancel</button>
            {err && <span className="text-sm text-red-700">{err}</span>}
          </div>
        </div>
      ) : (
        <>
          {withGoals.length > 0 && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {withGoals.map((c) => (
                <div key={c.id} className="rounded-xl border border-border p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <b className="text-sm">@{c.username}</b>
                    <button type="button" onClick={() => edit(c)} className="text-[12.5px] font-semibold underline">Change goals</button>
                  </div>
                  <div className="space-y-3">{c.progress.map((p) => <GoalBar key={p.metric} p={p} elapsed={data.elapsed} />)}</div>
                </div>
              ))}
            </div>
          )}
          {without.length > 0 && (withGoals.length === 0 && without.length === 1 ? (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-dashed border-[#CFCFCF] bg-[#FAFAFA] p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm">No goals for @{without[0].username} in {monthName} yet.</p>
              <button type="button" onClick={() => edit(without[0])} className="h-10 rounded-xl bg-[#FFD701] px-4 text-[13px] font-bold">Set {monthName} goals</button>
            </div>
          ) : (
            <div className="mt-4 border-t border-border pt-3">
              <p className="text-[13px] text-muted">{withGoals.length ? "No goals yet for these clients:" : `No goals for ${monthName} yet. Choose a client to set them:`}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {without.map((c) => (
                  <button key={c.id} type="button" onClick={() => edit(c)} className="h-9 rounded-xl border border-border bg-surface px-3 text-[12.5px] font-semibold hover:bg-surface-hover">@{c.username}</button>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
