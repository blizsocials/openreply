"use client";

/**
 * Competitor watch: each client beside the accounts they are up against, what
 * is beating those accounts' own usual this month, and what to do about it.
 */

import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { ago, Btn, clock, field, formatIcon, Icon, own, Say, send, short, Spin, Switcher, useFast, Window, Face } from "@/components/studio/kit";
import { Who, useWho } from "@/components/studio/who";
import type { RivalPost, Side } from "@/lib/growth/rivals";

type Where = "ng" | "world";
const PLACES: [Where, string][] = [["ng", "In Nigeria"], ["world", "Around the world"]];
type Rival = { id: string; client: string | null; username: string; name: string; where: Where; picture: string | null; lastPost: string | null; seen: string | null; problem: "later" | "gone" | null; why: string; side: Side; trend: number[]; posts: RivalPost[] };
type Board = { rivals: Rival[]; us: { id: string; username: string; side: Side }[]; aiReady: boolean };
type Read = { winning: string[]; open: string[]; moves: { do: string; because: string }[] };
type Found = { username: string; name: string; picture: string | null; followers: number; likes: number; bio: string; why: string; where: Where };
type Opening = { id: string; line: string; show: string; why: string };
type Note = { bad?: boolean; text: string } | null;
const WEEK = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const err = (e: unknown) => (e instanceof Error ? e.message : "That did not work. Try again.");
const seenOn = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

export default function Page() {
  const who = useWho(), { me } = who, id = me?.id ?? "", label = me?.label ?? "";
  const url = id ? `/api/competitors?client=${id}` : null, { data, error, reload } = useFast<Board>(url);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<Note>(null);
  const [open, setOpen] = useState<Rival | null>(null);
  const [finding, setFinding] = useState(false);
  const [kind, setKind] = useState<"all" | "Reel" | "Carousel" | "Photo">("all");
  const [ours, setOurs] = useState<{ post: RivalPost; opening: Opening } | null>(null);
  const [now] = useState(() => Date.now());
  const closeOpen = useCallback(() => setOpen(null), []), closeOurs = useCallback(() => setOurs(null), []), closeFind = useCallback(() => setFinding(false), []);
  const mine = (data?.rivals ?? []).filter((r) => r.client === id), loose = (data?.rivals ?? []).filter((r) => !r.client), us = data?.us.find((u) => u.id === id);
  const posts = mine.flatMap((r) => r.posts).filter((p) => kind === "all" || p.kind === kind).sort((a, b) => (b.times ?? 0) - (a.times ?? 0)).slice(0, 12), stale = mine.filter((r) => r.problem === "later" && r.seen), fresh = mine.filter((r) => !r.seen);
  const run = async (tag: string, job: () => Promise<void>) => { setBusy(tag); setSay(null); try { await job(); } catch (e) { setSay({ bad: true, text: err(e) }); } finally { setBusy(""); } };
  const add = (u: string) => run(`add:${u}`, async () => { await send("/api/competitors", { action: "add", username: u, client: id }); setName(""); reload(); });
  const again = () => run("again", async () => { const bad: string[] = []; for (const r of mine) await send("/api/competitors", { action: "refresh", id: r.id }).catch((e) => bad.push(err(e))); reload(); setSay(bad.length === mine.length && bad[0] ? { bad: true, text: bad[0] } : { text: "Checked. These are today's numbers." }); });
  const make = (p: RivalPost) => run(`o:${p.id}`, async () => { const r = await send<{ opening: Opening }>("/api/competitors", { action: "ours", client: id, post: p }); setOurs({ post: p, opening: r.opening }); });

  return <div className="grid gap-5">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3"><h1 className="mr-auto text-[26px] font-semibold leading-tight tracking-[-.02em]">Who {label || "this client"} is up against</h1><Who {...who} /></div>
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void add(name); }}><input value={name} onChange={(e) => setName(e.target.value)} aria-label="Competitor's Instagram" placeholder="Their Instagram, like @chowdeck" className={`${field} h-11 min-w-[220px] flex-1 !py-0`} /><Btn type="submit" busy={busy.startsWith("add:") && "Looking"} disabled={!!busy || !name.trim()}>Watch them</Btn><Btn skin="yellow" disabled={!!busy || !data} onClick={() => setFinding(true)}>Find competitors for us</Btn></form>
    {say && <Say say={say} onClose={() => setSay(null)} />}
    {error && !data && <Say say={{ bad: true, text: error }} />}
    {stale.length > 0 && <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#FFF8DC] px-4 py-3 text-[14px]"><span className="min-w-[240px] flex-1">{stale.length === mine.length ? "These numbers" : `The numbers for ${stale.map((r) => `@${r.username}`).join(", ")}`} are from {seenOn(stale[0].seen ?? "")}. Instagram could not be asked since. It is tried again every few hours.</span><Btn size="sm" busy={busy === "again" && "Checking"} disabled={!!busy} onClick={() => void again()}>Check now</Btn></div>}
    {fresh.length > 0 && <p className="rounded-xl bg-[#F0F0F0] px-4 py-3 text-[14px]">{fresh.map((r) => `@${r.username}`).join(", ")} {fresh.length === 1 ? "is" : "are"} saved. Instagram is busy, so the numbers will come in by themselves in a few hours.</p>}
    {!data && !error && <div className="grid gap-4"><span className="h-[220px] animate-pulse rounded-[20px] bg-[#EDEDED]" /><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <span key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-[#EDEDED]" />)}</div></div>}

    {data && !mine.length && <section className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><h2 className="text-[20px] font-semibold">Nobody watched for {label} yet</h2><p className="mx-auto mt-1.5 max-w-[50ch] text-[14.5px] leading-relaxed text-[#555]">Add one above, or let us suggest some. Every suggestion is checked on Instagram first, so you only see accounts that exist and are posting.</p></section>}
    {mine.length > 0 && <>
      <Versus us={us} mine={mine} label={label} onOpen={setOpen} />
      <Meaning key={id} client={id} label={label} ready={!!data?.aiReady} />
      <section><div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-3"><div className="mr-auto"><h2 className="text-[20px] font-semibold tracking-[-.01em]">What is working for them now</h2><p className="mt-0.5 text-[14px] text-[#555]">Posts from the last 45 days that beat that account&apos;s own usual likes.</p></div><Switcher label="Kind of post" items={[["all", "All"], ["Reel", "Reels"], ["Carousel", "Carousels"], ["Photo", "Photos"]] as const} value={kind} onChange={setKind} /></div>
        {!posts.length ? <p className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-10 text-center text-[14.5px] text-[#555]">Nothing has clearly beaten their usual lately.</p> : <ul className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 xl:grid-cols-4">{posts.map((p) => <Hit key={p.id} p={p} now={now} busy={busy} onMake={() => void make(p)} />)}</ul>}</section>
    </>}
    {loose.length > 0 && <section className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6"><h2 className="text-[16px] font-semibold">Watched, but for nobody yet</h2><p className="mt-0.5 text-[14px] text-[#555]">Give each one to the client it belongs to, so the studio can learn from it.</p><ul className="mt-3 divide-y divide-[#EEE]">{loose.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-3 py-3"><Face src={r.picture} name={r.username} size={38} /><span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-semibold">@{r.username}</b><span className="block truncate text-[13px] text-[#666]">{r.side.followers ? `${short(r.side.followers)} followers` : r.name}</span></span><select aria-label={`Client for @${r.username}`} value="" disabled={!!busy} onChange={(e) => { const to = e.target.value; void run(`a:${r.id}`, async () => { await send("/api/competitors", { action: "assign", id: r.id, client: to }); reload(); setSay({ text: `@${r.username} is now watched for ${who.clients.find((c) => c.id === to)?.label}.` }); }); }} className="h-10 rounded-xl border border-[#D6D6D6] bg-white px-3 text-[13.5px] font-medium"><option value="">Choose a client</option>{who.clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></li>)}</ul></section>}
    {open && <Detail r={open} now={now} onClose={closeOpen} busy={busy} onMake={(p) => void make(p)} onRemove={() => { if (window.confirm(`Stop watching @${open.username}? Its history is removed.`)) void run("rm", async () => { const r = await fetch(`/api/competitors?id=${open.id}`, { method: "DELETE" }).then((x) => x.json()); if (!r.success) throw new Error(r.error); setOpen(null); reload(); }); }} />}
    {finding && <Find client={id} label={label} onClose={closeFind} onAdded={reload} />}
    {ours && <Window title={`The same idea, for ${label}`} sub={`What worked for @${ours.post.who}, in your client's world.`} onClose={closeOurs} foot={<><Btn onClick={closeOurs}>Keep it for later</Btn><Link href={`/production?client=${id}`} className="inline-flex h-11 items-center rounded-xl bg-[#FFD701] px-4 text-[14px] font-semibold">Use it</Link></>}><p className="text-[13.5px] text-[#666]">They opened with</p><p className="mt-0.5 text-[14.5px] leading-relaxed text-[#444]">{ours.post.opening}</p><p className="mt-5 text-[25px] font-semibold leading-[1.18] tracking-[-.02em]">{ours.opening.line}</p>{ours.opening.show && <p className="mt-3 text-[14.5px] leading-relaxed"><span className="text-[#666]">First second:</span> {ours.opening.show}</p>}<p className="mt-2 text-[14.5px] leading-relaxed text-[#555]">{ours.opening.why}</p><p className="mt-4 text-[13.5px] text-[#666]">It is saved with {own(label)} openings.</p></Window>}
  </div>;
}

/** The comparison, one question at a time, with the client always first. */
function Versus({ us, mine, label, onOpen }: { us?: Board["us"][number]; mine: Rival[]; label: string; onOpen: (r: Rival) => void }) {
  const COL: [string, string, (s: Side) => number | null, (n: number) => string][] = [
    ["Likes for every 1,000 followers", "the fair comparison", (s) => s.perThousand, String],
    ["Followers", "", (s) => s.followers, short],
    ["Growth", "last month", (s) => s.grew, (n) => `${n > 0 ? "+" : ""}${n.toLocaleString("en-NG")}`],
    ["Posts a week", "", (s) => s.perWeek, String],
    ["Likes on a usual post", "", (s) => s.likes, short],
  ];
  const rows = [...(us ? [{ key: "us", r: null as Rival | null, name: label, sub: "Your client", picture: null as string | null, side: us.side }] : []), ...PLACES.flatMap(([w]) => mine.filter((r) => r.where === w)).map((r) => ({ key: r.id, r, name: `@${r.username}`, sub: r.problem === "gone" ? "No longer public" : r.side.best ? `${r.side.best.kind}s do best for them` : r.name, picture: r.picture, side: r.side }))];
  const mixed = new Set(mine.map((r) => r.where)).size > 1;
  const fair = [...rows].filter((x) => x.side.perThousand !== null).sort((a, b) => b.side.perThousand! - a.side.perThousand!), place = fair.findIndex((x) => x.key === "us");
  const head = place < 0 ? `${mine.length} ${mine.length === 1 ? "account" : "accounts"} watched` : place === 0 && fair.length > 1 ? `${label} gets the most love for its size` : fair.length > 1 ? `${fair[0].name} gets ${Math.max(1.1, Math.round((fair[0].side.perThousand! / Math.max(0.1, fair[place].side.perThousand!)) * 10) / 10)}x the likes for its size` : "Side by side";
  return <section className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white"><div className="px-5 pb-4 pt-5 sm:px-6 sm:pt-6"><h2 className="text-balance text-[24px] font-semibold leading-tight tracking-[-.02em]">{head}</h2></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[820px] border-collapse text-[14px]"><thead><tr className="border-y border-[#EEE] text-left text-[13px] text-[#666]"><th scope="col" className="sticky left-0 z-10 bg-white py-3 pl-5 pr-3 font-medium sm:pl-6">Account</th>{COL.map(([h, s]) => <th key={h} scope="col" className="px-3 py-3 align-bottom font-medium leading-snug">{h}{s && <span className="block font-normal text-[#888]">{s}</span>}</th>)}</tr></thead>
      <tbody>{rows.map((x, i) => <Fragment key={x.key}>{x.r && mixed && rows[i - 1]?.r?.where !== x.r.where && <tr className="border-b border-[#EEE] bg-[#FAFAFA]"><th colSpan={COL.length + 1} scope="colgroup" className="py-2 pl-5 text-left text-[13px] font-semibold sm:pl-6"><span className="sticky left-5 sm:left-6">{PLACES.find(([w]) => w === x.r!.where)![1]}</span></th></tr>}<tr className={`border-b border-[#EEE] last:border-0 ${x.r ? "hover:bg-[#FAFAFA]" : "bg-[#FFFBE0]"}`}><th scope="row" className={`sticky left-0 z-10 py-3 pl-5 pr-3 text-left font-normal sm:pl-6 ${x.r ? "bg-white" : "bg-[#FFFBE0]"}`}>{x.r ? <button type="button" onClick={() => onOpen(x.r!)} className="group flex items-center gap-3 text-left"><Face src={x.picture} name={x.name} size={36} /><span className="min-w-0"><b className="block max-w-[190px] truncate text-[14.5px] font-semibold group-hover:underline group-hover:underline-offset-4">{x.name}</b><span className="block max-w-[190px] truncate text-[13px] text-[#666]">{x.sub}</span></span></button> : <span className="flex items-center gap-3"><Face src={x.picture} name={x.name} size={36} /><span><b className="block max-w-[190px] truncate text-[14.5px] font-semibold">{x.name}</b><span className="text-[13px] text-[#666]">{x.sub}</span></span></span>}</th>
        {COL.map(([h, , get, show]) => { const v = get(x.side), most = Math.max(...rows.map((y) => Math.abs(get(y.side) ?? 0)), 0.001), top = v !== null && v > 0 && rows.length > 1 && v === Math.max(...rows.map((y) => get(y.side) ?? -Infinity)); return <td key={h} className="px-3 py-3 align-middle">{v === null ? <span className="text-[13px] text-[#888]">{h === "Growth" ? "Building" : "Not shown"}</span> : <><span className={`block tabular-nums ${top ? "font-semibold" : ""}`}>{show(v)}</span><span className="mt-1.5 block h-1.5 w-full max-w-[130px] overflow-hidden rounded-full bg-[#EFEFEF]"><span className={`block h-full rounded-full ${v < 0 ? "bg-[#C0392B]" : x.r ? "bg-[#0E0E0E]" : "bg-[#FFD701]"}`} style={{ width: `${Math.max(2, (Math.abs(v) / most) * 100)}%` }} /></span></>}</td>; })}</tr></Fragment>)}</tbody></table></div></section>;
}

/** What it all means, asked for once and then remembered for the visit. */
function Meaning({ client, label, ready }: { client: string; label: string; ready: boolean }) {
  const KEY = `bliz.read:${client}`;
  const [read, setRead] = useState<Read | null>(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  useEffect(() => { queueMicrotask(() => { try { const k = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { at: number; read: Read } | null; if (k && Date.now() - k.at < 3 * 86_400_000) setRead(k.read); } catch { /* ask again */ } }); }, [KEY]);
  const ask = async () => { setBusy(true); setBad(""); try { const r = await send<Read>("/api/competitors", { action: "read", client }); setRead(r); try { window.localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), read: r })); } catch { /* not remembered */ } } catch (e) { setBad(err(e)); } finally { setBusy(false); } };
  if (!read) return <section className="flex flex-wrap items-center gap-4 rounded-[20px] bg-[#0E0E0E] p-5 text-white sm:p-6"><div className="min-w-[230px] flex-1"><h2 className="text-[18px] font-semibold">So what should {label} do?</h2><p className="mt-1 text-[14.5px] leading-relaxed text-white/75">{bad || (busy ? "Reading everybody's best posts against yours. About half a minute." : "Three moves for this week, and what none of them is talking about.")}</p></div><Btn skin="yellow" busy={busy && "Reading"} disabled={!ready} onClick={() => void ask()}>Tell me</Btn></section>;
  return <section className="grid gap-8 rounded-[20px] bg-[#0E0E0E] p-5 text-white sm:p-7 lg:grid-cols-[1.25fr_1fr]"><div><h2 className="text-[20px] font-semibold">Three moves for {label} this week</h2><ol className="mt-4 grid gap-5">{read.moves.map((m, i) => <li key={m.do} className="grid grid-cols-[34px_1fr]"><b className="text-[22px] font-semibold leading-none text-[#FFD701]">{i + 1}</b><div><p className="text-[15.5px] font-medium leading-snug">{m.do}</p><p className="mt-1 text-[14px] leading-relaxed text-white/70">{m.because}</p></div></li>)}</ol></div>
    <div className="grid content-start gap-6 text-[14px] leading-relaxed"><div><h3 className="text-[15px] font-semibold">What works for them</h3><ul className="mt-2 grid gap-2 text-white/80">{read.winning.map((x) => <li key={x}>{x}</li>)}</ul></div><div><h3 className="text-[15px] font-semibold">What nobody is saying</h3><ul className="mt-2 grid gap-2 text-white/80">{read.open.map((x) => <li key={x}>{x}</li>)}</ul></div><button type="button" disabled={busy} onClick={() => void ask()} className="w-fit text-[13.5px] text-white/70 underline underline-offset-4 hover:text-white">{busy ? "Reading again" : "Read it again"}</button></div></section>;
}

function Hit({ p, now, busy, onMake }: { p: RivalPost; now: number; busy: string; onMake: () => void }) {
  const [bad, setBad] = useState(false), img = p.image && !bad, line = p.opening || "No caption";
  return <li className="flex min-w-0 flex-col"><a href={p.url} target="_blank" rel="noopener noreferrer" className={`group relative flex aspect-[4/5] flex-col overflow-hidden rounded-2xl p-3.5 ${img ? "bg-[#111] text-white" : p.kind === "Reel" ? "bg-[#0E0E0E] text-white" : "border border-[#DCDCDC] bg-white"}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {img && <><img src={p.image!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" /><span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/5 to-black/30" /></>}
    <span className="relative flex items-start justify-between"><b className="rounded-lg bg-[#FFD701] px-2 py-1 text-[14px] font-semibold leading-none text-[#0E0E0E]">{p.times}x</b><Icon n={formatIcon(p.kind)} size={18} /></span><span className={`relative mt-auto line-clamp-4 break-words font-semibold leading-[1.25] ${img ? "text-[14px]" : "text-[16px]"}`}>{line}</span></a>
    <p className="mt-2.5 truncate text-[13px] text-[#555]">@{p.who}, {ago(p.at, now)}</p><p className="text-[13px] text-[#555]">{p.likes !== null ? `${short(p.likes)} likes` : "Likes hidden"}{p.comments ? `, ${short(p.comments)} comments` : ""}</p>
    <Btn size="sm" className="mt-2.5 w-full" busy={busy === `o:${p.id}` && "Working it out"} disabled={!!busy || !p.caption} onClick={onMake}>Make ours</Btn></li>;
}

function Detail({ r, now, onClose, onMake, onRemove, busy }: { r: Rival; now: number; onClose: () => void; onMake: (p: RivalPost) => void; onRemove: () => void; busy: string }) {
  const { data, error } = useFast<{ history: { date: string; followers: number }[]; bio: string; site: string; side: Side; posts: RivalPost[] }>(`/api/competitors?id=${r.id}`);
  const [sort, setSort] = useState<"times" | "likes" | "comments" | "new">("times"), [many, setMany] = useState(9);
  const s = data?.side ?? r.side, list = [...(data?.posts ?? [])].sort((a, b) => (sort === "new" ? b.at.localeCompare(a.at) : sort === "likes" ? (b.likes ?? -1) - (a.likes ?? -1) : sort === "comments" ? b.comments - a.comments : (b.times ?? 0) - (a.times ?? 0))), total = s.kinds.reduce((t, k) => t + k.n, 0);
  return <Window wide title={`@${r.username}`} sub={r.name} onClose={onClose} foot={<><button type="button" onClick={onRemove} className="mr-auto h-11 text-[14px] font-medium text-[#666] underline underline-offset-4 hover:text-[#B3261E]">Stop watching</button><a href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${encodeURIComponent(r.name || r.username)}&search_type=keyword_unordered`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center rounded-xl border border-[#D6D6D6] px-4 text-[14px] font-medium hover:border-[#0E0E0E]">See their adverts</a><a href={`https://instagram.com/${r.username}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center rounded-xl bg-[#0E0E0E] px-4 text-[14px] font-medium text-white">Open Instagram</a></>}>
    {error && !data && <Say say={{ bad: true, text: error }} />}
    {data?.bio && <p className="max-w-[70ch] whitespace-pre-line text-[14.5px] leading-relaxed text-[#444]">{data.bio}</p>}
    <div className="mt-5 grid gap-6 md:grid-cols-[1.3fr_1fr]"><div><p className="text-[32px] font-semibold leading-none tracking-[-.03em] tabular-nums">{s.followers?.toLocaleString("en-NG") ?? "Unknown"}</p><p className="mt-1.5 text-[14px] text-[#555]">followers{s.grew !== null ? `, ${s.grew >= 0 ? "up" : "down"} ${Math.abs(s.grew).toLocaleString("en-NG")} in ${s.grewDays} days` : ""}</p><Line values={(data?.history ?? []).map((h) => h.followers)} from={data?.history[0]?.date} to={data?.history.at(-1)?.date} /></div>
      <dl className="grid content-start gap-3.5 text-[14.5px] leading-relaxed [&_dt]:text-[13px] [&_dt]:text-[#666] [&_dd]:font-medium"><div><dt>How often</dt><dd>{s.perWeek ?? 0} posts a week</dd></div>{s.days.length > 0 && <div><dt>Usually on</dt><dd>{s.days.map((d) => WEEK[d]).join(" and ")}, around {s.hours.map((h) => clock(`${h}:00`)).join(" and ")}</dd></div>}{total > 0 && <div><dt>What they post</dt><dd>{s.kinds.map((k) => `${Math.round((k.n / total) * 100)}% ${k.kind.toLowerCase()}s`).join(", ")}</dd></div>}{s.best && <div><dt>What does best</dt><dd>{s.best.kind}s, {s.best.times}x their usual likes</dd></div>}<div><dt>Last looked at</dt><dd>{r.seen ? seenOn(r.seen) : "Not yet"}</dd></div></dl></div>
    <div className="mb-3 mt-8 flex flex-wrap items-center gap-3"><h3 className="mr-auto text-[17px] font-semibold">Their posts</h3><select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-10 rounded-xl border border-[#D6D6D6] bg-white px-3 text-[13.5px] font-medium"><option value="times">Furthest above their usual</option><option value="likes">Most likes</option><option value="comments">Most comments</option><option value="new">Newest</option></select></div>
    {!data ? <p className="flex items-center gap-2 py-8 text-[14px]"><Spin />Getting their posts</p> : <><ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3">{list.slice(0, many).map((p) => <Hit key={p.id} p={p} now={now} busy={busy} onMake={() => onMake(p)} />)}</ul>{list.length > many && <Btn className="mt-5 w-full" onClick={() => setMany(many + 12)}>Show more</Btn>}</>}
    <p className="mt-5 text-[13px] text-[#666]">Instagram does not share another account&apos;s reach, saves or sends with anybody.</p>
  </Window>;
}

function Line({ values, from, to }: { values: number[]; from?: string; to?: string }) {
  if (values.length < 3) return <p className="mt-4 text-[13.5px] text-[#666]">The line starts to draw after a few days of watching.</p>;
  const lo = Math.min(...values), hi = Math.max(...values), x = (i: number) => (i / (values.length - 1)) * 400, y = (v: number) => 84 - ((v - lo) / Math.max(1, hi - lo)) * 76, pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return <figure className="mt-4"><svg viewBox="0 0 400 90" preserveAspectRatio="none" className="h-[90px] w-full" role="img" aria-label={`Followers from ${values[0].toLocaleString("en-NG")} to ${values[values.length - 1].toLocaleString("en-NG")}`}><polygon points={`0,90 ${pts} 400,90`} fill="#FFF3A6" /><polyline points={pts} fill="none" stroke="#0E0E0E" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg><figcaption className="mt-1.5 flex justify-between text-[12.5px] text-[#666]"><span>{from && seenOn(from)}</span><span>{to && seenOn(to)}</span></figcaption></figure>;
}

function Find({ client, label, onClose, onAdded }: { client: string; label: string; onClose: () => void; onAdded: () => void }) {
  const [got, setGot] = useState<Found[] | null>(null), [bad, setBad] = useState(""), [off, setOff] = useState<string[]>([]), [added, setAdded] = useState<string[]>([]), [busy, setBusy] = useState(""), [turn, setTurn] = useState(0);
  useEffect(() => { let on = true; send<{ found: Found[] }>("/api/competitors", { action: "find", client }).then((r) => { if (!on) return; setGot(r.found); setOff(PLACES.flatMap(([w]) => r.found.filter((f) => f.where === w).slice(3).map((f) => f.username))); }).catch((e) => on && setBad(err(e))); return () => { on = false; }; }, [client, turn]);
  const picked = (got ?? []).filter((f) => !off.includes(f.username) && !added.includes(f.username)), all = !!got?.length && !picked.length && added.length > 0;
  const save = async () => {
    setBad(""); const missed: string[] = [];
    for (const f of picked) { setBusy(f.username); try { await send("/api/competitors", { action: "add", username: f.username, client, where: f.where }); setAdded((a) => [...a, f.username]); } catch (e) { missed.push(`@${f.username}: ${err(e)}`); } }
    setBusy(""); onAdded(); if (missed.length) setBad(missed.join(" "));
  };
  return <Window title={`Competitors for ${label}`} sub="Each one was looked up on Instagram just now and is posting." onClose={onClose} foot={all ? <Btn skin="black" onClick={onClose}>Done</Btn> : got?.length ? <Btn skin="yellow" disabled={!!busy || !picked.length} busy={busy && `Saving ${added.length + 1} of ${added.length + picked.length}`} onClick={() => void save()}>{picked.length ? `Watch ${picked.length === 1 ? "this one" : `these ${picked.length}`}` : "Tick the ones to watch"}</Btn> : bad ? <Btn skin="black" onClick={() => { setBad(""); setGot(null); setTurn(turn + 1); }}>Try again</Btn> : undefined}>
    {bad && <Say say={{ bad: true, text: bad }} />}
    {!got && !bad && <p role="status" className="flex items-center gap-2.5 py-10 text-[14.5px]"><Spin />Thinking of who they are up against, then looking each one up. About half a minute.</p>}
    {got && !got.length && <p className="py-8 text-[14.5px] leading-relaxed">None of the suggestions could be confirmed on Instagram. Close this and add one by name.</p>}
    {PLACES.map(([w, title]) => { const list = (got ?? []).filter((f) => f.where === w); return list.length > 0 && <section key={w} className="mt-4 first:mt-0"><h3 className="text-[15px] font-semibold">{title}</h3><ul className="divide-y divide-[#EEE]">{list.map((f) => { const saved = added.includes(f.username), on = saved || !off.includes(f.username); return <li key={f.username} className="flex items-start gap-3.5 py-3.5"><Face src={f.picture} name={f.username} size={44} /><div className="min-w-0 flex-1"><a href={`https://instagram.com/${f.username}`} target="_blank" rel="noopener noreferrer" className="text-[15px] font-semibold hover:underline hover:underline-offset-4">@{f.username}</a><p className="text-[13.5px] text-[#555]">{short(f.followers)} followers, {short(f.likes)} likes on a usual post</p><p className="mt-1 text-[14px] leading-relaxed">{f.why}</p></div>{saved ? <span className="flex h-10 items-center gap-1.5 text-[13.5px] font-medium text-[#1F7A3A]"><Icon n="check" size={16} w={2.4} />Watching</span> : busy === f.username ? <span className="flex h-10 w-10 items-center justify-center"><Spin /></span> : <button type="button" role="checkbox" aria-checked={on} aria-label={`Watch @${f.username}`} disabled={!!busy} onClick={() => setOff(on ? [...off, f.username] : off.filter((u) => u !== f.username))} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${on ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#C8C8C8] bg-white hover:border-[#0E0E0E]"}`}>{on && <Icon n="check" size={18} w={2.4} />}</button>}</li>; })}</ul></section>; })}
  </Window>;
}
