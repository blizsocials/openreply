"use client";

/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import Link from "next/link";
import { cash, ICON } from "@/components/ads/ad-builder";
import { api, Choice, Field, Logo, Tick, useLoad } from "@/components/flows/ui";
import { NETWORK_NAMES, type Network } from "@/lib/ads/plan";

/* ---------- every client ---------- */
type Client = { id: string; name: string; currency: string; status: number; spend: number; results: number; costEach: number | null; lastMonthCost: number | null; monthly: number | null; waiting: number; error?: string };
function read(c: Client, part: number): { text: string; tone: "bad" | "good" | "plain"; act: string; tab: string } {
  if (c.status !== 1) return { text: c.status === 3 ? "Payment failed" : "Account not active", tone: "bad", act: "See why", tab: "hygiene" };
  if (c.error) return { text: "Meta did not answer", tone: "plain", act: "Open", tab: "today" };
  if (c.waiting) return { text: `${c.waiting} ${c.waiting === 1 ? "ad set" : "ad sets"} broke a rule`, tone: "bad", act: "Decide", tab: "rules" };
  if (c.monthly && c.spend > c.monthly) return { text: "Over the budget", tone: "bad", act: "Slow it down", tab: "manage" };
  if (c.monthly && c.spend > c.monthly * Math.min(1, part + 0.12)) return { text: "Spending too fast", tone: "bad", act: "Slow it down", tab: "manage" };
  if (c.costEach && c.lastMonthCost && c.costEach > c.lastMonthCost * 1.3) return { text: "Results cost more than last month", tone: "bad", act: "Add a new one", tab: "scores" };
  if (c.monthly && c.spend < c.monthly * (part - 0.2)) return { text: "Spending too slowly", tone: "plain", act: "Open", tab: "today" };
  if (c.costEach && c.lastMonthCost && c.costEach < c.lastMonthCost * 0.9) return { text: "Cheaper than last month", tone: "good", act: "Open", tab: "today" };
  return c.spend ? { text: "On track", tone: "good", act: "Open", tab: "today" } : { text: "Nothing running", tone: "plain", act: "Open", tab: "today" };
}
export function Clients({ open }: { open: (account: string, tab: string) => void }) {
  const { data, error, loading, reload } = useLoad<Client[]>("/api/ads/clients");
  const [edit, setEdit] = useState("");
  const [val, setVal] = useState("");
  const [err, setErr] = useState("");
  const [part] = useState(() => { const n = new Date(); return n.getDate() / new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate(); });
  const [month] = useState(() => new Date().toLocaleDateString("en-GB", { month: "long" }));
  if (error) return <p className="fx-note bad">{error} <button className="fx-link" onClick={reload}>Try again</button></p>;
  if (loading || !data) return <div className="fx-card h-[calc(420px*var(--k))] animate-pulse" aria-label="Loading every client" />;
  const rows = data.map((c) => ({ c, r: read(c, part) })).sort((a, b) => Number(b.r.tone === "bad") - Number(a.r.tone === "bad") || b.c.spend - a.c.spend);
  const need = rows.filter((x) => x.r.tone === "bad");
  const totals = [...data.reduce((m, c) => { const t = m.get(c.currency) ?? { spend: 0, plan: 0, results: 0 }; t.spend += c.spend; t.plan += c.monthly ?? 0; t.results += c.results; return m.set(c.currency, t); }, new Map<string, { spend: number; plan: number; results: number }>())].filter(([, t]) => t.spend || t.plan).sort((a, b) => b[1].spend - a[1].spend);
  const main = totals[0];
  async function save(id: string) { setErr(""); try { await api("/api/ads/clients", { body: { account: id, monthly: Number(val.replace(/[^\d.]/g, "")) || 0 } }); setEdit(""); reload(); } catch (e) { setErr((e as Error).message); } }
  return (
    <div className="grid gap-5">
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr_1fr]">
        <section className="fx-dark p-7"><h2>{need.length ? `${need.length} ${need.length === 1 ? "client needs" : "clients need"} you` : "Every client is fine"}</h2><p className="mt-2" style={{ color: "#D0D0D0" }}>{need.length ? "Everyone else is inside the limits you set." : "Nobody is over budget, rejected or paying more than last month."}</p>{need[0] && <button type="button" className="fx-btn mt-5" onClick={() => open(need[0].c.id, need[0].r.tab)}>Start with {need[0].c.name.slice(0, 24)}</button>}</section>
        <section className="fx-card p-7"><p className="fx-g">Spent in {month}</p><p className="fx-m mt-1 text-[calc(28px*var(--f))]">{main ? cash(main[1].spend, main[0]) : "Nothing yet"}</p><p className="fx-s fx-g mt-1">{main?.[1].plan ? `of ${cash(main[1].plan, main[0])} agreed. ` : "Add each client’s monthly budget below. "}{totals.slice(1).map(([k, t]) => cash(t.spend, k)).join(", ")}</p></section>
        <section className="fx-card p-7"><p className="fx-g">What it brought</p><p className="fx-m mt-1 text-[calc(28px*var(--f))]">{data.reduce((s, c) => s + c.results, 0).toLocaleString()}</p><p className="fx-s fx-g mt-1">chats, leads and sales from ads only</p></section>
      </div>
      <section className="fx-card p-6 sm:p-7"><div className="fx-row fx-wrap mb-3"><h2>By client</h2><span className="fx-sp" /><span className="fx-row fx-s fx-g" style={{ gap: 8 }}><span className="h-4 w-[3px] rounded bg-[#FFD700]" />Where spending should be today</span></div>{err && <p className="fx-note bad mb-3">{err}</p>}
        {rows.map(({ c, r }) => <div key={c.id} className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-t border-[#E3E3E3] py-4 xl:grid-cols-[30px_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,.8fr)_minmax(0,1fr)_104px]">
          <span className="fx-av" style={{ borderRadius: 11 }}>{c.name[0]?.toUpperCase()}</span><p className="fx-b truncate" title={c.name}>{c.name}</p>
          <div className="order-last col-span-3 xl:order-none xl:col-span-1">{edit === c.id ? <form className="fx-row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void save(c.id); }}><input autoFocus className="fx-in" style={{ padding: "calc(8px*var(--k)) calc(12px*var(--k))" }} inputMode="decimal" value={val} aria-label={`Monthly budget for ${c.name}`} placeholder="Monthly budget" onChange={(e) => setVal(e.target.value)} /><button className="fx-btn sm">Save</button></form>
            : <><div className="fx-row fx-s mb-1.5"><span className="fx-b">{cash(c.spend, c.currency)}</span><span className="fx-sp" /><button type="button" className="fx-g underline underline-offset-2" onClick={() => { setEdit(c.id); setVal(c.monthly ? String(c.monthly) : ""); }}>{c.monthly ? `of ${cash(c.monthly, c.currency)}` : "Set the budget"}</button></div>{c.monthly ? <div className="fx-bar"><i style={{ width: `${Math.min(100, (c.spend / c.monthly) * 100)}%`, background: r.tone === "bad" && c.spend > c.monthly * part ? "#B8440F" : undefined }} /><u style={{ left: `${part * 100}%` }} /></div> : <div className="fx-bar" />}</>}</div>
          <p className="fx-m hidden text-[calc(17px*var(--f))] xl:block">{c.costEach ? `${cash(c.costEach, c.currency)} each` : <span className="fx-s fx-g" style={{ fontFamily: "var(--font-poppins)", fontWeight: 400 }}>No results</span>}</p>
          <p className="fx-s col-start-2 row-start-2 xl:col-auto xl:row-auto" style={{ color: r.tone === "bad" ? "#9A2D00" : r.tone === "good" ? "#0A5B2D" : "#5E5E5E", fontWeight: 500 }}>{r.text}</p>
          <button type="button" className={`fx-btn sm ${r.tone === "bad" ? "" : "w"}`} onClick={() => open(c.id, r.tab)}>{r.act}</button></div>)}
      </section>
      <p className="fx-s fx-g">Facebook and Instagram ads only. Results are messages, leads or purchases, whichever the ads bring first.</p>
    </div>
  );
}

/* ---------- competitors ---------- */
type Rival = { id: string; name: string; website: string; country: string; checkedAt: string | null };
type Idea = { id: string; rivalId: string | null; network: string; brand: string; url: string; hook: string; offer: string; kind: string; lesson: string; runningSince: string | null };
const COUNTRIES = [["NG", "Nigeria"], ["GH", "Ghana"], ["KE", "Kenya"], ["ZA", "South Africa"], ["GB", "United Kingdom"], ["US", "United States"], ["CA", "Canada"], ["AE", "UAE"], ["ALL", "Everywhere"]] as const;
const domain = (s: string) => s.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
const libraries = (r: Pick<Rival, "name" | "website" | "country">): [Network | "linkedin", string, string][] => [
  ["meta", "Facebook and Instagram", `https://www.facebook.com/ads/library/?${new URLSearchParams({ active_status: "active", ad_type: "all", country: r.country, q: r.name, search_type: "keyword_unordered", media_type: "all" })}`],
  ["google", "Google", r.website ? `https://adstransparency.google.com/?${new URLSearchParams({ region: r.country === "ALL" ? "anywhere" : r.country, domain: domain(r.website) })}` : `https://adstransparency.google.com/?region=${r.country === "ALL" ? "anywhere" : r.country}`],
  ["tiktok", "TikTok top ads", "https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en"],
  ["linkedin", "LinkedIn", `https://www.linkedin.com/ad-library/search?${new URLSearchParams({ accountOwner: r.name })}`],
];
const KINDS = ["Video", "Picture", "Carousel", "Someone talking", "Customer story", "Offer"];
export function Rivals({ account, client }: { account: string; client: string }) {
  const { data, error, reload } = useLoad<{ rivals: Rival[]; ideas: Idea[] }>(`/api/ads/rivals?account=${account}`);
  const [now] = useState(() => Date.now());
  const [f, setF] = useState({ name: "", website: "", country: "NG" });
  const [word, setWord] = useState("");
  const blank = { brand: "", rivalId: "", network: "meta", url: "", hook: "", offer: "", kind: "", lesson: "", runningSince: "" };
  const [idea, setIdea] = useState<typeof blank | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const days = (d: string | null) => (d ? Math.max(0, Math.floor((now - Date.parse(d)) / 86_400_000)) : null);
  async function send(body: Record<string, unknown>, done: () => void) { setBusy(true); setErr(""); try { await api("/api/ads/rivals", { body: { account, ...body } }); done(); reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }
  async function drop(what: string, id: string, name: string) { if (!window.confirm(`Remove “${name}”?`)) return; try { await api(`/api/ads/rivals?what=${what}&id=${id}`, { method: "DELETE" }); reload(); } catch (e) { setErr((e as Error).message); } }
  const go = (r: Rival | null, url: string) => { window.open(url, "_blank", "noopener"); if (r) void api("/api/ads/rivals", { body: { what: "checked", id: r.id } }).then(reload).catch(() => 0); };
  return (
    <div className="grid gap-7">
      <section className="fx-dark p-7 sm:p-9"><h2>See what anyone in the market is running right now</h2><p className="mt-2 max-w-2xl" style={{ color: "#D0D0D0" }}>Type a brand, a product or the words people use. Facebook’s own public library opens with every ad that is live.</p>
        <form className="fx-row fx-wrap mt-5" onSubmit={(e) => { e.preventDefault(); if (word.trim()) go(null, libraries({ name: word.trim(), website: "", country: f.country })[0][2]); }}><input className="fx-in" style={{ flex: "1 1 260px", width: "auto" }} value={word} onChange={(e) => setWord(e.target.value)} placeholder="vitamin c serum, or a brand name" aria-label="Brand or words to search" /><select className="fx-in" style={{ width: "calc(190px*var(--k))" }} value={f.country} aria-label="Country" onChange={(e) => setF({ ...f, country: e.target.value })}>{COUNTRIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select><button className="fx-btn" disabled={!word.trim()}>Open the ad library</button></form></section>
      {(err || error) && <p className="fx-note bad">{err || error}</p>}
      <section><div className="fx-row fx-wrap mb-3"><h2>Brands we watch for {client}</h2></div>
        <div className="grid gap-3">{data?.rivals.map((r) => <article key={r.id} className="fx-card flex flex-wrap items-center gap-3 p-5"><div className="min-w-[calc(170px*var(--k))] flex-1"><p className="fx-b text-[calc(17px*var(--f))]">{r.name}</p><p className="fx-s fx-g">{r.checkedAt ? (days(r.checkedAt) ? `Looked at ${days(r.checkedAt)} days ago` : "Looked at today") : "Not looked at yet"}{days(r.checkedAt) !== null && days(r.checkedAt)! >= 7 ? ", time for another look" : ""}</p></div>{libraries(r).map(([n, t, url]) => <button key={n} type="button" className="fx-pill soft" onClick={() => go(r, url)}><Logo id={n === "linkedin" ? "linkedin" : ICON[n]} size={19} />{t}</button>)}<button type="button" className="fx-btn sm" onClick={() => setIdea({ ...blank, brand: r.name, rivalId: r.id })}>Save an ad</button><button type="button" className="fx-link fx-s" onClick={() => drop("rival", r.id, r.name)}>Remove</button></article>)}
          <form className="fx-card fx-row fx-wrap p-5" onSubmit={(e) => { e.preventDefault(); void send({ what: "rival", ...f }, () => setF({ ...f, name: "", website: "" })); }}><input className="fx-in" style={{ flex: "1 1 180px", width: "auto" }} value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Competitor’s name on Facebook" aria-label="Competitor name" /><input className="fx-in" style={{ flex: "1 1 180px", width: "auto" }} value={f.website} maxLength={200} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="Their website, for Google ads" aria-label="Competitor website" /><button className="fx-btn k" disabled={busy || f.name.trim().length < 2}>Watch this brand</button></form></div></section>
      <section><div className="fx-row fx-wrap mb-1.5"><h2>Ads worth learning from</h2><span className="fx-sp" /><button type="button" className="fx-btn w sm" onClick={() => setIdea(blank)}>Save an ad you saw</button></div><p className="fx-g mb-4">An ad that has run for a month or more is usually making money. Those come first. Learn the thinking, never copy the ad.</p>
        {data && !data.ideas.length && <div className="fx-card p-8 text-center"><p className="fx-b">Nothing saved yet</p><p className="fx-g mt-1">Open a brand above, find the ad that has run the longest, and save what it says.</p></div>}
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{data?.ideas.map((i) => { const n = days(i.runningSince); return <article key={i.id} className="fx-card flex flex-col gap-3 p-6"><div className="fx-row"><Logo id={i.network === "linkedin" ? "linkedin" : ICON[i.network as Network] ?? "facebook"} size={20} /><span className="fx-b fx-sp truncate">{i.brand || "An ad we saw"}</span>{n !== null && <span className={`fx-chip ${n >= 30 ? "y" : ""}`}>{n} days running</span>}</div><p className="fx-m text-[calc(19px*var(--f))]">“{i.hook}”</p>{i.offer && <p><span className="fx-g fx-s">The offer</span><br />{i.offer}</p>}{i.lesson && <p><span className="fx-g fx-s">Why it works</span><br />{i.lesson}</p>}<span className="fx-sp" /><div className="fx-row fx-wrap"><Link className="fx-btn sm" href={`/ads/new?idea=${encodeURIComponent(`“${i.hook}”${i.lesson ? `. ${i.lesson}` : ""}`.slice(0, 380))}`}>Make our version</Link>{/^https?:\/\//.test(i.url) && <a className="fx-link fx-s" href={i.url} target="_blank" rel="noreferrer">See it</a>}<span className="fx-sp" /><button type="button" className="fx-link fx-s" onClick={() => drop("idea", i.id, i.brand || i.hook)}>Remove</button></div></article>; })}</div></section>
      {idea && <div className="fixed inset-0 z-[80] overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Save an ad"><form className="fx fx-card mx-auto my-6 grid w-full max-w-xl gap-4 p-7" onSubmit={(e) => { e.preventDefault(); void send({ what: "idea", ...idea, rivalId: idea.rivalId || null }, () => setIdea(null)); }}><h2>Save this ad</h2>
        {err && <p className="fx-note bad">{err}</p>}
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Brand"><input className="fx-in" value={idea.brand} onChange={(e) => setIdea({ ...idea, brand: e.target.value })} /></Field><Field label="Where you saw it"><select className="fx-in" value={idea.network} onChange={(e) => setIdea({ ...idea, network: e.target.value })}><option value="meta">Facebook or Instagram</option><option value="google">Google or YouTube</option><option value="tiktok">TikTok</option><option value="snapchat">Snapchat</option><option value="pinterest">Pinterest</option><option value="linkedin">LinkedIn</option></select></Field></div>
        <Field label="The first words, or the first line on screen"><textarea className="fx-in" rows={2} maxLength={400} required value={idea.hook} onChange={(e) => setIdea({ ...idea, hook: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="What they offer"><input className="fx-in" maxLength={300} value={idea.offer} onChange={(e) => setIdea({ ...idea, offer: e.target.value })} placeholder="Free delivery this week" /></Field><Field label="Started running on"><input className="fx-in" type="date" value={idea.runningSince} onChange={(e) => setIdea({ ...idea, runningSince: e.target.value })} /></Field></div>
        <div className="flex flex-wrap gap-2">{KINDS.map((k) => <button key={k} type="button" className="fx-pill soft" aria-pressed={idea.kind === k} onClick={() => setIdea({ ...idea, kind: idea.kind === k ? "" : k })}>{k}</button>)}</div>
        <Field label="Why you think it works"><textarea className="fx-in" rows={2} maxLength={600} value={idea.lesson} onChange={(e) => setIdea({ ...idea, lesson: e.target.value })} placeholder="She shows the problem before she says the price" /></Field>
        <Field label="Link to the ad"><input className="fx-in" value={idea.url} onChange={(e) => setIdea({ ...idea, url: e.target.value })} placeholder="https://" /></Field>
        <div className="fx-row"><button className="fx-btn" disabled={busy}>{busy ? "Saving…" : "Save it"}</button><button type="button" className="fx-btn t" onClick={() => setIdea(null)}>Close</button></div></form></div>}
    </div>
  );
}

/* ---------- profit calculator ---------- */
const SAMPLE = { price: "25000", cost: "14000", again: "1", close: "20", monthly: "100000" };
export function Numbers({ account, currency }: { account: string; currency: string }) {
  const past = useLoad<{ mainLabel: string; accountCpr: number | null }>(account ? `/api/ads/formats?adAccountId=${account}` : null);
  const [v, setV] = useState({ price: "", cost: "", again: "", close: "", monthly: "" });
  const num = (k: keyof typeof v) => Number((v[k] || SAMPLE[k]).replace(/[^\d.]/g, "")) || 0;
  const example = !v.price && !v.cost;
  const price = num("price"), cost = num("cost"), again = Math.max(1, num("again")), close = Math.min(100, Math.max(1, num("close"))) / 100;
  const profit = (price - cost) * again, chat = profit * close, aim = chat / 2, cpr = past.data?.accountCpr ?? null;
  const people = num("monthly") / (cpr ?? aim), sales = Math.round(people * close);
  const ask = (k: keyof typeof v, label: string, unit?: string) => <label className="fx-row border-t border-[#E3E3E3] py-2.5 first:border-0"><span className="fx-sp">{label}</span><span className="flex w-[150px] items-center gap-1 rounded-lg bg-[#F2F2F2] px-3 py-1.5 focus-within:shadow-[0_0_0_2px_#000]">{!unit && <span className="fx-g">{currency === "NGN" ? "₦" : currency}</span>}<input className="w-full min-w-0 bg-transparent text-right font-semibold outline-none placeholder:font-normal placeholder:text-[#8A8A8A]" inputMode="decimal" value={v[k]} placeholder={Number(SAMPLE[k]).toLocaleString()} onChange={(e) => { const n = e.target.value.replace(/[^\d.]/g, ""); setV({ ...v, [k]: n.includes(".") || !n ? n : Number(n).toLocaleString("en-NG") }); }} />{unit && <span className="fx-g fx-s whitespace-nowrap">{unit}</span>}</span></label>;
  const parts = [["To make it", cost * again, "#4A4A4A", "#fff"], ["For ads", profit / 2, "#FFD700", "#000"], ["Left as profit", profit / 2, "#fff", "#000"]] as const;
  return (
    <section className="fx-card grid max-w-[940px] overflow-hidden md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="p-6"><h2 className="mb-3">Ask the client</h2>{ask("price", "One sale brings in")}{ask("cost", "It costs them")}{ask("again", "A customer buys", "times a year")}{ask("close", "Of 100 who message", "buy")}{ask("monthly", "To spend a month")}</div>
      <div className="grid content-start gap-5 bg-black p-6 text-white">
        {profit <= 0 ? <><h2>They lose money on every sale</h2><p style={{ color: "#CFCFCF" }}>Ads would only make that bigger. Talk about the price first.</p></> : <>
          <div><p style={{ color: "#CFCFCF" }}>{example ? "Example. " : ""}Aim to pay this for each person who messages</p><p className="fx-m mt-1 text-[calc(42px*var(--f))] text-[#FFD700]">{cash(aim, currency)}</p><p className="fx-s" style={{ color: "#CFCFCF" }}>Above {cash(chat, currency)}, every sale loses money.</p></div>
          <div><p className="fx-s mb-2" style={{ color: "#CFCFCF" }}>Where {cash(price * again, currency)} from one customer goes</p><div className="flex gap-0.5 overflow-hidden rounded-lg">{parts.map(([t, n, bg, c]) => <span key={t} className="min-w-[72px] px-2.5 py-2" style={{ flex: Math.max(1, n), background: bg, color: c }}><span className="block whitespace-nowrap text-[12px]">{t}</span><b>{cash(n, currency)}</b></span>)}</div></div>
          <p>{cash(num("monthly"), currency)} a month is about {Math.round(people).toLocaleString()} people and {sales.toLocaleString()} sales{cpr ? ", going by what this account pays now." : ", if the ads reach that price."}</p>
          {cpr && !example ? <p className="rounded-xl bg-white p-3.5 text-black">{cpr <= aim ? `This account pays ${cash(cpr, currency)} now. That leaves good profit.` : cpr <= chat ? `This account pays ${cash(cpr, currency)} now. It works, but the profit is thin.` : `This account pays ${cash(cpr, currency)} now, which is too much for this product. Fix the ad or the offer before adding money.`}</p> : null}</>}
      </div>
    </section>
  );
}

/* ---------- saved ads ---------- */
type PlanRow = { id: string; network: Network; name: string; status: string; updatedAt: string; budget: number; mediaUrl: string | null; kind: string | null };
export function Plans() {
  const { data, error, loading, reload } = useLoad<PlanRow[]>("/api/ads/plans");
  const [err, setErr] = useState("");
  async function drop(p: PlanRow) { if (!window.confirm(`Delete the draft “${p.name}”?`)) return; try { await api(`/api/ads/plans?id=${p.id}`, { method: "DELETE" }); reload(); } catch (e) { setErr((e as Error).message); } }
  if (loading) return <div className="fx-card h-[calc(260px*var(--k))] animate-pulse" aria-label="Loading" />;
  return <div>{(err || error) && <p className="fx-note bad mb-4">{err || error}</p>}{data && !data.length ? <div className="fx-card p-10 text-center"><h2>No ads here yet</h2><p className="fx-g mt-2">Every ad you plan, on any network, is kept here.</p><Link href="/ads/new" className="fx-btn mt-5">Create an ad</Link></div>
    : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data?.map((p) => <article key={p.id} className="fx-card overflow-hidden"><Link href={`/ads/new?id=${p.id}`} className="block h-[calc(170px*var(--k))] bg-[#E6E6E6]">{p.mediaUrl ? p.kind === "video" ? <video src={p.mediaUrl} muted preload="metadata" className="h-full w-full object-cover" /> : <img src={p.mediaUrl} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center"><Logo id={ICON[p.network]} size={44} /></span>}</Link><div className="p-5"><p className="fx-b truncate" title={p.name}>{p.name}</p><p className="fx-row fx-s fx-g mt-1" style={{ gap: 7 }}><Logo id={ICON[p.network]} size={17} />{NETWORK_NAMES[p.network]}</p><div className="fx-row mt-4"><span className={`fx-chip ${p.status === "on" ? "y" : ""}`}>{{ draft: "Draft", creating: "Building", created: "Built, off", on: "On" }[p.status]}</span><span className="fx-sp" />{p.status === "draft" && <button type="button" className="fx-link fx-s" onClick={() => drop(p)}>Delete</button>}<Link className="fx-link fx-s" href={`/ads/new?id=${p.id}`}>Open</Link></div></div></article>)}</div>}</div>;
}

/* ---------- audiences and tracking ---------- */
type People = { audiences: { id: string; name: string; kind: string; size: number | null; ready: boolean }[]; pixels: { id: string; name: string; lastSeen: string | null }[] };
type Page = { id: string; name: string; instagramId: string | null; instagram: string | null };
export function Audiences({ account }: { account: string }) {
  const { data, error, loading, reload } = useLoad<People>(`/api/ads/audiences?account=${account}`);
  const pages = useLoad<Page[]>("/api/ads/pages");
  const [kind, setKind] = useState<"instagram" | "page" | "lookalike">("instagram");
  const [src, setSrc] = useState("");
  const [days, setDays] = useState(365);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const sources: [string, string][] = kind === "lookalike" ? (data?.audiences ?? []).filter((a) => a.kind !== "People like them").map((a) => [a.id, a.name]) : (pages.data ?? []).flatMap((p): [string, string][] => (kind === "page" ? [[p.id, p.name]] : p.instagramId ? [[p.instagramId, `@${p.instagram ?? p.name}`]] : []));
  async function make() {
    const from = sources.find((x) => x[0] === src); if (!from) return;
    setBusy(true); setMsg(null);
    try { await api("/api/ads/audiences", { body: { account, kind, sourceId: src, days, name: kind === "lookalike" ? `People like: ${from[1]}`.slice(0, 100) : `Engaged with ${from[1]}, ${days} days`.slice(0, 100) } }); setMsg({ ok: true, text: "Made. Meta fills it over the next few hours." }); reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  }
  return <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <section className="fx-card grid gap-5 p-7"><div><h2>Speak to people who already know them</h2><p className="fx-g mt-1.5">These people usually cost the least to win. Then find more people like them.</p></div>
      <div className="grid gap-2.5"><Choice on={kind === "instagram"} onClick={() => { setKind("instagram"); setSrc(""); }} title="People who engaged on Instagram" text="Visited, liked, commented, saved or messaged" /><Choice on={kind === "page"} onClick={() => { setKind("page"); setSrc(""); }} title="People who engaged on Facebook" text="Anyone who did something with the Page" /><Choice on={kind === "lookalike"} onClick={() => { setKind("lookalike"); setSrc(""); }} title="New people like a list you have" text="In Nigeria, the closest 1 in 100" /></div>
      <Field label={kind === "lookalike" ? "Like which list?" : "Which account?"}><select className="fx-in" value={src} onChange={(e) => setSrc(e.target.value)}><option value="">{pages.loading ? "Loading…" : sources.length ? "Choose one" : "Nothing to choose from yet"}</option>{sources.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></Field>
      {kind !== "lookalike" && <div className="flex flex-wrap gap-2">{[30, 90, 180, 365].map((d) => <button key={d} type="button" className="fx-pill soft" aria-pressed={days === d} onClick={() => setDays(d)}>{d === 365 ? "The last year" : `${d} days`}</button>)}</div>}
      {msg && <p className={`fx-note ${msg.ok ? "ok" : "bad"}`} role="status">{msg.text}</p>}<button type="button" className="fx-btn justify-self-start" disabled={!src || busy} onClick={make}>{busy ? "Making it…" : "Make this list"}</button></section>
    <section className="fx-card p-7"><h2 className="mb-3">Lists on this account</h2>{loading && <p className="fx-g">Loading…</p>}{error && <p className="fx-note bad">{error}</p>}{data && !data.audiences.length && <p className="fx-g">None yet. Make the first one.</p>}{data?.audiences.map((a) => <div key={a.id} className="fx-st"><div className="fx-sp"><p className="fx-b truncate" title={a.name}>{a.name}</p><p className="fx-s fx-g">{a.kind}{a.size ? `, about ${a.size.toLocaleString()} people` : ""}</p></div><span className="fx-s fx-g">{a.ready ? "Ready" : "Filling up"}</span></div>)}<p className="fx-s fx-g mt-4">Use them when you create an ad, in Detailed, under “Who sees it”.</p></section>
  </div>;
}
export function Tracking({ account }: { account: string }) {
  const { data, error, loading } = useLoad<People>(`/api/ads/audiences?account=${account}`);
  const [now] = useState(() => Date.now());
  const state = (x: string | null) => { const d = x ? (now - Date.parse(x)) / 86_400_000 : null; return d === null ? { ok: false, text: "It has never heard from the website" } : d < 2 ? { ok: true, text: "Hearing from the website" } : { ok: false, text: `Last heard from the website ${Math.round(d)} days ago` }; };
  return <section className="fx-card max-w-3xl p-7"><h2>Can Meta see what people do on the website?</h2><p className="fx-g mb-4 mt-1.5">Without this, we cannot tell which ad brought a sale, and Meta cannot find more buyers.</p>{loading && <p className="fx-g">Checking…</p>}{error && <p className="fx-note bad">{error}</p>}
    {data && !data.pixels.length && <p className="fx-note">No tracking is set up on this ad account. Create a dataset in Meta’s Events Manager, then put its code on the client’s website.</p>}
    {data?.pixels.map((x) => { const s = state(x.lastSeen); return <div key={x.id} className="fx-st"><Tick ok={s.ok} /><div className="fx-sp"><p className="fx-b">{x.name}</p><p className="fx-s fx-g">{s.text}</p></div><a className="fx-link fx-s" target="_blank" rel="noreferrer" href={`https://business.facebook.com/events_manager2/list/dataset/${x.id}/overview`}>Open in Meta</a></div>; })}</section>;
}
