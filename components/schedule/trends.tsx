"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Schedule: trends that fit this client's brand, found daily or added by the
 * team. Send one to the client (they answer in their portal), turn it straight
 * into a draft, or dismiss it. Trends fade fast, so these expire after 3 days.
 */

export type Pitch = { id: string; title: string; url: string; channel: string; views: number | null; per_hour: number | null; fit: number; why: string; idea: string; caption: string; added_by: "scan" | "team"; status: string; client_note: string | null; created_at: string; post_id: string | null };

const STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  new: { label: "New", bg: "#FFF6C2", fg: "#5C4600" },
  sent: { label: "Waiting for the client", bg: "#E3ECFF", fg: "#1D3F8F" },
  accepted: { label: "Client said yes", bg: "#E7F5EA", fg: "#1F7A3A" },
  declined: { label: "Client passed", bg: "#F1EFE8", fg: "#6B6A66" },
  drafted: { label: "Draft made", bg: "#E7F5EA", fg: "#1F7A3A" },
};

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));

export default function Trends({ clientId, clientLabel, onCount, onDrafted }: { clientId: string; clientLabel: string; onCount?: (n: number) => void; onDrafted: () => void }) {
  const [pitches, setPitches] = useState<Pitch[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", url: "", note: "" });

  const load = useCallback(() => {
    fetch(`/api/trends?client=${clientId}`).then((r) => r.json()).then((p) => {
      const list = (p.success ? p.data : []) as Pitch[];
      setPitches(list);
      onCount?.(list.filter((x) => x.status === "new").length);
    }).catch(() => setPitches([]));
  }, [clientId, onCount]);
  useEffect(() => { load(); }, [load]);

  async function act(action: string, body: Record<string, unknown>, done?: string) {
    setBusy(`${action}:${body.id ?? ""}`); setError(null); setNote(null);
    try {
      const r = await fetch("/api/trends", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, client: clientId, ...body }) });
      const p = await r.json().catch(() => ({}));
      if (!r.ok || !p.success) throw new Error(p.error ?? "That did not work. Try again.");
      if (action === "scan") setNote(p.data.found ? `Found ${p.data.found} new trend${p.data.found === 1 ? "" : "s"} that fit ${clientLabel}.` : `Nothing new fits ${clientLabel} right now. The daily scan keeps looking.`);
      if (action === "add") { setAdding(false); setForm({ title: "", url: "", note: "" }); setNote("It fits the brand. Added below."); }
      if (action === "draft") onDrafted();
      if (done) setNote(done);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(null);
    }
  }

  const field = "w-full rounded-xl border border-[#E4E1D8] bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#0E0E0E] focus:ring-2 focus:ring-[#FFD701]/60";

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-4">
      <div className="rounded-3xl bg-[#0E0E0E] p-5 text-white">
        <h2 className="text-[20px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>Trending now for {clientLabel}</h2>
        <p className="mt-1 max-w-[620px] text-[13px] leading-relaxed text-white/75">Fast-rising trends, checked against this client&apos;s brand voice. Only the ones that fit stay, with how they would do it. Send one to the client to approve in their portal, or make it straight away. Trends fade within days, so these clear after 3.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={() => void act("scan", {})} className="h-11 rounded-xl bg-[#FFD701] px-4 text-[13.5px] font-bold text-[#0E0E0E] disabled:opacity-60">{busy === "scan:" ? "Looking for trends…" : "Find trends now"}</button>
          <button type="button" onClick={() => setAdding((a) => !a)} className="h-11 rounded-xl border border-white/30 px-4 text-[13.5px] font-bold">Add a trend I spotted</button>
        </div>
      </div>

      {adding && (
        <form onSubmit={(e) => { e.preventDefault(); void act("add", form); }} className="flex flex-col gap-3 rounded-3xl bg-white p-4 ring-1 ring-[#E4E1D8]">
          <p className="text-[13px] leading-relaxed text-[#6B6A66]">Seen something on TikTok, Instagram or X? Describe it and paste the link. The AI checks it fits {clientLabel} before it is added.</p>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={4} maxLength={300} placeholder="The trend, e.g. 'Tell me you're Nigerian without telling me' sound" className={field} />
          <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} inputMode="url" autoCapitalize="none" placeholder="Link to an example (optional)" className={field} />
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={300} placeholder="Anything else, e.g. how people are using it (optional)" className={field} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setAdding(false)} className="h-11 flex-1 rounded-xl border border-[#E4E1D8] text-[13.5px] font-bold">Cancel</button>
            <button type="submit" disabled={!!busy} className="h-11 flex-[2] rounded-xl bg-[#0E0E0E] text-[13.5px] font-bold text-white disabled:opacity-60">{busy === "add:" ? "Checking the fit…" : "Check and add"}</button>
          </div>
        </form>
      )}

      {error && <p className="rounded-2xl bg-[#FDECEA] px-4 py-3 text-[13px] font-semibold text-[#8A1C1C]" role="alert">{error}</p>}
      {note && <p className="rounded-2xl bg-[#E7F5EA] px-4 py-3 text-[13px] font-semibold text-[#1F5A2E]" role="status">{note}</p>}

      {pitches === null ? (
        <div className="h-40 animate-pulse rounded-3xl bg-[#ECEAE3]" />
      ) : pitches.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 text-center ring-1 ring-[#E4E1D8]">
          <b className="text-[15px]" style={{ fontFamily: "var(--font-display)" }}>No fitting trends right now</b>
          <p className="mx-auto mt-1 max-w-[380px] text-[13px] leading-relaxed text-[#6B6A66]">The daily scan only keeps trends that suit this brand. Press Find trends now, or add one you spotted.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {pitches.map((p) => {
            const s = STATUS[p.status] ?? STATUS.new;
            return (
              <article key={p.id} className="flex flex-col gap-3 rounded-3xl bg-white p-4 ring-1 ring-[#E4E1D8]">
                <div className="flex items-start gap-3">
                  <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#FFF6C2]" title="How well it fits the brand">
                    <b className="text-[16px] leading-none" style={{ fontFamily: "var(--font-display)" }}>{p.fit}</b>
                    <span className="text-[9px] font-bold text-[#7A6300]">FIT</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold leading-snug">{p.title}</p>
                    <p className="mt-0.5 text-[11.5px] text-[#6B6A66]">
                      {p.added_by === "team" ? "Spotted by the team" : `${p.channel}${p.per_hour ? ` · ${short(p.per_hour)} views an hour` : ""}`}
                      {p.url && <> · <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0E0E0E] underline underline-offset-2">Watch</a></>}
                    </p>
                  </div>
                </div>
                <span className="w-fit rounded-full px-2.5 py-1 text-[11px] font-bold" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                <p className="text-[13px] leading-relaxed"><b>Why it fits:</b> {p.why}</p>
                <p className="rounded-2xl bg-[#F4F3EF] p-3 text-[13px] leading-relaxed"><b>How {clientLabel} would do it:</b> {p.idea}</p>
                {p.caption && <details className="text-[13px]"><summary className="cursor-pointer font-semibold">Caption idea</summary><p className="mt-1.5 whitespace-pre-line leading-relaxed text-[#3E3E3E]">{p.caption}</p></details>}
                {p.client_note && <p className="text-[12.5px]"><b>The client said:</b> {p.client_note}</p>}
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  {p.status === "new" && <button type="button" disabled={!!busy} onClick={() => void act("send", { id: p.id }, "Sent. It shows in their portal now, and you get an email when they answer.")} className="h-10 flex-1 rounded-xl bg-[#0E0E0E] px-3 text-[13px] font-bold text-white disabled:opacity-60">Send to client</button>}
                  {!p.post_id && p.status !== "declined" && <button type="button" disabled={!!busy} onClick={() => void act("draft", { id: p.id }, "Draft made for tomorrow at 10 am. Find it on the calendar.")} className="h-10 flex-1 rounded-xl border border-[#E4E1D8] px-3 text-[13px] font-bold disabled:opacity-60">Make a draft</button>}
                  {p.post_id && <a href="/schedule" className="flex h-10 flex-1 items-center justify-center rounded-xl bg-[#E7F5EA] px-3 text-[13px] font-bold text-[#1F7A3A]">Draft is on the calendar</a>}
                  {!p.post_id && <button type="button" disabled={!!busy} onClick={() => void act("dismiss", { id: p.id })} className="h-10 rounded-xl px-3 text-[13px] font-semibold text-[#6B6A66] underline underline-offset-4">Dismiss</button>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="px-1 text-[11.5px] leading-relaxed text-[#9A988F]">Found by watching YouTube Shorts that are gaining views fastest in Nigeria and in this client&apos;s niche. Instagram and TikTok do not share trend data openly, so add those trends with Add a trend I spotted.</p>
    </div>
  );
}
