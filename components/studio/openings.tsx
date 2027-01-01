"use client";

import { useState } from "react";
import type { Opening } from "@/lib/studio/openings";
import { lagosToday, STAGES, type Stage } from "@/lib/studio/types";
import { ago, Btn, copyText, field, Icon, Say, send, short, Spin, useFast, Window } from "./kit";

/** The openings bank: first lines written for this client, each with the real post it learned from. */

export type Bank = { items: Opening[]; refused: number; updatedAt: string | null; drafts: { id: string; topic: string; score: number; created_at: string; said: string; beats: number; used: boolean }[]; niche: { niche: string; keywords: string[] }; fed: { at: string | null; week: number } };
const WHY_NOT = ["Not how they talk", "Not true for them", "Too ordinary", "Used before"];

export function Openings({ id, label, onPlan, onScript }: { id: string; label: string; onPlan: (o: Opening) => Promise<void>; onScript: (o: Opening) => void }) {
  const { data, error, reload, put } = useFast<Bank>(`/api/studio?client=${id}&view=openings`);
  const [only, setOnly] = useState<Stage | "all">("all");
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const [no, setNo] = useState("");
  const [adding, setAdding] = useState(false);
  const [now] = useState(() => Date.now());
  const today = lagosToday(), live = (data?.items ?? []).filter((o) => o.state === "live"), shown = live.filter((o) => only === "all" || o.stage === only), fresh = live.filter((o) => o.added === today).length;
  async function grow() { setBusy("grow"); setSay(null); try { const r = await send<{ added: number; note?: string }>("/api/studio", { client: id, action: "grow", want: live.length ? 6 : 12 }); reload(); setSay(r.added ? { text: `${r.added} new openings for ${label}.` } : { bad: true, text: r.note ?? "Nothing good enough came back." }); } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(""); } }
  async function refuse(o: Opening, reason: string) { setNo(""); put((d) => ({ ...d, refused: d.refused + 1, items: d.items.filter((x) => x.id !== o.id) })); await send("/api/studio", { client: id, action: "mark", id: o.id, state: "no", reason }).catch(() => reload()); }
  async function plan(o: Opening) { setBusy(o.id); setSay(null); try { await onPlan(o); } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(""); } }

  return <div className="grid gap-4">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3"><div className="no-bar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="What it is for">{([["all", "All"], ...STAGES.map((s) => [s.id, s.name])] as [Stage | "all", string][]).map(([k, l]) => { const n = k === "all" ? live.length : live.filter((o) => o.stage === k).length; return <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} className={`h-10 shrink-0 rounded-xl border px-3.5 text-[13.5px] font-medium ${only === k ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#D6D6D6] bg-white hover:border-[#0E0E0E]"}`}>{l} <span className={only === k ? "text-white/70" : "text-[#777]"}>{n}</span></button>; })}</div>
      <div className="flex gap-2 sm:ml-auto"><Btn size="sm" onClick={() => setAdding(true)}>Add one I saw</Btn><Btn size="sm" skin="yellow" busy={busy === "grow" && "Writing"} disabled={!!busy} onClick={() => void grow()}>{live.length ? "Write 6 more" : "Write the first ones"}</Btn></div></div>
    {data && <p className="text-[13.5px] text-[#666]">{fresh ? `${fresh} new today. ` : ""}{live.length ? `Topped up ${ago(data.updatedAt, now)}, every day by itself. ` : ""}{data.fed.at ? `Last new example collected ${ago(data.fed.at, now)}, ${data.fed.week} this week.` : ""}{data.refused ? ` ${data.refused} turned down, and it learns from each.` : ""}</p>}
    {say && <Say say={say} onClose={() => setSay(null)} />}
    {error && !data && <Say say={{ bad: true, text: error }} />}
    {!data && !error && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="h-[210px] animate-pulse rounded-[20px] bg-[#EDEDED]" />)}</div>}
    {busy === "grow" && <p role="status" className="flex items-center gap-2.5 rounded-xl bg-[#FFF6C4] px-4 py-3 text-[14px] font-medium"><Spin />Studying what worked and writing for {label}. About half a minute.</p>}
    {data && !live.length && busy !== "grow" && <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><p className="text-[18px] font-semibold">No openings for {label} yet</p><p className="mx-auto mt-1.5 max-w-[48ch] text-[14.5px] leading-relaxed text-[#555]">They are written from this client&apos;s own best posts, their competitors&apos; and videos that beat their creator&apos;s normal. A few arrive every day.</p></div>}
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{shown.map((o) => <li key={o.id} className="flex flex-col rounded-[20px] border border-[#E6E6E6] bg-white p-5">
      <div className="flex items-start justify-between gap-3 text-[13px] text-[#666]"><span>{STAGES.find((s) => s.id === o.stage)?.name}{o.added === today ? ", new today" : ""}</span><button type="button" aria-label="Copy this line" title="Copy" onClick={() => void copyText(o.line).then(() => setSay({ text: "Copied." }))} className="-m-2.5 p-2.5 hover:text-[#0E0E0E]"><Icon n="copy" size={16} /></button></div>
      <p className="mt-2 text-[21px] font-semibold leading-[1.22] tracking-[-.015em]">{o.line}</p>
      {o.show && <p className="mt-3 text-[14px] leading-relaxed text-[#333]"><span className="text-[#666]">First second:</span> {o.show}</p>}
      <p className="mt-2 text-[14px] leading-relaxed text-[#555]">{o.why}</p>
      <div className="mt-auto pt-4">{o.proof && <a href={o.proof.url} target="_blank" rel="noopener noreferrer" title={o.proof.said} className="mb-3.5 block rounded-xl bg-[#F5F5F5] px-3.5 py-2.5 text-[13.5px] leading-snug hover:bg-[#EEE]"><span className="font-medium">{o.proof.from === "own" ? "Learned from their own post" : `Learned from ${o.proof.who}`}</span>, {o.proof.times >= 50 ? "50x or more" : `${Math.round(o.proof.times * 10) / 10}x`} the usual{o.proof.views ? `, ${short(o.proof.views)} ${o.proof.from === "field" ? "views" : o.proof.from === "own" ? "reached" : "likes"}` : ""}<span className="mt-0.5 line-clamp-1 text-[#666]">{o.proof.said}</span></a>}
        {no === o.id ? <div><p className="text-[13.5px] font-medium">Why not?</p><div className="mt-2 flex flex-wrap gap-1.5">{WHY_NOT.map((r) => <button key={r} type="button" onClick={() => void refuse(o, r)} className="h-9 rounded-lg border border-[#D6D6D6] px-3 text-[13px] font-medium hover:border-[#0E0E0E]">{r}</button>)}<button type="button" onClick={() => setNo("")} className="h-9 px-2 text-[13px] underline underline-offset-4">Keep it</button></div></div>
          : <div className="flex items-center gap-2"><Btn size="sm" skin="black" busy={busy === o.id && "Adding"} disabled={!!busy} onClick={() => void plan(o)}>Make this post</Btn><Btn size="sm" disabled={!!busy} onClick={() => onScript(o)}>Script it</Btn><button type="button" onClick={() => setNo(o.id)} className="ml-auto h-10 text-[13.5px] font-medium text-[#666] underline underline-offset-4 hover:text-[#0E0E0E]">Not for us</button></div>}</div></li>)}</ul>
    {data && !shown.length && live.length > 0 && <p className="py-10 text-center text-[14.5px] text-[#555]">None for that yet. Write 6 more and some will be.</p>}
    {adding && <AddOne id={id} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); setSay({ text: "Saved. The next openings will learn from it." }); }} />}
  </div>;
}

function AddOne({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ url: "", creator: "", said: "", views: "", usual: "" });
  const [say, setSay] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setSay(""); try { await send("/api/studio", { client: id, action: "proof", ...f }); onDone(); } catch (e) { setSay(e instanceof Error ? e.message : "That did not work."); setBusy(false); } };
  return <Window title="Add one I saw" sub="A TikTok, Reel or Short that did far better than that creator usually does." onClose={onClose} foot={<Btn skin="yellow" busy={busy && "Saving"} disabled={!f.url || !f.said || !f.views || !f.usual} onClick={() => void go()}>Save it</Btn>}>
    <div className="grid gap-4 text-[14px] font-semibold"><label>Link<input inputMode="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} className={`${field} mt-1.5 font-normal`} /></label><label>What they say or show first<textarea rows={2} value={f.said} onChange={(e) => setF({ ...f, said: e.target.value })} className={`${field} mt-1.5 font-normal`} /></label><div className="grid grid-cols-2 gap-3"><label>Its views<input inputMode="numeric" value={f.views} onChange={(e) => setF({ ...f, views: e.target.value.replace(/\D/g, "") })} className={`${field} mt-1.5 font-normal`} /></label><label>Their usual views<input inputMode="numeric" value={f.usual} onChange={(e) => setF({ ...f, usual: e.target.value.replace(/\D/g, "") })} className={`${field} mt-1.5 font-normal`} /></label></div><label>Who made it<input value={f.creator} onChange={(e) => setF({ ...f, creator: e.target.value })} className={`${field} mt-1.5 font-normal`} /></label>{say && <Say say={{ bad: true, text: say }} />}</div>
  </Window>;
}
