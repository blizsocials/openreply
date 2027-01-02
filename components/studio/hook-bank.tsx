"use client";

import { useEffect, useMemo, useState } from "react";
import type { BankView, Proven, Ready, Win } from "@/lib/studio/bank";
import type { Opening } from "@/lib/studio/openings";
import { KINDS, type Kind } from "@/lib/studio/ready-lines";
import { STAGES, type Stage } from "@/lib/studio/types";
import { ago, Btn, copyText, Icon, own, Say, send, short, Spin, Switcher, useFast, Window } from "./kit";
import { Openings } from "./openings";

/**
 * The hook bank: today's three, every kind of hook with this brand's own
 * lines, the real videos behind them, what is hot now and who keeps doing it.
 */

type View = "ready" | "proven" | "now" | "people" | "fresh";
type Use = { id: string; line: string; show: string; type: string; stage: Stage };
type Act = { onPlan: (o: Use) => Promise<void>; onScript: (o: Use) => void };
const kindOf = (id: string) => KINDS.find((k) => k.id === id);
const stageOf = (s: Stage) => STAGES.find((x) => x.id === s)?.name ?? "";
const winOf = (wins: Win[], id: string) => wins.find((w) => w.type === id && w.verdict !== "too few");
const err = (e: unknown) => (e instanceof Error ? e.message : "That did not work. Try again.");
const times = (n: number) => (n >= 50 ? "50x+" : `${Math.round(n * 10) / 10}x`);

export function HookBank({ id, label, ...act }: { id: string; label: string; onPlan: (o: Opening) => Promise<void>; onScript: (o: Opening) => void }) {
  const { data, error, put } = useFast<BankView>(`/api/studio?client=${id}&view=bank`);
  const [view, setView] = useState<View>("ready");
  const [kind, setKind] = useState<Kind | null>(null);
  const [seen, setSeen] = useState<Proven | null>(null);
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [now] = useState(() => Date.now());
  const full = (o: Use): Opening => ({ ...o, why: "", proof: null, added: "", state: "live" });
  const use: Act = {
    onPlan: async (o) => { setBusy(o.id); setSay(null); try { await act.onPlan(full(o)); } catch (e) { setSay({ bad: true, text: err(e) }); setKind(null); setSeen(null); } finally { setBusy(""); } },
    onScript: (o) => act.onScript(full(o)),
  };
  const star = (pid: string) => { const on = !data?.starred.includes(pid); put((d) => ({ ...d, starred: on ? [pid, ...d.starred] : d.starred.filter((x) => x !== pid) })); void send("/api/studio", { client: id, action: "star", id: pid, on }).catch((e) => setSay({ bad: true, text: err(e) })); };
  const shared = { label, busy, now, starred: data?.starred ?? [], onStar: star, onSee: setSeen };

  if (error && !data) return <Say say={{ bad: true, text: error }} />;
  if (!data) return <div className="grid gap-4"><span className="h-[250px] animate-pulse rounded-[22px] bg-[#EDEDED]" /><div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <span key={i} className="h-[190px] animate-pulse rounded-[20px] bg-[#EDEDED]" />)}</div></div>;
  return <div className="grid gap-5">
    <Today data={data} label={label} busy={busy} use={use} onKind={setKind} />
    {say && <Say say={say} onClose={() => setSay(null)} />}
    <div className="no-bar -mx-4 flex overflow-x-auto px-4 after:w-4 after:shrink-0 sm:mx-0 sm:px-0 sm:after:hidden [&>div]:!w-max [&>div]:shrink-0"><Switcher label="What to look at" items={[["ready", `Ready for ${label.length > 14 ? "them" : label}`], ["proven", "Videos that worked"], ["now", "Hot right now"], ["people", "Who to study"], ["fresh", "New every day"]] as const} value={view} onChange={setView} /></div>
    {view === "ready" && <Kinds data={data} label={label} busy={busy} use={use} onKind={setKind} />}
    {view === "proven" && <Proofs key="p" list={data.proven} data={data} {...shared} />}
    {view === "now" && <Proofs key="n" list={[...data.proven].filter((p) => p.hot > 0).sort((a, b) => b.hot - a.hot)} data={data} hot {...shared} />}
    {view === "people" && <People list={data.proven} {...shared} />}
    {view === "fresh" && <Openings id={id} label={label} onPlan={act.onPlan} onScript={act.onScript} />}
    {kind && <KindWindow kind={kind} data={data} label={label} busy={busy} use={use} onSee={(p) => { setKind(null); setSeen(p); }} onClose={() => setKind(null)} />}
    {seen && <VideoWindow key={seen.id} p={seen} client={id} data={data} label={label} busy={busy} use={use} starred={data.starred.includes(seen.id)} onStar={() => star(seen.id)} onKind={(k) => { setSeen(null); setKind(k); }} onClose={() => setSeen(null)} />}
  </div>;
}

/** What to use today, and the proof that using them pays. */
function Today({ data, label, busy, use, onKind }: { data: BankView; label: string; busy: string; use: Act; onKind: (k: Kind) => void }) {
  const { score } = data, win = data.wins.find((w) => w.verdict === "winning");
  return <section className="overflow-hidden rounded-[22px] bg-[#0E0E0E] text-white">
    <div className="flex flex-wrap items-start gap-x-10 gap-y-5 px-5 pt-5 sm:px-7 sm:pt-6">
      <div className="min-w-[240px] flex-1"><h2 className="text-[22px] font-semibold tracking-[-.02em]">Three for {label} today</h2><p className="mt-1 max-w-[56ch] text-[14.5px] leading-relaxed text-white/70">{win ? <>Chosen because this kind brings {label} <button type="button" onClick={() => { const k = kindOf(win.type); if (k) onKind(k); }} className="font-semibold text-[#FFD701] underline underline-offset-4">{times(win.times)} the usual reach</button>. New ones tomorrow.</> : "One to be found, one to be trusted, one to bring enquiries. New ones tomorrow."}</p></div>
      {score.posts > 0 && <dl className="flex gap-7 text-[13px] text-white/65 [&_dd]:text-[26px] [&_dd]:font-semibold [&_dd]:leading-none [&_dd]:tracking-[-.02em] [&_dd]:text-white [&_dt]:mt-1.5">{score.best && <a href={score.best.url} target="_blank" rel="noopener noreferrer" title={score.best.said} className="group"><dd>{times(score.best.times)}</dd><dt className="group-hover:underline group-hover:underline-offset-4">best post lately</dt></a>}<div><dd>{score.beat} of {score.posts}</dd><dt>beat their usual</dt></div></dl>}
    </div>
    {data.today.length ? <ul className="mt-5 grid gap-px bg-white/15 md:grid-cols-3">{data.today.map((r) => <li key={r.id} className="flex flex-col bg-[#0E0E0E] px-5 py-5 sm:px-7"><p className="text-[13px] text-white/60">{kindOf(r.type)?.plain}</p><p className="mt-1.5 text-balance text-[20px] font-semibold leading-[1.24] tracking-[-.015em]">{r.line}</p><p className="mt-2.5 text-[14px] leading-relaxed text-white/70">{r.show}</p><div className="mt-auto flex gap-2 pt-4"><Btn size="sm" skin="yellow" busy={busy === r.id && "Adding"} disabled={!!busy} onClick={() => void use.onPlan(r)}>Use it</Btn><button type="button" disabled={!!busy} onClick={() => use.onScript(r)} className="h-10 rounded-xl border border-white/30 px-3.5 text-[13.5px] font-medium hover:border-white disabled:opacity-50">Script it</button></div></li>)}</ul>
      : <p className="px-5 pb-6 pt-4 text-[14.5px] text-white/75 sm:px-7">Nothing is written for {label} yet. Open “New every day” and press Write.</p>}
  </section>;
}

/** Every kind of hook: what it does to people, this brand's lines, and how it has done for them. */
function Kinds({ data, label, busy, use, onKind }: { data: BankView; label: string; busy: string; use: Act; onKind: (k: Kind) => void }) {
  const [stage, setStage] = useState<Stage | "all">("all");
  const rank = (k: Kind) => { const w = winOf(data.wins, k.id); return w ? w.times : 1; };
  const kinds = [...KINDS].sort((a, b) => rank(b) - rank(a)).map((k) => ({ k, lines: data.ready.filter((r) => r.type === k.id && (stage === "all" || r.stage === stage)) })).filter((x) => x.lines.length || stage === "all");
  return <div className="grid gap-4">
    <div className="no-bar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="What it is for">{([["all", "All"], ...STAGES.map((s) => [s.id, s.name])] as [Stage | "all", string][]).map(([k, l]) => <Chip key={k} on={stage === k} onClick={() => setStage(k)}>{l}</Chip>)}</div>
    <div className="grid items-start gap-3 lg:grid-cols-2">{kinds.map(({ k, lines }) => { const w = winOf(data.wins, k.id), n = data.proven.filter((p) => p.type === k.id).length; return <section key={k.id} className="rounded-[20px] border border-[#E6E6E6] bg-white">
      <button type="button" onClick={() => onKind(k)} className="group flex w-full items-start gap-3 px-5 pb-3 pt-5 text-left"><span className="min-w-0 flex-1"><b className="block text-[18px] font-semibold tracking-[-.01em] group-hover:underline group-hover:underline-offset-4">{k.plain}</b><span className="mt-1 line-clamp-2 block text-[14px] leading-relaxed text-[#555]">{k.pull}</span></span>{w ? <span className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold ${w.verdict === "winning" ? "bg-[#FFD701]" : "bg-[#F1F1F1] text-[#555]"}`} title={`${w.posts} posts measured for ${label}`}>{times(w.times)} for them</span> : n > 0 && <span className="shrink-0 rounded-lg bg-[#F1F1F1] px-2.5 py-1.5 text-[13px] font-medium text-[#555]">{n} proven</span>}</button>
      <ul className="divide-y divide-[#F0F0F0] border-t border-[#F0F0F0]">{lines.map((r) => <Line key={r.id} r={r} busy={busy} use={use} />)}{!lines.length && <li className="px-5 py-4 text-[14px] text-[#666]">Nothing written yet. Open a video that worked and make one from it.</li>}</ul></section>; })}</div>
  </div>;
}
function Line({ r, busy, use }: { r: Ready; busy: string; use: Act }) {
  const [copied, setCopied] = useState(false);
  return <li className="group/line px-5 py-4"><p className={`text-[17px] font-semibold leading-snug tracking-[-.01em] ${r.used ? "text-[#777]" : ""}`}>{r.line}</p><p className="mt-1.5 text-[14px] leading-relaxed text-[#555]"><span className="text-[#777]">First second:</span> {r.show}</p>
    <div className="mt-3 flex items-center gap-1.5"><Btn size="sm" skin="black" busy={busy === r.id && "Adding"} disabled={!!busy} onClick={() => void use.onPlan(r)}>{r.used ? "Use again" : "Use it"}</Btn><Btn size="sm" disabled={!!busy} onClick={() => use.onScript(r)}>Script it</Btn><button type="button" aria-label={copied ? "Copied" : "Copy this line"} onClick={() => void copyText(r.line).then((ok) => { setCopied(ok); setTimeout(() => setCopied(false), 1500); })} className="flex h-10 w-10 items-center justify-center rounded-xl text-[#666] hover:bg-[#F1F1F1] hover:text-[#0E0E0E]"><Icon n={copied ? "check" : "copy"} size={17} /></button>{r.brought ? <span className={`ml-auto whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-semibold ${r.brought >= 1.2 ? "bg-[#FFD701]" : "bg-[#F1F1F1] text-[#555]"}`}>{r.brought}x when we used it</span> : <span className="ml-auto whitespace-nowrap text-[13px] text-[#777] max-sm:hidden">{r.used ? "Used" : stageOf(r.stage)}</span>}</div></li>;
}

const Chip = ({ on, children, ...rest }: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" aria-pressed={on} {...rest} className={`h-10 shrink-0 rounded-xl border px-3.5 text-[13.5px] font-medium ${on ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#D6D6D6] bg-white hover:border-[#0E0E0E]"}`}>{children}</button>;
type Shared = { label: string; busy: string; now: number; starred: string[]; onStar: (id: string) => void; onSee: (p: Proven) => void };

/** Real videos, each with how far it beat its creator's normal. */
function Proofs({ list, data, hot, label, now, starred, onStar, onSee }: { list: Proven[]; data: BankView; hot?: boolean } & Shared) {
  const [q, setQ] = useState(""), [kind, setKind] = useState(""), [near, setNear] = useState<"near" | "all" | "star">(hot ? "all" : "near"), [many, setMany] = useState(24);
  const words = q.trim().toLowerCase();
  const shown = useMemo(() => list.filter((p) => (near === "all" || (near === "star" ? starred.includes(p.id) : p.near)) && (!kind || p.type === kind) && (!words || `${p.said} ${p.who} ${p.field}`.toLowerCase().includes(words))), [list, near, kind, words, starred]);
  const kinds = KINDS.filter((k) => list.some((p) => p.type === k.id));
  return <div className="grid gap-4">
    <div className="flex flex-wrap items-center gap-2"><div className="flex gap-1.5">{([["near", `Close to ${label.length > 16 ? "them" : label}`], ["all", "Every field"], ["star", `Kept${starred.length ? ` ${starred.length}` : ""}`]] as const).map(([v, l]) => <Chip key={v} on={near === v} onClick={() => { setNear(v); setMany(24); }}>{l}</Chip>)}</div>
      <select aria-label="Kind of hook" value={kind} onChange={(e) => { setKind(e.target.value); setMany(24); }} className="h-10 rounded-xl border border-[#D6D6D6] bg-white px-3 text-[13.5px] font-medium"><option value="">Every kind</option>{kinds.map((k) => <option key={k.id} value={k.id}>{k.plain}</option>)}</select>
      <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setMany(24); }} aria-label="Search the bank" placeholder="Search a word, a creator, a topic" className="h-10 min-w-[200px] flex-1 rounded-xl border border-[#D6D6D6] bg-white px-3.5 text-[14px] outline-none placeholder:text-[#8A8A8A] focus:border-[#0E0E0E]" /></div>
    <p className="text-[13.5px] text-[#666]">{hot ? "Out in the last 30 days, fastest first." : `${shown.length} shown from ${data.total.toLocaleString("en-NG")} studied. Each one beat what its creator usually gets.`}</p>
    {shown.length ? <ul className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">{shown.slice(0, many).map((p) => <Video key={p.id} p={p} now={now} hot={hot} starred={starred.includes(p.id)} onStar={() => onStar(p.id)} onSee={() => onSee(p)} />)}</ul> : <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-12 text-center text-[14.5px] text-[#555]">{near === "star" ? "Press the star on any video to keep it here." : near === "near" ? <>Nothing this close yet. <button type="button" onClick={() => setNear("all")} className="font-medium text-[#0E0E0E] underline underline-offset-4">Look in every field</button></> : "Nothing matches that."}</div>}
    {shown.length > many && <Btn className="w-full" onClick={() => setMany(many + 24)}>Show more</Btn>}
  </div>;
}
function Video({ p, now, hot, starred, onStar, onSee }: { p: Proven; now: number; hot?: boolean; starred: boolean; onStar: () => void; onSee: () => void }) {
  const [bad, setBad] = useState(false), img = p.video && !bad;
  return <li className="relative flex min-w-0 flex-col"><button type="button" onClick={onSee} className={`group relative flex aspect-[4/5] w-full flex-col overflow-hidden rounded-2xl p-3.5 text-left ${img ? "bg-[#111] text-white" : "bg-[#0E0E0E] text-white"}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {img && <><img src={`https://i.ytimg.com/vi/${p.video}/hqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" /><span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/25" /></>}
    <b className="relative w-fit rounded-lg bg-[#FFD701] px-2 py-1 text-[14px] font-semibold leading-none text-[#0E0E0E]">{hot ? `${short(p.hot)} a day` : times(p.times)}</b>
    <span className="relative mt-auto line-clamp-4 break-words text-[15px] font-semibold leading-[1.28]">{p.said}</span></button>
    <button type="button" aria-pressed={starred} aria-label={starred ? "Kept. Press to remove" : "Keep this one"} onClick={onStar} className={`absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-xl ${starred ? "bg-[#FFD701] text-[#0E0E0E]" : "bg-black/45 text-white hover:bg-black/70"}`}><svg width="18" height="18" viewBox="0 0 24 24" fill={starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z" /></svg></button>
    <p className="mt-2.5 truncate text-[13.5px] font-medium">{kindOf(p.type)?.plain ?? "Opening"}</p><p className="truncate text-[13px] text-[#666]">{p.who}, {ago(p.at, now)}</p></li>;
}

/** People who keep beating their own normal, and how they open. */
function People({ list, label, now, onSee }: { list: Proven[] } & Shared) {
  const people = useMemo(() => { const by = new Map<string, Proven[]>(); for (const p of list) if (p.who) by.set(p.who, [...(by.get(p.who) ?? []), p]); return [...by.entries()].filter(([, l]) => l.length > 1).map(([who, l]) => ({ who, l: [...l].sort((a, b) => b.times - a.times), near: l.some((p) => p.near) })).sort((a, b) => Number(b.near) - Number(a.near) || b.l.length - a.l.length || b.l[0].times - a.l[0].times).slice(0, 24); }, [list]);
  if (!people.length) return <p className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-12 text-center text-[14.5px] text-[#555]">Nobody has done it twice yet. This fills as more videos are studied.</p>;
  return <div className="grid gap-4"><p className="text-[13.5px] text-[#666]">They beat their own usual more than once, so it is a habit and not luck. Closest to {label} first.</p><ul className="grid gap-3 lg:grid-cols-2">{people.map((x) => { const top = Object.entries(x.l.reduce<Record<string, number>>((a, p) => ({ ...a, [p.type]: (a[p.type] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])[0]?.[0]; return <li key={x.who} className="rounded-[20px] border border-[#E6E6E6] bg-white"><div className="px-5 pb-3 pt-5"><p className="text-[17px] font-semibold">{x.who}</p><p className="mt-0.5 text-[14px] text-[#555]">{kindOf(top ?? "") ? `Usually ${kindOf(top!)!.plain.toLowerCase()}` : x.l[0].field}. {x.l.length} studied.</p></div><ul className="divide-y divide-[#F0F0F0] border-t border-[#F0F0F0]">{x.l.slice(0, 3).map((p) => <li key={p.id}><button type="button" onClick={() => onSee(p)} className="flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-[#FAFAFA]"><b className="w-11 shrink-0 text-[14px] font-semibold tabular-nums">{times(p.times)}</b><span className="min-w-0 flex-1 text-[14.5px] leading-snug">{p.said}</span><span className="shrink-0 text-[13px] text-[#777]">{ago(p.at, now)}</span></button></li>)}</ul></li>; })}</ul></div>;
}

function KindWindow({ kind: k, data, label, busy, use, onSee, onClose }: { kind: Kind; data: BankView; label: string; busy: string; use: Act; onSee: (p: Proven) => void; onClose: () => void }) {
  const w = winOf(data.wins, k.id), proof = data.proven.filter((p) => p.type === k.id).slice(0, 5), lines = data.ready.filter((r) => r.type === k.id);
  return <Window wide title={k.plain} sub={w ? `${times(w.times)} the usual reach for ${label}, over ${w.posts} posts.` : `Not measured enough for ${label} yet.`} onClose={onClose}>
    <div className="grid gap-x-8 gap-y-4 text-[15px] leading-relaxed sm:grid-cols-3 [&_h3]:text-[14px] [&_h3]:font-semibold [&_p]:mt-1 [&_p]:text-[#444]"><div><h3>Why people stay</h3><p>{k.pull}</p></div><div><h3>How to do it well</h3><p>{k.how}</p></div><div><h3>When it fails</h3><p>{k.fails}</p></div></div>
    {lines.length > 0 && <><h3 className="mt-7 text-[17px] font-semibold">How {label} says it</h3><ul className="mt-3 divide-y divide-[#F0F0F0] rounded-2xl border border-[#E6E6E6]">{lines.map((r) => <Line key={r.id} r={r} busy={busy} use={use} />)}</ul><p className="mt-2 text-[13px] text-[#666]">Use a line only if it is true for them. Fill anything in [brackets] first.</p></>}
    {proof.length > 0 && <><h3 className="mt-7 text-[17px] font-semibold">Where it worked</h3><ul className="mt-2 divide-y divide-[#F0F0F0]">{proof.map((p) => <li key={p.id}><button type="button" onClick={() => onSee(p)} className="flex w-full items-start gap-3 py-3 text-left hover:underline hover:underline-offset-4"><b className="w-11 shrink-0 text-[14.5px] font-semibold tabular-nums">{times(p.times)}</b><span className="min-w-0 flex-1 text-[15px] leading-snug">{p.said}<span className="block text-[13px] text-[#666]">{p.who}, {short(p.views)} {p.from === "instagram" ? "likes" : "views"}</span></span></button></li>)}</ul></>}
  </Window>;
}

function VideoWindow({ p, client, data, label, busy, use, starred, onStar, onKind, onClose }: { p: Proven; client: string; data: BankView; label: string; busy: string; use: Act; starred: boolean; onStar: () => void; onKind: (k: Kind) => void; onClose: () => void }) {
  const k = kindOf(p.type), lines = data.ready.filter((r) => r.type === p.type);
  const [mine, setMine] = useState<Opening | null>(null), [working, setWorking] = useState(false), [bad, setBad] = useState(""), [play, setPlay] = useState(false);
  useEffect(() => { queueMicrotask(() => setPlay(true)); }, []);
  const write = async () => { setWorking(true); setBad(""); try { setMine((await send<{ opening: Opening }>("/api/studio", { client, action: "adapt", id: p.id })).opening); } catch (e) { setBad(err(e)); } finally { setWorking(false); } };
  return <Window wide title={`${times(p.times)} what ${p.who || "they"} usually get`} sub={`${short(p.views)} ${p.from === "instagram" ? "likes" : "views"}${p.field ? `, ${p.field}` : ""}`} onClose={onClose} foot={<><button type="button" onClick={onStar} className="mr-auto h-11 text-[14px] font-medium underline underline-offset-4">{starred ? "Kept. Remove it" : "Keep this one"}</button><a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center rounded-xl border border-[#D6D6D6] px-4 text-[14px] font-medium hover:border-[#0E0E0E]">Open it</a><Btn skin="yellow" busy={working && "Writing"} disabled={working} onClick={() => void write()}>Write {own(label.length > 14 ? "our" : label)} version</Btn></>}>
    <div className={`grid gap-6 ${p.video ? "sm:grid-cols-[250px_minmax(0,1fr)]" : ""}`}>
      {p.video && <div className="mx-auto aspect-[9/16] w-full max-w-[250px] max-sm:max-w-[190px] overflow-hidden rounded-2xl bg-black">{play && <iframe title={p.said} src={`https://www.youtube-nocookie.com/embed/${p.video}?rel=0&playsinline=1`} allow="encrypted-media; picture-in-picture; fullscreen" className="h-full w-full border-0" />}</div>}
      <div className="grid content-start gap-5 text-[15px] leading-relaxed [&_h3]:text-[14px] [&_h3]:font-semibold">
        <div><h3>{p.heard ? "They opened with" : p.from === "instagram" ? "The caption opened with" : "It was called"}</h3><p className="mt-1 text-[21px] font-semibold leading-snug tracking-[-.015em]">{p.said}</p>{p.screen && <p className="mt-2 text-[#555]"><span className="text-[#777]">On screen:</span> {p.screen}</p>}{p.shows && <p className="mt-1 text-[#555]"><span className="text-[#777]">First second:</span> {p.shows}</p>}</div>
        {(p.why || k) && <div><h3>Why it worked</h3><p className="mt-1 text-[#444]">{p.why || k!.pull}</p>{k && <button type="button" onClick={() => onKind(k)} className="mt-1.5 text-[14px] font-medium underline underline-offset-4">More on this kind: {k.plain.toLowerCase()}</button>}</div>}
        {bad && <Say say={{ bad: true, text: bad }} />}
        {working && <p role="status" className="flex items-center gap-2.5 rounded-xl bg-[#FFF6C4] px-4 py-3 text-[14px] font-medium"><Spin />Writing one for {label}</p>}
        {(mine || lines.length > 0) && <div><h3>For {label}</h3><ul className="mt-2 divide-y divide-[#F0F0F0] rounded-2xl border border-[#E6E6E6]">{mine && <Line r={{ ...mine, used: false }} busy={busy} use={use} />}{lines.map((r) => <Line key={r.id} r={r} busy={busy} use={use} />)}</ul></div>}
      </div></div>
  </Window>;
}
