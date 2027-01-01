"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Back, Logo, useLoad, type Net } from "@/components/flows/ui";

type Data = { name: string; platform: Net; on: boolean; stages: { label: string; value: number }[]; groups: { words: string; example: string; people: number }[]; unanswered: number; recent: { person: string; said: string; status: string; error: string; at: string }[] };
const SAID: Record<string, string> = { sent: "Answered", failed: "Did not send", waiting: "Waiting for a person", processing: "Sending", skipped: "Left alone", dismissed: "Left alone" };

export default function Results({ kind, id }: { kind: string; id: string }) {
  const router = useRouter();
  const [days, setDays] = useState(7);
  const { data: d, error, loading, reload } = useLoad<Data>(id ? `/api/flows/results?kind=${kind}&id=${encodeURIComponent(id)}&days=${days}` : null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = kind === "instagram" ? `/campaigns/${id}/edit` : `/campaigns/flow?id=${id}`;
  const top = Math.max(1, ...(d?.stages.map((s) => s.value) ?? [1]));
  async function add(words: string) {
    setBusy(words); setNote(null);
    try { await api("/api/flows/results", { body: { kind, id, words } }); setNote({ ok: true, text: `Done. From now on, anyone who says “${words}” gets an answer.` }); reload(); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); } finally { setBusy(""); }
  }
  return (
    <div className="fx pb-10">
      <div className="fx-row fx-wrap mb-6"><Back onClick={() => router.push("/campaigns")} />{d && <Logo id={d.platform} size={31} />}<h1>{d?.name ?? (error ? "Results" : "Loading…")}</h1><span className="fx-sp" />{[7, 30].map((n) => <button key={n} type="button" className="fx-pill" aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}<Link href={edit} className="fx-btn w sm">Edit</Link></div>
      {error && <p className="fx-note bad">{error} <button className="fx-link" onClick={reload}>Try again</button></p>}
      {note && <p className={`fx-note mb-4 ${note.ok ? "ok" : "bad"}`} role="status">{note.text}</p>}
      {loading && <div className="fx-dark h-[calc(330px*var(--k))] animate-pulse" />}
      {d && <>
        <section className="fx-dark grid items-start gap-4 p-6 sm:p-9" style={{ gridTemplateColumns: `repeat(${d.stages.length}, minmax(0, 1fr))` }} aria-label="What happened, step by step">
          {d.stages.map((s, i) => <div key={s.label}><div className="flex h-[calc(200px*var(--k))] items-end"><div className="w-full rounded-t-[14px]" style={{ height: `${Math.max(3, (s.value / top) * 100)}%`, background: i === d.stages.length - 1 ? "#FFD700" : "#fff" }} /></div><div className="fx-m mt-3 text-[calc(30px*var(--f))]">{s.value.toLocaleString()}</div><div className="fx-s" style={{ color: "#D6D6D6" }}>{s.label}</div></div>)}
        </section>
        <div className="mt-7 grid gap-7 xl:grid-cols-2">
          <section className="fx-card p-6 sm:p-8"><h2>{d.unanswered ? `${d.unanswered} ${d.unanswered === 1 ? "person" : "people"} asked and nobody answered` : "Everybody got an answer"}</h2><p className="fx-g mb-4 mt-1.5">{d.unanswered ? "They used words you did not add. One tap fixes it for everyone who asks next." : "When somebody asks with words you did not add, they show up here."}</p>
            {d.groups.map((g) => <div key={g.words} className="fx-row fx-wrap border-t border-[#E3E3E3] py-3"><span className="fx-bub" style={{ background: "#EDEDED" }}>{g.example}</span><span className="fx-sp" /><span className="fx-g fx-s">{g.people} {g.people === 1 ? "person" : "people"}</span><button type="button" className="fx-btn sm" disabled={!!busy} onClick={() => add(g.words)}>{busy === g.words ? "Adding…" : "Answer these"}</button></div>)}
          </section>
          <section className="fx-card p-6 sm:p-8"><h2 className="mb-3">Latest people</h2>{!d.recent.length && <p className="fx-g">Nobody yet.</p>}
            {d.recent.slice(0, 12).map((r, i) => <div key={i} className="border-t border-[#E3E3E3] py-3"><div className="fx-row"><span className="fx-b fx-sp truncate">{r.person}</span><span className="fx-s" style={r.status === "failed" ? { color: "#9A2D00", fontWeight: 600 } : { color: "#5E5E5E" }}>{SAID[r.status] ?? r.status}</span></div><p className="fx-s fx-g truncate">{r.said}</p>{r.status === "failed" && r.error && <p className="fx-s" style={{ color: "#9A2D00" }}>{r.error}</p>}</div>)}
          </section>
        </div></>}
    </div>
  );
}
