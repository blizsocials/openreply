"use client";

import { useState } from "react";
import { api, Box, useLoad, when, Yellow, Ghost } from "@/components/growth/ui";

type Coaching = { id: string; created_at: string; applied: string[]; report: { summary: string; wins: string[]; lostAt: string[]; lessons: { lesson: string; why: string }[]; stats: Record<string, number> } };

/** Weekly lessons from Mercy's real conversations; staff choose which ones she learns. */
export function MercyCoach({ client, name, onApplied }: { client: string; name: string; onApplied: () => void }) {
  const { data, reload } = useLoad<Coaching | null>(client ? `/api/mercy/coach?client=${client}` : null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  async function go(body: Record<string, unknown>, done: string) {
    setBusy(true); setMsg(null);
    try { await api("/api/mercy/coach", { client, ...body }); setMsg(done); setPicked([]); reload(); onApplied(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong"); } finally { setBusy(false); }
  }
  const r = data?.report;
  return (
    <Box className="grid gap-3">
      <div><h2 className="text-lg font-bold">{name} learns from real conversations</h2><p className="text-sm text-muted">Every Friday {name} compares chats that reached a booking with chats that went quiet, and suggests lessons. Nothing changes until you tick the ones you agree with and press Apply.</p></div>
      <div><Ghost disabled={busy} onClick={() => void go({ action: "run" }, "New lessons are ready.")}>{busy ? "Studying the week…" : "Study the last 7 days now"}</Ghost></div>
      {msg && <p className="text-sm">{msg}</p>}
      {r && <div className="grid gap-3">
        <p className="text-xs text-muted">From {when(data!.created_at)} · {Object.entries(r.stats).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
        <p className="text-sm">{r.summary}</p>
        {!!r.lostAt.length && <div><p className="text-sm font-semibold">Where people went quiet</p><ul className="ml-5 list-disc text-sm">{r.lostAt.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        <div className="grid gap-2"><p className="text-sm font-semibold">Suggested lessons</p>
          {r.lessons.map((l) => { const done = data!.applied.includes(l.lesson); return (
            <label key={l.lesson} className={`flex gap-3 rounded-xl border p-3 text-sm ${done ? "border-green-600 bg-green-50" : "border-border"}`}>
              <input type="checkbox" disabled={done} checked={done || picked.includes(l.lesson)} onChange={(e) => setPicked(e.target.checked ? [...picked, l.lesson] : picked.filter((x) => x !== l.lesson))} />
              <span><b>{l.lesson}</b><br /><span className="text-muted">{done ? "Already applied. " : ""}{l.why}</span></span>
            </label>); })}
        </div>
        <div><Yellow disabled={busy || !picked.length} onClick={() => void go({ action: "apply", id: data!.id, lessons: picked }, `${name} will use these from her next reply.`)}>Apply {picked.length || ""} lesson{picked.length === 1 ? "" : "s"}</Yellow></div>
      </div>}
    </Box>
  );
}
