"use client";

import { useState } from "react";
import type { Check, Hook, Script } from "@/lib/growth/production";
import { Beats, scriptText } from "./beats";
import { Btn, copyText, field, Icon, Say, send, Spin, useFast } from "./kit";

/** One video, from what it is about to a script ready to film. */

type Scored = Hook & { score: number; checks: Check[] };
type Lists = { useCases: { id: string; name: string; goal: string; structure: string }[]; principles: { id: string; name: string; rule: string; why: string; source: string; url: string }[]; frameworks: { id: string; name: string; pattern: string }[] };
const COMMON = ["educate", "pas", "testimonial", "bts", "offer", "faq"];

export function Writer({ id, start, onSaved }: { id: string; start?: { line: string; show: string; type: string; idea: string }; onSaved: () => void }) {
  const { data } = useFast<Lists>("/api/production?lists=1");
  const [f, setF] = useState({ topic: start?.idea ?? "", facts: "", useCase: "educate", platform: "Instagram Reel", length: 30 });
  const [more, setMore] = useState(false);
  const [hooks, setHooks] = useState<Scored[]>([]);
  const [chosen, setChosen] = useState<Hook | null>(start ? { spoken: start.line, onScreen: start.line.split(" ").slice(0, 10).join(" "), visual: start.show, type: start.type, why: "" } : null);
  const [out, setOut] = useState<{ script: Script; score: number; checks: Check[] } | null>(null);
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const [draft, setDraft] = useState("");
  const body = { client: id, topic: f.topic || chosen?.spoken, facts: f.facts, useCase: f.useCase, platform: f.platform, lengthSeconds: f.length };
  async function run(tag: string, job: () => Promise<void>) { setBusy(tag); setSay(null); try { await job(); } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(""); } }
  const openings = () => run("hooks", async () => { setOut(null); setChosen(null); setHooks((await send<{ hooks: Scored[] }>("/api/production", { action: "hooks", ...body })).hooks); });
  const script = (h: Hook) => run("script", async () => { setChosen(h); setOut(null); setDraft(""); const r = await send<{ script: Script; score: number; checks: Check[] }>("/api/production", { action: "script", ...body, hook: h }); setOut(r); const s = await send<{ id: string }>("/api/production", { action: "save", client: id, topic: body.topic, platform: f.platform, hook: h, script: r.script, score: r.score }); setDraft(s.id); onSaved(); });
  const cases = (data?.useCases ?? []).filter((u) => more || COMMON.includes(u.id) || u.id === f.useCase), use = data?.useCases.find((u) => u.id === f.useCase), failed = out?.checks.filter((c) => !c.pass) ?? [];

  return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
    <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6">
      <label className="block text-[15px] font-semibold">What is the video about?<textarea rows={3} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} placeholder="Why movers ask for the lift size before giving a price" className={`${field} mt-2 font-normal`} /></label>
      <label className="mt-5 block text-[15px] font-semibold">True facts it may use<span className="mt-0.5 block text-[13px] font-normal text-[#666]">A number or price only appears if you write it here.</span><textarea rows={2} value={f.facts} onChange={(e) => setF({ ...f, facts: e.target.value })} className={`${field} mt-2 font-normal`} /></label>
      <fieldset className="mt-5"><legend className="text-[15px] font-semibold">What kind of video?</legend><div className="mt-2 flex flex-wrap gap-1.5">{cases.map((u) => <button key={u.id} type="button" aria-pressed={f.useCase === u.id} onClick={() => setF({ ...f, useCase: u.id })} className={`min-h-10 rounded-xl border px-3 text-[13.5px] font-medium ${f.useCase === u.id ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#D6D6D6] hover:border-[#0E0E0E]"}`}>{u.name}</button>)}<button type="button" onClick={() => setMore(!more)} className="min-h-10 px-2 text-[13.5px] font-medium underline underline-offset-4">{more ? "Fewer" : "All 20"}</button></div>{use && <p className="mt-2.5 text-[13.5px] leading-relaxed text-[#555]">{use.structure}</p>}</fieldset>
      <div className="mt-5 grid grid-cols-2 gap-3"><label className="text-[14px] font-semibold">Where<select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })} className={`${field} mt-1.5 h-11 !py-0 font-normal`}>{["Instagram Reel", "TikTok", "YouTube Short", "Facebook Reel"].map((p) => <option key={p}>{p}</option>)}</select></label><label className="text-[14px] font-semibold">How long<select value={f.length} onChange={(e) => setF({ ...f, length: Number(e.target.value) })} className={`${field} mt-1.5 h-11 !py-0 font-normal`}>{[15, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} seconds</option>)}</select></label></div>
      <div className="mt-6 flex flex-wrap gap-2"><Btn skin="yellow" busy={busy === "hooks" && "Writing 5"} disabled={!!busy || !f.topic.trim()} onClick={() => void openings()}>Give me 5 openings</Btn>{chosen && !out && <Btn skin="black" busy={busy === "script" && "Writing"} disabled={!!busy} onClick={() => void script(chosen)}>Script this opening</Btn>}</div>
      <details className="mt-6 border-t border-[#EEE] pt-4 text-[14px]"><summary className="cursor-pointer font-medium">How a script is judged</summary><ul className="mt-3 grid gap-3">{(data?.principles ?? []).map((p) => <li key={p.id} className="leading-relaxed"><b className="font-medium">{p.name}.</b> {p.rule} <a href={p.url} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-[#555] underline underline-offset-4">{p.source}</a></li>)}</ul></details>
      <Patterns list={data?.frameworks ?? []} />
    </section>
    <div className={`grid gap-4 ${chosen || hooks.length || busy ? "max-lg:order-first" : ""}`}>{say && <Say say={say} onClose={() => setSay(null)} />}
      {chosen && <section className="rounded-[20px] bg-[#0E0E0E] p-5 text-white sm:p-6"><p className="text-[13px] text-white/70">Opening</p><p className="mt-1 text-[24px] font-semibold leading-tight tracking-[-.015em]">{chosen.spoken}</p>{chosen.visual && <p className="mt-2 text-[14px] leading-relaxed text-white/75">{chosen.visual}</p>}</section>}
      {busy && <p role="status" className="flex items-center gap-2.5 rounded-xl bg-[#FFF6C4] px-4 py-3 text-[14px] font-medium"><Spin />{busy === "hooks" ? "Writing five and having each one judged. About half a minute." : "Writing the script, checking it, and fixing it if it is weak. About a minute."}</p>}
      {!out && !chosen && hooks.map((h) => <article key={h.spoken} className="rounded-[20px] border border-[#E6E6E6] bg-white p-5"><div className="flex items-start gap-4"><p className="min-w-0 flex-1 text-[19px] font-semibold leading-snug tracking-[-.01em]">{h.spoken}</p><b className="text-[15px] font-semibold tabular-nums" title="Out of 100">{h.score}</b></div><p className="mt-2 text-[14px] leading-relaxed text-[#333]"><span className="text-[#666]">First second:</span> {h.visual}</p><p className="mt-1 text-[14px] leading-relaxed text-[#555]">{h.why}</p>{h.checks.some((c) => !c.pass) && <p className="mt-2 text-[13.5px] text-[#8A5A00]">{h.checks.filter((c) => !c.pass).map((c) => c.note).slice(0, 2).join(" ")}</p>}<div className="mt-4"><Btn size="sm" disabled={!!busy} onClick={() => void script(h)}>Script this one</Btn></div></article>)}
      {out && <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6"><div className="flex items-start gap-4"><div className="mr-auto"><h2 className="text-[20px] font-semibold leading-tight">{out.script.title}</h2><p className="mt-1 text-[14px] text-[#555]">{out.script.lengthSeconds} seconds{out.script.sendReason ? `. ${out.script.sendReason}` : ""}</p></div><b className="text-[26px] font-semibold tabular-nums" title="Out of 100">{out.score}</b></div><Beats script={out.script} />{out.script.caption && <div className="border-t border-[#EEE] pt-4"><h3 className="text-[14px] font-semibold">Caption</h3><p className="mt-1 whitespace-pre-line text-[14.5px] leading-relaxed">{out.script.caption}</p></div>}
        {failed.length > 0 && <ul className="mt-4 grid gap-1.5 rounded-xl bg-[#FFF8DC] px-4 py-3 text-[13.5px] leading-relaxed">{failed.map((c) => <li key={c.id}><b className="font-medium">{c.name}.</b> {c.note}</li>)}</ul>}
        <div className="mt-5 flex flex-wrap gap-2">{draft && <a href={`/schedule?client=${id}&draft=${draft}`} className="inline-flex h-11 items-center rounded-xl bg-[#FFD701] px-4 text-[14px] font-semibold">Use in Schedule</a>}<Btn onClick={() => void copyText(scriptText(out.script)).then(() => setSay({ text: "Script copied." }))}><Icon n="copy" size={16} />Copy</Btn><Btn disabled={!!busy} onClick={() => chosen && void script(chosen)}>Write it again</Btn></div><p className="mt-3 text-[13px] text-[#666]">Saved for this client.</p></section>}
      {!out && !chosen && !hooks.length && !busy && <div className="rounded-[20px] border border-dashed border-[#CFCFCF] px-6 py-16 text-center text-[14.5px] leading-relaxed text-[#555]">Say what it is about and five openings appear here, each judged before you see it.</div>}
    </div>
  </div>;
}

/** Our own ways of opening a video. Everything written reads these. */
function Patterns({ list }: { list: Lists["frameworks"] }) {
  const [f, setF] = useState({ name: "", pattern: "" });
  const [mine, setMine] = useState<Lists["frameworks"]>([]);
  const [note, setNote] = useState("");
  const add = async () => { try { await send("/api/production", { action: "framework", ...f }); setMine([...mine, { id: f.name, ...f }]); setF({ name: "", pattern: "" }); setNote("Saved. Everything written from now on reads it."); } catch (e) { setNote(e instanceof Error ? e.message : "That did not work."); } };
  return <details className="mt-3 border-t border-[#EEE] pt-4 text-[14px]"><summary className="cursor-pointer font-medium">Our own patterns{list.length + mine.length ? `, ${list.length + mine.length}` : ""}</summary><ul className="mt-3 grid gap-2">{[...list, ...mine].map((x) => <li key={x.id} className="leading-relaxed"><b className="font-medium">{x.name}.</b> {x.pattern}</li>)}</ul><div className="mt-3 grid gap-2"><input aria-label="Pattern name" placeholder="Name it" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /><textarea aria-label="How it works" placeholder="How it works, with an example" rows={2} value={f.pattern} onChange={(e) => setF({ ...f, pattern: e.target.value })} className={field} /><div><Btn size="sm" disabled={!f.name.trim() || !f.pattern.trim()} onClick={() => void add()}>Add it</Btn></div>{note && <p role="status" className="text-[13.5px]">{note}</p>}</div></details>;
}
