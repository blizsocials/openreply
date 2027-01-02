"use client";

/**
 * Rewards: giveaways that bring customers. Everything hangs on the campaign:
 * its page, its people, its results and the one thing to do next. The customer
 * pages, the designs and the rules behind them live where they always did.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { External, LinksView, LOOKS, lookOf, message, request, RewardFonts, SWATCHES, swatchOf, TemplateCard, types, type Campaign, type Entry, type Portfolio } from "@/components/rewards-access";
import { samples } from "@/components/rewards-design";
import { Pick } from "@/components/people/shared";
import { Btn, field, Icon, Say, Switcher, Window } from "@/components/studio/kit";
import { blank, Builder, forAnother, fromPage, fromSample, type Page, type Sample } from "./builder";
import { CampaignView, Empty, Person, waiting, type Talk } from "./campaign";
import { Intro } from "./intro";
import { GROUPS, isTest, kindName, STEP, stepOf } from "./words";
import "@/components/rewards-design.css";

const TABS = [["campaigns", "Campaigns"], ["designs", "Designs"], ["approve", "To approve"], ["check", "Check a code"], ["links", "Links"]] as const;
const SEEN = "bliz.rewards.intro";
type Tab = (typeof TABS)[number][0];
type Making = { start: ReturnType<typeof fromPage> | null; campaign?: { id: string; revision: number; title: string } };
const plain = (s: string) => s.split(/[|•\-–]/)[0].trim().slice(0, 60);

export function RewardsStudio() {
  const [p, setP] = useState<Portfolio | null>(null), [bad, setBad] = useState(""), [tab, setTab] = useState<Tab>("campaigns"), [open, setOpen] = useState(""), [making, setMaking] = useState<Making | null>(null), [client, setClient] = useState(""), [say, setSay] = useState<Talk>(null), [busy, setBusy] = useState(""), [adding, setAdding] = useState(false), [demo, setDemo] = useState<Sample | null>(null), [tests, setTests] = useState(false), [now] = useState(() => Date.now()), [intro, setIntro] = useState(false);
  const refresh = useCallback(async () => { setP(await request<Portfolio>("/staff")); }, []);
  useEffect(() => { queueMicrotask(() => { try { setIntro(!localStorage.getItem(SEEN)); } catch { setIntro(true); } const id = new URLSearchParams(window.location.search).get("campaign"); if (id) setOpen(id); }); void request<Portfolio>("/staff").then(setP).catch((e) => setBad(message(e))); }, []);
  const teach = (on: boolean) => { setIntro(on); try { if (on) localStorage.removeItem(SEEN); else localStorage.setItem(SEEN, "1"); } catch { /* private window: it simply shows again next time */ } };
  const top = () => document.querySelector("main")?.scrollTo({ top: 0 });
  const show = (id: string) => { setOpen(id); setMaking(null); const u = new URL(window.location.href); if (id) u.searchParams.set("campaign", id); else u.searchParams.delete("campaign"); window.history.replaceState(null, "", u); top(); };
  const make = (m: Making) => { setMaking(m); setDemo(null); setSay(null); top(); };
  const run = async (label: string, work: () => Promise<string | void>) => { setBusy(label); setSay(null); try { const t = await work(); await refresh(); if (t) setSay({ text: t }); } catch (e) { setSay({ bad: true, text: message(e) }); } finally { setBusy(""); } };
  const list = useMemo(() => (p?.campaigns ?? []).filter((c) => (tests || !isTest(c.title)) && (!client || c.client_id === client)), [p, tests, client]);
  if (!p) return bad ? <Say say={{ bad: true, text: bad }} /> : <div className="grid gap-5" aria-label="Loading"><div className="h-9 w-44 animate-pulse rounded-lg bg-[#E9E9E9]" /><div className="h-[420px] animate-pulse rounded-[20px] bg-white" /></div>;
  const name = (id: string) => p.clients.find((c) => c.id === id)?.name ?? "", current = p.campaigns.find((c) => c.id === open), queue = p.entries.filter(waiting).filter((e) => { const c = p.campaigns.find((x) => x.id === e.campaign_id); return c && (tests || !isTest(c.title)) && (!client || c.client_id === client); }).sort((a, b) => String((a as { created_at?: string }).created_at).localeCompare(String((b as { created_at?: string }).created_at)));
  const edit = (c: Campaign) => void run("edit", async () => { const r = await request<{ customer_page: Page }>(`/staff/${c.id}/page`); make({ start: fromPage(r.customer_page, c.client_id), campaign: { id: c.id, revision: c.revision, title: c.title } }); });
  const verify = (e: Entry, c: Campaign) => void run(e.id, async () => { const r = await request<{ code?: string; advocate?: string }>(`/staff/${c.id}/verify`, { revision: c.revision, entryId: e.id }); return r.code ? `Send this code privately${r.advocate ? ` to ${r.advocate}` : ""}: ${r.code}` : "Done."; });
  const idle = p.clients.filter((c) => !isTest(c.name) && !/test client/i.test(c.name) && (!client || c.id === client) && !list.some((x) => x.client_id === c.id)), missing = client ? [] : (p.accounts ?? []).filter((a) => !p.clients.some((c) => c.instagram_account_id === a.id));
  const wrap = (body: React.ReactNode) => <><RewardFonts />{body}</>;

  if (making) return wrap(<Builder start={making.start} campaign={making.campaign} portfolio={p} onBack={() => setMaking(null)} onSaved={(id, text) => { void refresh().then(() => { show(id); setSay({ text }); }); }} />);
  if (current) return wrap(<div className="grid grid-cols-[minmax(0,1fr)] gap-4"><Say say={say} onClose={() => setSay(null)} /><CampaignView key={current.id} c={current} portfolio={p} onBack={() => { setSay(null); show(""); }} onRefresh={() => { setSay(null); return refresh(); }} onEdit={() => edit(current)} editing={busy === "edit"} onAgain={(page) => make({ start: forAnother(page) })} /></div>);
  const first = intro && tab === "campaigns", tabs = <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"><div className="w-max"><Switcher label="Rewards" value={tab} onChange={(t) => { setTab(t); setDemo(null); setSay(null); }} items={TABS.map(([k, l]) => [k, k === "approve" && queue.length ? `${l} (${queue.length})` : l] as const)} /></div></div>;
  return wrap(<div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    {first && <Intro onDesigns={() => setTab("designs")} onHide={() => teach(false)} />}
    <header className="flex flex-wrap items-center gap-3">{first ? <div className="mr-auto min-w-0 max-sm:w-full">{tabs}</div> : <h1 className="mr-auto text-[28px] font-semibold tracking-[-.03em]">Rewards</h1>}<div className={`flex gap-2 ${["campaigns", "approve"].includes(tab) ? "max-sm:w-full" : ""}`}>{tab !== "check" && tab !== "links" && tab !== "designs" && <div className="grid min-w-0 flex-1"><Pick label="Client" value={client} on={!!client} onChange={setClient}><option value="">Every client</option>{p.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Pick></div>}<Btn skin="black" onClick={() => make({ start: null })}><Icon n="plus" size={16} w={2.2} />New campaign</Btn></div></header>
    {!first && tabs}
    <Say say={say} onClose={() => setSay(null)} />

    {tab === "campaigns" && <>{GROUPS.map(([steps, label]) => { const l = list.filter((c) => steps.includes(stepOf(c))); return l.length > 0 && <section key={label}><h2 className="mb-2.5 text-[17px] font-semibold">{label}</h2><ul className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{l.map((c) => { const st = stepOf(c), n = c.people ?? 0, w = c.waiting ?? 0; return <li key={c.id} className="border-b border-[#EEE] last:border-0"><button type="button" onClick={() => show(c.id)} className="grid w-full items-center gap-x-6 gap-y-1 px-4 py-4 text-left outline-none hover:bg-[#FAFAFA] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black sm:px-5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]"><span className="min-w-0"><b className="block text-[16px] font-semibold leading-snug">{c.title}</b><span className="text-[14px] text-[#666]">{name(c.client_id)}</span></span><span className="text-[14.5px]">{st === "live" ? <>{n.toLocaleString("en-NG")} took part{w > 0 && <b className="font-semibold">, {w} waiting for you</b>}</> : <span className={st === "fix" ? "font-semibold text-[#8A1C1C]" : st === "publish" ? "font-semibold text-[#1F5A2E]" : "text-[#555]"}>{STEP[st].short}</span>}</span><span className="text-[14px] font-medium underline underline-offset-4">{st === "live" ? "Open" : STEP[st].go}</span></button></li>; })}</ul></section>; })}
      {!list.length && <Empty title="No campaigns yet" text="Pick a design and have a page ready to show the client in a few minutes."><Btn skin="black" onClick={() => setTab("designs")}>See the designs</Btn></Empty>}
      {(idle.length > 0 || missing.length > 0) && <section><h2 className="mb-2.5 text-[17px] font-semibold">Nothing running</h2><div className="flex flex-wrap gap-2">{idle.map((c) => <Btn key={c.id} onClick={() => make({ start: blank(c.id) })}>{c.name}<Icon n="plus" size={14} w={2.2} /></Btn>)}{missing.map((a) => <Btn key={a.id} busy={busy === a.id && "Adding"} disabled={!!busy} onClick={() => void run(a.id, async () => { await request("/staff/client", { name: plain(a.name || a.username) || a.username, instagramAccountId: a.id }); return `${plain(a.name || a.username)} can have campaigns now.`; })}>Add {plain(a.name || a.username)}</Btn>)}</div></section>}
      <p className="flex flex-wrap gap-5 text-[14px] text-[#666]">{!intro && <button type="button" onClick={() => { teach(true); top(); }} className="h-9 underline underline-offset-4 hover:text-black">How it works</button>}<button type="button" onClick={() => setAdding(true)} className="h-9 underline underline-offset-4 hover:text-black">Add another client</button>{p.campaigns.some((c) => isTest(c.title)) && <button type="button" aria-pressed={tests} onClick={() => setTests(!tests)} className="h-9 underline underline-offset-4 hover:text-black">{tests ? "Hide our tests" : "Show our tests"}</button>}</p></>}

    {tab === "designs" && (demo ? <div className="grid gap-4"><div className="flex flex-wrap items-center gap-3"><Btn onClick={() => setDemo(null)}><Icon n="back" size={16} />All designs</Btn><b className="min-w-0 flex-1 truncate text-[17px] font-semibold">{demo.title}</b><Btn skin="yellow" onClick={() => make({ start: fromSample(demo, client) })}>Use this one</Btn></div><div className="overflow-hidden rounded-[22px] border border-[#DDD]"><External key={demo.id} mode="customer" linkKey="" sampleDemo={demo} /></div></div> : <Designs onTry={(s) => { setDemo(s); top(); }} onUse={(s) => make({ start: fromSample(s, client) })} />)}

    {tab === "approve" && (queue.length ? <ul className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{queue.map((e) => <Person key={e.id} e={e} campaign={p.campaigns.find((c) => c.id === e.campaign_id)!} now={now} showCampaign busy={!!busy} onVerify={verify} />)}</ul> : <Empty title="Nobody is waiting" text="Stamps, orders, friends' sales and event arrivals come here for a person to say yes." />)}
    {tab === "check" && <Check />}
    {tab === "links" && <LinksView portfolio={p} />}
    {adding && <AddClient p={p} onClose={() => setAdding(false)} onDone={(text) => { setAdding(false); void refresh(); setSay({ text }); }} />}
  </div>);
}

function Designs({ onTry, onUse }: { onTry: (s: Sample) => void; onUse: (s: Sample) => void }) {
  const [kind, setKind] = useState(""), [look, setLook] = useState(""), [colour, setColour] = useState(""), [n, setN] = useState(12);
  const all = useMemo(() => [...samples].sort((a, b) => Number("featured" in b && !!b.featured) - Number("featured" in a && !!a.featured)), []), l = all.filter((s) => (!kind || s.type === kind) && (!look || lookOf(s) === look) && (!colour || swatchOf(s.color) === colour)), pick = (f: () => void) => { f(); setN(12); };
  return <div className="rt-lib grid grid-cols-[minmax(0,1fr)] gap-5" style={{ fontFamily: "inherit" }}><div className="flex flex-wrap items-center gap-2"><Pick label="Kind" value={kind} on={!!kind} onChange={(v) => pick(() => setKind(v))}><option value="">Every kind</option>{types.filter((t) => all.some((s) => s.type === t)).map((t) => <option key={t} value={t}>{kindName(t)}</option>)}</Pick><Pick label="Style" value={look} on={!!look} onChange={(v) => pick(() => setLook(v))}><option value="">Every style</option>{LOOKS.filter(([v]) => all.some((s) => lookOf(s) === v)).map(([v, t]) => <option key={v} value={v}>{v === "premium" ? "Full designs" : t}</option>)}</Pick><div className="flex items-center gap-1.5 sm:ml-2" role="group" aria-label="Colour">{SWATCHES.filter((c) => all.some((s) => swatchOf(s.color) === c)).map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={colour === c} onClick={() => pick(() => setColour(colour === c ? "" : c))} className={`h-8 w-8 rounded-full border-2 ${colour === c ? "border-[#0E0E0E] ring-2 ring-white ring-inset" : "border-white shadow-[0_0_0_1px_#D6D6D6]"}`} style={{ background: c }} />)}</div></div>
    {l.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4">{l.slice(0, n).map((s) => <TemplateCard key={s.id} sample={s} onTry={() => onTry(s)} onUse={() => onUse(s)} />)}</div> : <Empty title="No design fits that" text="Take one of the choices off and look again." />}
    {l.length > n && <div><Btn onClick={() => setN(n + 12)}>Show more ({l.length - n})</Btn></div>}</div>;
}

function Check() {
  const [code, setCode] = useState(""), [r, setR] = useState<{ code: string; status: string; reward?: string; client?: string; campaign?: string; customer?: string } | null>(null), [amount, setAmount] = useState(""), [busy, setBusy] = useState(""), [bad, setBad] = useState("");
  const look = async () => { setBusy("look"); setBad(""); setR(null); try { setR({ code: code.trim(), ...(await request<{ status: string }>("/staff/coupon", { code: code.trim() })) }); } catch (e) { setBad(message(e)); } finally { setBusy(""); } };
  const use = async () => { setBusy("use"); setBad(""); try { await request("/staff/coupon/redeem", { code: r!.code, amount: Number(amount || 0) }); setR({ ...r!, status: "redeemed" }); setCode(""); setAmount(""); } catch (e) { setBad(message(e)); } finally { setBusy(""); } };
  const good = r && ["valid", "redeemed"].includes(r.status), said = r && { valid: "Good. Give it to them", used: "Already used", redeemed: "Done. Marked as collected", expired: "Expired" }[r.status];
  return <div className="grid w-full max-w-[560px] gap-4"><form onSubmit={(e) => { e.preventDefault(); void look(); }} className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6"><label className="grid gap-2 text-[16px] font-semibold">The code the customer shows you<input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} className={`${field} !h-14 !text-[20px] font-semibold tracking-[.06em]`} /></label><Btn type="submit" skin="yellow" className="mt-3 w-full" busy={busy === "look" && "Checking"} disabled={!code.trim() || !!busy}>Check it</Btn></form>
    {bad && <Say say={{ bad: true, text: bad }} />}
    {r && <section role="status" className={`rounded-[20px] p-5 sm:p-6 ${good ? "bg-[#0E0E0E] text-white" : "bg-[#FDECEA] text-[#6E1414]"}`}><p className="text-[20px] font-semibold tracking-[-.02em]">{said}</p>{r.reward && <p className="mt-2 text-[17px]">{r.reward}</p>}<p className={`mt-1 text-[14px] ${good ? "text-white/70" : ""}`}>{[r.customer, r.client, r.campaign].filter(Boolean).join(", ")}</p>{r.status === "valid" && <div className="mt-4 flex flex-wrap items-end gap-3"><label className="grid flex-1 basis-[180px] gap-1.5 text-[14px]">What did they spend? (₦, optional)<input value={amount} inputMode="numeric" onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className={`${field} text-[#0E0E0E]`} /></label><Btn skin="yellow" busy={busy === "use" && "Saving"} disabled={!!busy} onClick={() => void use()}>They have it now</Btn></div>}</section>}</div>;
}

function AddClient({ p, onClose, onDone }: { p: Portfolio; onClose: () => void; onDone: (t: string) => void }) {
  const [name, setName] = useState(""), [acc, setAcc] = useState(""), [busy, setBusy] = useState(false), [bad, setBad] = useState("");
  const save = async () => { setBusy(true); setBad(""); try { await request("/staff/client", { name: name.trim(), instagramAccountId: acc }); onDone(`${name.trim()} can have campaigns now.`); } catch (e) { setBad(message(e)); setBusy(false); } };
  return <Window title="Add a client" onClose={onClose} foot={<><Btn onClick={onClose}>Cancel</Btn><Btn skin="yellow" busy={busy && "Adding"} disabled={!name.trim()} onClick={() => void save()}>Add</Btn></>}><div className="grid gap-4">{bad && <p role="alert" className="text-[14px] font-medium text-[#8A1C1C]">{bad}</p>}<label className="grid gap-1.5 text-[14px] font-medium">Name<input value={name} maxLength={160} onChange={(e) => setName(e.target.value)} className={field} /></label><label className="grid gap-1.5 text-[14px] font-medium">Their Instagram<select value={acc} onChange={(e) => setAcc(e.target.value)} className={field}><option value="">Not connected</option>{(p.accounts ?? []).map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}</select><span className="font-normal text-[#666]">So everybody who takes part lands in their Contacts.</span></label></div></Window>;
}
