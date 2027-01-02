"use client";

/**
 * Contacts: one record per person per client, whatever brought them (comment
 * automations, lead forms, WhatsApp, email, spreadsheets). Built for the
 * morning job: see who is new, read what they want, reach them, sort them.
 */

import { Fragment, useCallback, useEffect, useState } from "react";
import { AddPeople } from "@/components/people/add";
import { PersonCard } from "@/components/people/card";
import { Glyph, Pick, Stage, useWide, waLink, type Client, type People, type Person } from "@/components/people/shared";
import { api } from "@/components/growth/ui";
import { ago, Btn, Icon, Say, useFast, warm, Window } from "@/components/studio/kit";
import { cameFrom, groupOf, showName, STAGES, tagKind, tagName, withStage, type StageId } from "@/lib/growth/people";

type F = { client: string; stage: string; tag: string; channel: string; q: string; page: number };
const NONE: F = { client: "", stage: "", tag: "", channel: "", q: "", page: 0 };
const REACH = [["", "Anybody"], ["phone", "Has a phone number"], ["mail", "Has an email"], ["whatsapp", "Agreed to WhatsApp"], ["email", "Agreed to emails"], ["instagram", "On Instagram"]] as const;
const url = (f: F) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v)); return `/api/contacts?${p}`; };

export default function ContactsPage() {
  const { data: acc } = useFast<{ instagramAccounts: Client[] }>("/api/instagram/accounts"), clients = acc?.instagramAccounts ?? [];
  const [f, setF] = useState<F | null>(null), [typed, setTyped] = useState(""), [open, setOpen] = useState<string | null>(null), [adding, setAdding] = useState(false), [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null), [now] = useState(() => Date.now());
  useEffect(() => { queueMicrotask(() => { const s = new URLSearchParams(window.location.search), q = s.get("q") ?? ""; setTyped(q); setF({ ...NONE, q, client: s.get("client") ?? "" }); }); }, []);
  useEffect(() => { const t = setTimeout(() => setF((x) => (x && x.q !== typed.trim() ? { ...x, q: typed.trim(), page: 0 } : x)), 300); return () => clearTimeout(t); }, [typed]);
  const { data, error, reload, put } = useFast<People>(f && url(f));
  const [kept, setKept] = useState<People | null>(null);
  if (data && data !== kept) setKept(data);
  const d = data ?? kept, wide = useWide(1180), cf = f ?? NONE, set = (x: Partial<F>) => { setF((o) => ({ ...(o ?? NONE), page: 0, ...x })); setOpen(null); };
  const nameOf = (id: string | null) => { const c = clients.find((x) => x.id === id); return c ? c.label ?? c.username : ""; };
  const change = useCallback((p: Person) => put((o) => ({ ...o, rows: o.rows.map((r) => (r.id === p.id ? { ...r, ...p } : r)) })), [put]);
  const close = useCallback(() => { setOpen(null); reload(); }, [reload]);
  async function move(p: Person, s: StageId) { const tags = withStage(p.tags, s); change({ ...p, tags }); try { await api(`/api/contacts/${p.id}`, { tags }, "PATCH"); reload(); } catch (e) { change(p); setSay({ bad: true, text: `${showName(p)} was not moved. ${e instanceof Error ? e.message : ""}` }); } }
  const forms = d?.tags.filter((t) => tagKind(t.name) === "form") ?? [], autos = d?.tags.filter((t) => tagKind(t.name) === "auto") ?? [], own = d?.tags.filter((t) => tagKind(t.name) === "own") ?? [];
  const filtered = !!(cf.stage || cf.tag || cf.channel || cf.q), last = d ? Math.max(0, Math.ceil(d.total / d.size) - 1) : 0, docked = wide && !!open;
  const option = (t: { name: string; count: number }) => <option key={t.name} value={t.name}>{tagName(t.name)} ({t.count})</option>;
  const card = open && <PersonCard key={open} id={open} client={nameOf(d?.rows.find((r) => r.id === open)?.instagramAccountId ?? null)} onChanged={change} onGone={() => { close(); setSay({ text: "Deleted." }); }} />;

  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    <header className="flex flex-wrap items-center gap-3"><h1 className="mr-auto text-[28px] font-semibold tracking-[-.03em]">Contacts</h1>
      <div className="flex gap-2 max-sm:w-full"><div className="grid min-w-0 flex-1"><Pick label="Client" value={cf.client} on={!!cf.client} onChange={(client) => set({ client, tag: "" })}><option value="">Every client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.label ?? c.username}</option>)}</Pick></div><Btn skin="black" onClick={() => setAdding(true)}><Icon n="plus" size={16} w={2.2} />Add people</Btn></div></header>
    <Say say={say} onClose={() => setSay(null)} />

    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"><div role="tablist" aria-label="Where they stand" className="flex min-w-max overflow-hidden rounded-[20px] bg-[#0E0E0E] text-white sm:min-w-0">{[{ id: "", label: "Everybody", n: d?.everyone }, ...STAGES.map((s) => ({ id: s.id as string, label: s.label, n: d?.stages[s.id] }))].map((s) => { const on = cf.stage === s.id; return <button key={s.id} type="button" role="tab" aria-selected={on} onClick={() => set({ stage: s.id })} className={`min-w-[104px] flex-1 border-r border-white/10 px-4 py-4 text-left transition-colors last:border-0 sm:min-w-0 lg:px-5 ${on ? "bg-[#FFD701] text-[#0E0E0E]" : "hover:bg-white/[.07]"}`}><b className={`block text-[26px] font-semibold leading-none tabular-nums tracking-[-.03em] ${!on && s.n === 0 ? "text-white/40" : ""}`}>{s.n?.toLocaleString("en-NG") ?? " "}</b><span className={`mt-2 block whitespace-nowrap text-[13.5px] ${on ? "font-medium" : "text-white/70"}`}>{s.label}</span></button>; })}</div></div>

    <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,240px)_minmax(0,210px)]">
      <label className="relative col-span-2 lg:col-span-1"><span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#777]"><Icon n="search" size={17} /></span><input type="search" aria-label="Search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, number, email or note" className="h-11 w-full rounded-xl border border-[#D6D6D6] bg-white pl-10 pr-3 text-[14.5px] outline-none focus:border-[#0E0E0E]" /></label>
      <Pick label="Where they came from" value={cf.tag} on={!!cf.tag} onChange={(tag) => set({ tag })}><option value="">From anywhere</option>{cf.tag && !d?.tags.some((t) => t.name === cf.tag) && <option value={cf.tag}>{tagName(cf.tag)}</option>}{forms.length > 0 && <optgroup label="Lead forms">{forms.map(option)}</optgroup>}{autos.length > 0 && <optgroup label="Comment automations">{autos.map(option)}</optgroup>}{own.length > 0 && <optgroup label="Your tags">{own.map(option)}</optgroup>}</Pick>
      <Pick label="How you can reach them" value={cf.channel} on={!!cf.channel} onChange={(channel) => set({ channel })}>{REACH.map(([k, l]) => <option key={k} value={k}>{l}{k === "whatsapp" && d ? ` (${d.whatsappable})` : k === "email" && d ? ` (${d.emailable})` : ""}</option>)}</Pick>
    </div>

    {!d ? error ? <Say say={{ bad: true, text: error }} /> : <div className="h-[420px] animate-pulse rounded-[20px] bg-white" aria-label="Loading" />
      : <div className={docked ? "grid items-start gap-5 [grid-template-columns:minmax(0,1fr)_400px]" : ""}>
        <section aria-label="People" className={`min-w-0 transition-opacity ${data ? "" : "opacity-60"}`}>
          {d.rows.length === 0 ? <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><p className="text-[18px] font-semibold">{filtered ? "Nobody fits that" : "Nobody here yet"}</p><p className="mx-auto mt-1.5 max-w-[44ch] text-[14.5px] leading-relaxed text-[#555]">{filtered ? "Take one of the choices off and look again." : "Bring in everybody who filled a form or commented, or add somebody yourself."}</p><div className="mt-5">{filtered ? <Btn onClick={() => { setTyped(""); set({ ...NONE, client: cf.client }); }}>Show everybody</Btn> : <Btn skin="black" onClick={() => setAdding(true)}>Add people</Btn>}</div></div>
            : <ul className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{d.rows.map((c, i) => { const g = groupOf(c.lastActivityAt, now), first = i === 0 || g !== groupOf(d.rows[i - 1].lastActivityAt, now), name = showName(c), from = cameFrom(c.source, c.tags), who = nameOf(c.instagramAccountId), on = open === c.id; return <Fragment key={c.id}>
              {first && <li className="border-b border-[#EEE] bg-[#FAFAFA] px-4 py-2 text-[13px] font-medium text-[#666] sm:px-5">{g}</li>}
              <li className={`relative flex items-center gap-3 border-b border-[#EEE] px-4 py-3 last:border-0 sm:px-5 ${on ? "bg-[#FFFBE3]" : "hover:bg-[#FAFAFA]"}`}>
                <button type="button" aria-label={`Open ${name}`} aria-expanded={on} onClick={() => setOpen(on ? null : c.id)} onPointerEnter={() => warm(`/api/contacts/${c.id}`)} className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black" />
                <div className={`min-w-0 flex-1 ${docked ? "" : "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-5"}`}>
                  <div className="min-w-0"><p className="truncate text-[15.5px] font-semibold">{name}</p><p className="mt-0.5 truncate text-[13.5px] text-[#666]">{!cf.client && who ? `${who}. ` : ""}{from}</p></div>
                  {(c.notes || c.said) && <p className={`line-clamp-2 text-[14.5px] leading-snug text-[#333] sm:line-clamp-1 ${docked ? "mt-0.5" : "max-lg:mt-0.5"}`}>{c.notes || c.said}</p>}
                </div>
                <span className={`hidden w-[92px] shrink-0 text-right text-[13px] text-[#777] ${docked ? "" : "xl:block"}`}>{ago(c.lastActivityAt, now)}</span>
                <span className="relative flex shrink-0 items-center gap-1 sm:gap-1.5"><span className={docked ? "" : "sm:flex sm:w-[104px] sm:justify-end"}><Stage tags={c.tags} name={name} onPick={(s) => void move(c, s)} /></span>
                  {c.phone ? <><a href={waLink(c.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${name}`} title="WhatsApp" className="flex h-11 w-10 items-center justify-center rounded-xl hover:bg-[#EDEDED]"><Glyph n="wa" size={21} /></a><a href={`tel:${c.phone}`} aria-label={`Call ${name}`} title="Call" className={`h-11 w-10 items-center justify-center rounded-xl hover:bg-[#EDEDED] ${docked ? "hidden" : "hidden sm:flex"}`}><Glyph n="call" /></a></>
                    : c.instagramUsername ? <><a href={`https://instagram.com/${encodeURIComponent(c.instagramUsername)}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${name} on Instagram`} title="Instagram" className="flex h-11 w-10 items-center justify-center rounded-xl hover:bg-[#EDEDED]"><Glyph n="ig" size={21} /></a>{!docked && <span className="hidden w-10 sm:block" />}</>
                    : c.email ? <><a href={`mailto:${c.email}`} aria-label={`Email ${name}`} title="Email" className="flex h-11 w-10 items-center justify-center rounded-xl hover:bg-[#EDEDED]"><Glyph n="mail" size={21} /></a>{!docked && <span className="hidden w-10 sm:block" />}</> : <span className={docked ? "w-10" : "w-10 sm:w-[86px]"} />}</span>
              </li></Fragment>; })}</ul>}
          {d.total > d.size && <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-[14px]"><Btn disabled={cf.page === 0} onClick={() => { set({ page: cf.page - 1 }); document.querySelector("main")?.scrollTo({ top: 0 }); }}>Newer</Btn><span className="text-[#666]">{(cf.page * d.size + 1).toLocaleString("en-NG")} to {Math.min(d.total, (cf.page + 1) * d.size).toLocaleString("en-NG")} of {d.total.toLocaleString("en-NG")}</span><Btn disabled={cf.page >= last} onClick={() => { set({ page: cf.page + 1 }); document.querySelector("main")?.scrollTo({ top: 0 }); }}>Older</Btn></nav>}
        </section>
        {docked && <aside aria-label="Contact" className="sticky top-4 max-h-[calc(100dvh-32px)] overflow-y-auto rounded-[20px] border border-[#E6E6E6] bg-white p-5"><button type="button" onClick={close} className="-mt-1 mb-3 flex h-9 items-center gap-1.5 text-[14px] text-[#555] hover:text-black"><Icon n="close" size={15} />Close</button>{card}</aside>}
      </div>}
    {!wide && open && <Window title="Contact" onClose={close}>{card}</Window>}
    {adding && <AddPeople clients={clients} client={cf.client} onClose={() => setAdding(false)} onDone={(text) => { setAdding(false); setSay({ text }); reload(); }} />}
  </div>;
}
