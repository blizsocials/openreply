"use client";

/** Planning many posts at once: copy a week, bring a sheet of posts, or bring back the best ones. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { PostThumb, shortNumber } from "@/components/schedule/calendar";
import { nearestShape, toJpeg, uploadImage } from "@/components/schedule/images";
import { addDays, PLATFORM_LABEL, sameDay, startOfWeek, timeLabel, type Channel, type Post } from "@/components/schedule/types";
import type { BestPost } from "@/lib/schedule/best-posts";
import type { ClientGroup } from "@/lib/schedule/client-groups";
import type { SchedulePlatform } from "@/lib/schedule/media-fit";
import { cells, COLUMNS, filesFor, matchClient, readRows, readXlsx, toCsv, type Row } from "@/lib/schedule/sheet";
import { spread } from "@/lib/schedule/spread";
import { dateToZonedInput, LAGOS, zonedInputToDate } from "@/lib/schedule/time-zone";
import { uploadVideo } from "@/lib/schedule/upload-video";

export type Tool = "week" | "sheet" | "best";
type How = "DRAFT" | "SCHEDULED";
type Outcome = { ok: number; left: string[] };

const firstLine = (t: string) => (t.split("\n").find((l) => l.trim()) ?? "").trim() || "No caption yet";
const shortDay = (d: Date) => d.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" });
const weekName = (w: Date) => `${w.toLocaleDateString("en-NG", { day: "numeric", month: "short" })} to ${addDays(w, 6).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}`;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

async function send(url: string, body: unknown): Promise<{ status?: string; missing?: string | null }> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const p = await r?.json().catch(() => null);
  if (!r?.ok || !p?.success) throw new Error(p?.error ?? "No answer. Check the internet and try again.");
  return p.data;
}

/** One post after another, so a slow line or one bad post never loses the rest. */
function useRun(onDone: () => void) {
  const [at, setAt] = useState<{ n: number; of: number } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { if (!at) return; const stay = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", stay); return () => window.removeEventListener("beforeunload", stay); }, [at]);
  async function run(jobs: { name: string; go: () => Promise<{ missing?: string | null } | void> }[]) {
    const left: string[] = []; let ok = 0;
    for (const [i, j] of jobs.entries()) {
      if (!live.current) return;
      setAt({ n: i + 1, of: jobs.length });
      try { const r = await j.go(); ok++; if (r && r.missing) left.push(`${j.name}: saved as a draft. ${r.missing}`); }
      catch (e) { left.push(`${j.name}: not saved. ${e instanceof Error ? e.message : "Try again."}`); }
    }
    setAt(null); setOutcome({ ok, left }); onDone();
  }
  return { at, outcome, run };
}

function Frame({ title, sub, onClose, busy, children, foot }: { title: string; sub?: ReactNode; onClose: () => void; busy?: boolean; children: ReactNode; foot?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const was = document.activeElement as HTMLElement | null; box.current?.focus(); return () => was?.focus?.(); }, []);
  return <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/40 sm:items-center sm:p-5" onClick={() => !busy && onClose()}>
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && !busy && onClose()} className="flex max-h-[94dvh] w-full flex-col rounded-t-[22px] bg-white outline-none sm:max-h-[calc(100dvh-40px)] sm:max-w-[760px] sm:rounded-[20px]">
      <div className="flex items-start gap-3 px-5 pb-3 pt-4"><div className="min-w-0 flex-1"><h2 className="text-[18px] font-semibold">{title}</h2>{sub && <p className="mt-0.5 text-[13.5px] text-[#555]">{sub}</p>}</div>
        <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-[#F2F2F2] disabled:opacity-30"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
      {foot && <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t border-[#E6E6E6] px-5 pb-[calc(14px+env(safe-area-inset-bottom))] pt-3.5">{foot}</div>}
    </div></div>;
}

const Seg = <T extends string | number>({ value, set, items, label }: { value: T; set: (v: T) => void; items: [T, string][]; label: string }) => <div role="group" aria-label={label} className="flex rounded-xl bg-[#EBEBEB] p-[3px]">{items.map(([v, t]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => set(v)} className={`h-10 rounded-[9px] px-3.5 text-[13.5px] font-medium sm:h-9 ${v === value ? "bg-white shadow-[0_1px_3px_#0000001f]" : "text-[#555]"}`}>{t}</button>)}</div>;
const Yellow = ({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className="h-11 rounded-xl bg-[#FFD701] px-5 text-[14px] font-semibold text-[#0E0E0E] hover:bg-[#F5CD00] disabled:bg-[#EEE] disabled:text-[#8A8A8A] whitespace-nowrap max-sm:basis-full">{children}</button>;
const Quiet = ({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className="h-11 rounded-xl border border-[#DADADA] px-4 text-[14px] font-medium hover:border-[#0E0E0E] disabled:opacity-40">{children}</button>;
const Tick = ({ on, set, label, off }: { on: boolean; set: () => void; label: string; off?: boolean }) => <input type="checkbox" checked={on} disabled={off} onChange={set} aria-label={label} className="h-5 w-5 shrink-0 accent-[#0E0E0E]" />;
const HOW: [How, string][] = [["DRAFT", "As drafts"], ["SCHEDULED", "Schedule them"]];

function Progress({ at, video }: { at: { n: number; of: number }; video?: string }) {
  return <div className="w-full" role="status"><div className="flex justify-between text-[13.5px] font-medium"><span>Saving {at.n} of {at.of}{video ? `, ${video}` : ""}</span><span className="text-[#666]">Keep this open</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EBEBEB]"><div className="h-full rounded-full bg-[#FFD701] transition-[width] duration-300" style={{ width: `${((at.n - 0.5) / at.of) * 100}%` }} /></div></div>;
}
function Done({ title, outcome, onClose }: { title: string; outcome: Outcome; onClose: () => void }) {
  return <Frame title={outcome.ok ? title : "Nothing was saved"} onClose={onClose} foot={<Yellow onClick={onClose}>See the calendar</Yellow>}>
    {outcome.left.length ? <><p className="text-[14px] font-medium">{outcome.ok ? "These need you" : "Here is why"}</p><ul className="mt-2 grid gap-2">{outcome.left.map((l) => <li key={l} className="rounded-xl bg-[#FFF4C7] px-3.5 py-2.5 text-[13.5px] leading-snug">{l}</li>)}</ul></> : <p className="text-[14px] text-[#555]">Everything is on the calendar.</p>}
  </Frame>;
}

// ------------------------------------------------------------ Copy a week

export function CopyWeek({ posts, weekStart, scope, whoOf, onClose, onSaved }: { /** Everything in view: one client's posts, or everybody's. */ posts: Post[]; weekStart: Date; scope: string; whoOf: ((p: Post) => string) | null; onClose: () => void; onSaved: (at: Date) => void }) {
  const [now] = useState(() => new Date());
  // The week it opened on. The calendar moves on once the copies are saved; this must not.
  const [from] = useState(() => startOfWeek(weekStart)), thisWeek = startOfWeek(now);
  const weeks = useMemo(() => Array.from({ length: 9 }, (_, i) => addDays(from < thisWeek ? thisWeek : from, i * 7)).filter((w) => !sameDay(w, from)), [from, thisWeek]);
  const [to, setTo] = useState(0);
  const [how, setHow] = useState<How>("DRAFT");
  const [flip, setFlip] = useState<Record<string, boolean>>({});
  const target = weeks[to], days = Math.round((target.getTime() - from.getTime()) / 86_400_000);
  const list = useMemo(() => posts.filter((p) => { const d = new Date(p.scheduledAt); return d >= from && d < addDays(from, 7) && (p.status !== "DRAFT" || !!p.planId); }).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).map((p) => {
    const at = addDays(new Date(p.scheduledAt), days);
    const there = posts.some((q) => q.id !== p.id && q.caption.trim() && q.caption.trim() === p.caption.trim() && q.instagramAccountId === p.instagramAccountId && new Date(q.scheduledAt) >= target && new Date(q.scheduledAt) < addDays(target, 7));
    const past = at.getTime() < now.getTime() + 5 * 60_000;
    return { p, at, past, why: past ? "That time has passed" : there ? "Already in that week" : p.repeatEveryDays || p.repeatOfId ? "Repeats by itself" : p.status === "FAILED" ? "Did not go out" : "" };
  }), [posts, from, target, days, now]);
  const on = (x: (typeof list)[number]) => !x.past && (flip[x.p.id] ?? !x.why);
  const chosen = list.filter(on), { at, outcome, run } = useRun(() => onSaved(target));
  const go = () => void run(chosen.map(({ p, at: time }) => ({ name: firstLine(p.caption), go: () => send("/api/scheduled-posts/again", { postId: p.id, scheduledAt: time.toISOString(), status: how }) })));
  if (outcome) return <Done title={`${plural(outcome.ok, "post")} copied to ${weekName(target)}`} outcome={outcome} onClose={onClose} />;
  return <Frame title="Copy this week" sub={`${weekName(from)}, ${scope}`} onClose={onClose} busy={!!at}
    foot={at ? <Progress at={at} /> : <><Seg label="Save as" value={how} set={setHow} items={HOW} /><span className="flex-1 max-sm:hidden" /><Yellow disabled={!chosen.length} onClick={go}>{chosen.length ? `Copy ${plural(chosen.length, "post")}` : "Choose a post"}</Yellow></>}>
    <label className="flex flex-wrap items-center gap-2.5 text-[14px] font-medium">Into the week of<select value={to} disabled={!!at} onChange={(e) => { setTo(+e.target.value); setFlip({}); }} className="h-11 rounded-xl border border-[#DADADA] bg-white px-3 text-[14px] font-medium">{weeks.map((w, i) => <option key={w.toISOString()} value={i}>{weekName(w)}{sameDay(w, thisWeek) ? " (this week)" : ""}</option>)}</select></label>
    {!list.length ? <p className="py-10 text-center text-[14px] text-[#555]">There are no posts in this week. Go to a week that has some, then copy it.</p> : <ul className="mt-3 divide-y divide-[#EEE]">{list.map((x) => <li key={x.p.id}><label className={`flex min-h-[60px] cursor-pointer items-center gap-3 py-2 ${x.past ? "opacity-50" : ""}`}>
      <Tick on={on(x)} off={x.past || !!at} set={() => setFlip({ ...flip, [x.p.id]: !on(x) })} label={`Copy ${firstLine(x.p.caption)}`} /><PostThumb post={x.p} size={42} />
      <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{firstLine(x.p.caption)}</span><span className="block truncate text-[13px] text-[#666]">{whoOf ? `${whoOf(x.p)}, ` : ""}{shortDay(x.at)}, {timeLabel(x.at)}</span></span>
      {x.why && <span className="shrink-0 text-[12.5px] font-medium text-[#8A5A00] max-sm:max-w-[92px] max-sm:text-right">{x.why}</span>}</label></li>)}</ul>}
    {list.length > 0 && <p className="mt-3 text-[13px] text-[#666]">Change the words before they go out. The same post two weeks running usually reaches fewer people.</p>}
  </Frame>;
}

// ------------------------------------------------------ Bring back the best

type BestAnswer = { looked: number; slots: { weekday: number; hour: number; score: number; posts: number }[]; posts: (BestPost & { reach: number | null; again: string | null })[] };

export function BestPosts({ clients, first, posts, onClose, onSaved }: { clients: ClientGroup[]; first: string; posts: Post[]; onClose: () => void; onSaved: (at: Date) => void }) {
  const able = clients.filter((c) => c.account), [key, setKey] = useState(able.some((c) => c.key === first) ? first : able[0]?.key ?? "");
  const [now] = useState(() => new Date());
  const [got, setGot] = useState<{ key: string; data?: BestAnswer; error?: string } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [perWeek, setPerWeek] = useState(1);
  const [how, setHow] = useState<How>("DRAFT");
  const client = able.find((c) => c.key === key), id = client?.account?.id ?? "";
  useEffect(() => { let on = true; if (id) fetch(`/api/schedule/best-posts?client=${id}`).then((r) => r.json()).then((p) => on && setGot(p.success ? { key: id, data: p.data } : { key: id, error: p.error })).catch(() => on && setGot({ key: id, error: "No answer. Check the internet and try again." })); return () => { on = false; }; }, [id]);
  const ready = got?.key === id ? got : null, data = ready?.data;
  const busy = posts.filter((p) => p.instagramAccountId === id && (p.status === "SCHEDULED" || (p.status === "DRAFT" && p.planId))).map((p) => Date.parse(p.scheduledAt));
  const times = spread(picked.length, perWeek, data?.slots ?? [], busy, now);
  const { at, outcome, run } = useRun(() => onSaved(times[0] ?? now));
  const go = () => void run(picked.flatMap((m, i) => { const p = data?.posts.find((x) => x.id === m), t = times[i]; return p && t ? [{ name: firstLine(p.caption), go: () => send("/api/scheduled-posts/again", { accountId: id, mediaId: m, scheduledAt: t.toISOString(), status: how }) }] : []; }));
  if (outcome) return <Done title={`${plural(outcome.ok, "post")} coming back`} outcome={outcome} onClose={onClose} />;
  return <Frame title="Bring back your best posts" sub="Old posts that did far better than usual. Most followers never saw them." onClose={onClose} busy={!!at}
    foot={at ? <Progress at={at} /> : <><Seg label="Posts a week" value={perWeek} set={setPerWeek} items={[[1, "1 a week"], [2, "2"], [3, "3"]]} /><Seg label="Save as" value={how} set={setHow} items={HOW} /><span className="flex-1 max-sm:hidden" /><Yellow disabled={!picked.length} onClick={go}>{picked.length ? `Bring back ${picked.length}` : "Choose a post"}</Yellow></>}>
    <select aria-label="Client" value={key} disabled={!!at} onChange={(e) => { setKey(e.target.value); setPicked([]); }} className="h-11 w-full rounded-xl border border-[#DADADA] bg-white px-3 text-[14px] font-medium sm:w-auto">{able.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
    {!ready ? <div role="status" aria-label="Reading their posts" className="mt-3 grid gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-[72px] animate-pulse rounded-xl bg-[#F0F0F0]" />)}</div>
      : ready.error ? <p role="alert" className="mt-3 rounded-xl bg-[#FDECEA] px-3.5 py-3 text-[14px] text-[#8A1C1C]">{ready.error}</p>
      : !data!.posts.length ? <p className="py-10 text-center text-[14px] text-[#555]">No post over a month old stands out yet{data!.looked ? `, from the last ${data!.looked} we read` : ""}.</p>
      : <ul className="mt-2 divide-y divide-[#EEE]">{data!.posts.map((p) => { const i = picked.indexOf(p.id), coming = !!p.again && Date.parse(p.again) > now.getTime(), off = !!at || coming || p.locked; return <li key={p.id}><div className={`flex min-h-[72px] items-center gap-3 py-2 ${coming || p.locked ? "opacity-55" : ""}`}>
        <Tick on={i >= 0} off={off} set={() => setPicked(i >= 0 ? picked.filter((x) => x !== p.id) : [...picked, p.id])} label={`Bring back ${firstLine(p.caption)}`} />
        <a href={p.permalink} target="_blank" rel="noopener noreferrer" aria-label="Open on Instagram" className="h-[54px] w-[46px] shrink-0 overflow-hidden rounded-lg bg-[#EEE]">{/* eslint-disable-next-line @next/next/no-img-element */}{p.thumb && <img src={p.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />}</a>
        <button type="button" disabled={off} onClick={() => setPicked(i >= 0 ? picked.filter((x) => x !== p.id) : [...picked, p.id])} className="min-w-0 flex-1 text-left"><span className="line-clamp-1 text-[14px] font-medium">{firstLine(p.caption)}</span>
          <span className="block text-[13px] text-[#666]">{p.kind}, {new Date(p.at).toLocaleDateString("en-NG", { month: "short", year: "numeric" })}{p.reach ? `, reached ${shortNumber(p.reach)}` : `, ${shortNumber(p.likes)} likes`}</span>
          {i >= 0 && times[i] ? <span className="block text-[13px] font-medium text-[#1F7A3A]">Goes out {shortDay(times[i])}, {timeLabel(times[i])}</span> : coming ? <span className="block text-[13px] font-medium">Coming back {shortDay(new Date(p.again!))}</span> : p.locked ? <span className="block text-[13px]">Instagram will not hand this one back</span> : (p.dated || now.getTime() - Date.parse(p.at) > 365 * 86_400_000) && <span className="block text-[13px] font-medium text-[#8A5A00]">{p.dated ? "Mentions a date, price or offer, read it first" : "Over a year old, check it is still true"}</span>}</button>
        <span className="shrink-0 text-right"><b className="block text-[16px] font-semibold">{p.times >= 20 ? "20x+" : `${p.times}x`}</b><span className="text-[12px] text-[#666]">their usual</span></span></div></li>; })}</ul>}
    {!!data?.posts.length && <p className="mt-3 text-[13px] text-[#666]">Times are {data.slots.length ? "this client's best ones" : "good general ones until this client has more posts"}, and keep clear of what is already planned. Videos use Instagram&apos;s own copy, which is a little softer than your original.</p>}
  </Frame>;
}

// -------------------------------------------------------- Bring a sheet

type Edit = { client?: string; at?: string; skip?: boolean };
const WORDS: [SchedulePlatform, RegExp][] = [["instagram", /^(ig|insta(gram)?)$/], ["facebook", /^(fb|facebook)$/], ["linkedin", /^(li|linked ?in)$/], ["threads", /^threads?$/], ["tiktok", /^(tt|tik ?tok)$/], ["youtube", /^(yt|you ?tube|shorts)$/], ["pinterest", /^pinterest$/], ["x", /^(x|twitter)$/], ["google_business", /^(gbp|google( business( profile)?)?)$/], ["telegram", /^telegram$/]];
const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov)$/i.test(f.name);

export function BringSheet({ clients, only, zoneOf, onClose, onSaved }: { clients: ClientGroup[]; /** Set while one client is open: a sheet with no Client column is theirs. */ only: ClientGroup | null; zoneOf: (key: string) => string; onClose: () => void; onSaved: (at: Date) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [text, setText] = useState(""), [err, setErr] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [how, setHow] = useState<How>("DRAFT");
  const [percent, setPercent] = useState<number | null>(null);
  const [now] = useState(() => new Date());
  const take = (table: string[][]) => { const r = readRows(table, now); if (r.problem) return setErr(r.problem); if (r.rows.length > 100) return setErr(`That is ${r.rows.length} posts. Bring up to 100 at a time.`); setErr(""); setRows(r.rows); };
  const open = async (f?: File | null) => { if (!f) return; try { take(/\.xlsx$/i.test(f.name) ? await readXlsx(await f.arrayBuffer()) : cells(await f.text())); } catch (e) { setErr(e instanceof Error ? e.message : "That file could not be read."); } };
  const addFiles = (l: FileList | null) => { const fresh = Array.from(l ?? []).filter((f) => f.type.startsWith("image/") || isVideo(f)); setFiles((c) => [...c.filter((x) => !fresh.some((f) => f.name === x.name)), ...fresh]); };
  const template = () => { const next = startOfWeek(addDays(now, 7)), who = (only ?? clients[0])?.label ?? "Client name"; const day = (n: number) => addDays(next, n).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([toCsv([COLUMNS, [who, day(1), "10am", "Write the caption here. It can have\nmore than one line.", "Instagram, Facebook", "1.jpg", "Tips", "Only the team sees this"], [who, day(3), "6pm", "The next post", "Instagram", "", "", ""]])], { type: "text/csv" })); a.download = "Posts to bring in.csv"; a.click(); URL.revokeObjectURL(a.href); };

  const plan = useMemo(() => (rows ?? []).map((r, i) => {
    const e = edits[i] ?? {}, client = clients.find((c) => c.key === e.client) ?? matchClient(r.client, clients) ?? (r.client ? null : only ?? (clients.length === 1 ? clients[0] : null));
    const zone = client ? zoneOf(client.key) : LAGOS, two = (n: number) => String(n).padStart(2, "0");
    const input = e.at ?? (r.date ? `${r.date.y}-${two(r.date.m)}-${two(r.date.d)}T${two(r.time?.h ?? 10)}:${two(r.time?.m ?? 0)}` : ""), at = input ? zonedInputToDate(input, zone) : null;
    const mine = filesFor(r, i, files.map((f) => f.name)).map((n) => files.find((f) => f.name === n)!), vids = mine.filter(isVideo), media = vids.length ? vids.slice(0, 1) : mine.slice(0, 10);
    const asked = r.where.map((w) => WORDS.find(([, re]) => re.test(w))?.[0]), unknown = r.where.filter((_, k) => !asked[k]);
    const wants = asked.filter((x): x is SchedulePlatform => !!x), list: SchedulePlatform[] = wants.length ? [...new Set(wants)] : client?.account ? ["instagram"] : [...new Set((client?.channels ?? []).map((c: Channel) => c.platform as SchedulePlatform))];
    const meta = list.filter((p) => p === "instagram" || p === "facebook"), conns = list.filter((p) => p !== "instagram" && p !== "facebook").map((p) => [p, client?.channels.find((c) => c.platform === p)] as const);
    const stop: string[] = [], later: string[] = [];
    if (!client) stop.push(r.client ? `Which client is "${r.client}"?` : "Choose the client");
    if (!at || Number.isNaN(at.getTime())) stop.push(r.rawDate ? `"${r.rawDate}" is not a date we can read` : "Add a date");
    else if (at.getTime() < now.getTime() + 5 * 60_000) stop.push("That time has passed");
    if (client && meta.length && !client.account) later.push("Instagram is not connected");
    for (const [p, c] of conns) if (client && !c) later.push(`${PLATFORM_LABEL[p]} is not connected`);
    if (unknown.length) later.push(`We do not know "${unknown[0]}"`);
    const textOnly = !meta.length && conns.length > 0 && conns.every(([p]) => ["linkedin", "threads", "telegram"].includes(p));
    if (!media.length && !(textOnly && r.caption)) later.push(r.files.length ? `Add ${r.files[0]}` : "No picture yet");
    if (list.includes("tiktok")) later.push("TikTok needs its own choices");
    if (list.includes("pinterest")) later.push("Pinterest needs a board");
    return { r, i, client, input, at, media, list, meta: client?.account ? meta : [], conns: conns.flatMap(([, c]) => (c ? [c.id] : [])), stop, later, noTime: !r.time && !e.at && !!r.date, skip: !!e.skip };
  }), [rows, edits, clients, only, zoneOf, files, now]);
  const going = plan.filter((x) => !x.skip && !x.stop.length), ready = going.filter((x) => !x.later.length), stuck = plan.filter((x) => !x.skip && x.stop.length).length;
  const { at, outcome, run } = useRun(() => onSaved(going.reduce((m, x) => (x.at! < m ? x.at! : m), going[0]?.at ?? now)));
  const change = (i: number, e: Edit) => setEdits((c) => ({ ...c, [i]: { ...c[i], ...e } }));
  const go = () => void run(going.map((x) => ({ name: firstLine(x.r.caption), go: async () => {
    const vid = x.media.find(isVideo), ids: string[] = []; let videoUrl: string | null = null;
    if (vid) { setPercent(0); try { videoUrl = await uploadVideo(vid, { instagramAccountId: x.client!.account?.id ?? null, onProgress: setPercent }); } finally { setPercent(null); } }
    else for (const f of x.media) ids.push(await uploadImage(await toJpeg(f, await nearestShape(f))));
    const body = { instagramAccountId: x.client!.account?.id ?? null, caption: x.r.caption.slice(0, 5000), mediaAssetIds: ids, mediaKind: vid ? "REEL" : "IMAGE", videoUrl, scheduledAt: x.at!.toISOString(), platforms: x.meta, socialConnectionIds: x.conns, tags: x.r.tags, teamNote: x.r.note || null, fromSheet: true };
    if (how === "DRAFT" || x.later.length) { await send("/api/scheduled-posts", { ...body, status: "DRAFT" }); return how === "SCHEDULED" ? { missing: `${x.later.join(". ")}.` } : undefined; }
    try { await send("/api/scheduled-posts", { ...body, status: "SCHEDULED" }); } catch (e) { await send("/api/scheduled-posts", { ...body, status: "DRAFT" }); return { missing: e instanceof Error ? e.message : "" }; }
  } })));

  if (outcome) return <Done title={`${plural(outcome.ok, "post")} brought in`} outcome={outcome} onClose={onClose} />;
  if (!rows) return <Frame title="Bring posts from a sheet" sub="Write a whole month in Google Sheets or Excel, then bring it in at once." onClose={onClose} foot={<><Quiet onClick={template}>Get the template</Quiet><span className="flex-1" /><Yellow disabled={!text.trim()} onClick={() => take(cells(text))}>Read the posts</Yellow></>}>
    <label className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-dashed border-[#BDBDBD] bg-[#FAFAFA] px-4 py-6 text-center hover:border-[#0E0E0E]" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void open(e.dataTransfer.files[0]); }}><b className="text-[15px] font-semibold">Choose your sheet</b><span className="text-[13.5px] text-[#666]">An .xlsx or .csv file</span><input type="file" accept=".csv,.tsv,.txt,.xlsx" className="sr-only" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} /></label>
    <label className="mt-4 block text-[14px] font-medium">Or copy the cells and paste them here, with the column names<textarea value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} rows={5} spellCheck={false} placeholder={"Client\tDate\tTime\tCaption"} className="mt-2 w-full rounded-xl border border-[#DADADA] p-3 text-[14px] outline-none focus:border-[#0E0E0E]" /></label>
    {err && <p role="alert" className="mt-2 rounded-xl bg-[#FDECEA] px-3.5 py-3 text-[14px] text-[#8A1C1C]">{err}</p>}
    <p className="mt-3 text-[13px] text-[#666]">Columns it understands: {COLUMNS.join(", ")}. Only Date and Caption are needed.</p>
  </Frame>;
  const scheduled = how === "SCHEDULED" ? ready.length : 0;
  return <Frame title={plural(plan.length, "post")} sub={stuck ? stuck === 1 ? "1 needs an answer before it can be saved." : `${stuck} need an answer before they can be saved.` : how === "SCHEDULED" && going.length > scheduled ? `${scheduled} will be scheduled. ${going.length - scheduled} will wait as drafts.` : "Check them, then save."} onClose={onClose} busy={!!at}
    foot={at ? <Progress at={at} video={percent === null ? undefined : `video ${percent}%`} /> : <><Quiet onClick={() => { setRows(null); setEdits({}); }}>Back</Quiet><Seg label="Save as" value={how} set={setHow} items={HOW} /><span className="flex-1 max-sm:hidden" /><Yellow disabled={!going.length} onClick={go}>Save {plural(going.length, "post")}</Yellow></>}>
    <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[#BDBDBD] bg-[#FAFAFA] px-4 py-3 hover:border-[#0E0E0E]" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}><span className="min-w-0 flex-1"><b className="block text-[14px] font-semibold">{files.length ? `${plural(files.length, "file")} added` : "Add all the pictures and videos"}</b><span className="block text-[13px] text-[#666]">Name them like the Picture column, or 1, 2, 3 in the order below. For a carousel: 3-1, 3-2.</span></span><span className="shrink-0 rounded-xl border border-[#DADADA] bg-white px-3.5 py-2 text-[13.5px] font-medium">Choose</span><input type="file" multiple accept="image/*,video/mp4,video/quicktime" disabled={!!at} className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} /></label>
    <ol className="mt-2 divide-y divide-[#EEE]">{plan.map((x) => <li key={x.i} className={`flex gap-3 py-3 ${x.skip ? "opacity-45" : ""}`}>
      <span className="w-5 shrink-0 pt-0.5 text-right text-[13px] text-[#888]">{x.i + 1}</span><Shot file={x.media[0]} more={x.media.length - 1} />
      <div className="min-w-0 flex-1"><p className="line-clamp-2 text-[14px] font-medium leading-snug">{firstLine(x.r.caption)}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2"><select aria-label={`Client for post ${x.i + 1}`} value={x.client?.key ?? ""} disabled={!!at} onChange={(e) => change(x.i, { client: e.target.value })} className={`h-10 max-w-[190px] rounded-lg border bg-white px-2 text-[13px] ${x.client ? "border-[#E0E0E0]" : "border-[#C2410C]"}`}><option value="">Choose the client</option>{clients.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          <input type="datetime-local" aria-label={`Time for post ${x.i + 1}`} value={x.input} disabled={!!at} min={dateToZonedInput(now, LAGOS)} onChange={(e) => change(x.i, { at: e.target.value })} className={`h-10 rounded-lg border px-2 text-[13px] ${x.at && !x.stop.some((s) => /time|date/.test(s)) ? "border-[#E0E0E0]" : "border-[#C2410C]"}`} />
          <span className="flex items-center gap-1">{x.list.map((p) => <PlatformIcon key={p} id={p} size={15} />)}</span></div>
        {!x.skip && (x.stop.length > 0 ? <p className="mt-1.5 text-[13px] font-medium text-[#B23A0A]">{x.stop.join(". ")}</p> : x.later.length > 0 ? <p className="mt-1.5 text-[13px] text-[#8A5A00]">{x.later.join(". ")}</p> : x.noTime && <p className="mt-1.5 text-[13px] text-[#666]">No time in the sheet, so 10 am</p>)}</div>
      <button type="button" disabled={!!at} onClick={() => change(x.i, { skip: !x.skip })} className="h-10 shrink-0 self-start rounded-lg px-2 text-[13px] font-medium text-[#555] underline underline-offset-4">{x.skip ? "Put back" : "Leave out"}</button></li>)}</ol>
  </Frame>;
}

function Shot({ file, more }: { file?: File; more: number }) {
  const url = useMemo(() => (file && !isVideo(file) ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return <span className="relative flex h-[54px] w-[46px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#F0F0F0] text-[12px] text-[#888]">{/* eslint-disable-next-line @next/next/no-img-element */}{url ? <img src={url} alt="" className="h-full w-full object-cover" /> : file ? <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><path fill="#0E0E0E" d="M8 5v14l11-7z" /></svg> : null}{more > 0 && <span className="absolute bottom-0 right-0 rounded-tl-md bg-[#0E0E0E] px-1 text-[11px] text-white">+{more}</span>}</span>;
}

// ------------------------------------------------------------ The way in

const ITEMS: [Tool, string, string][] = [["week", "Copy this week", "Into any week ahead"], ["sheet", "Bring posts from a sheet", "A whole month at once"], ["best", "Bring back your best posts", "On free, good times"]];
export function PlanFaster({ pick, small }: { pick: (t: Tool) => void; small?: boolean }) {
  const [open, setOpen] = useState(false);
  return <div className={`relative shrink-0 ${small ? "lg:hidden" : "ml-auto max-lg:hidden"}`} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
    <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Plan many posts" title="Plan many posts" onClick={() => setOpen(!open)} className="flex h-11 items-center gap-2 rounded-xl border border-border bg-white px-3.5 text-[14px] font-medium hover:border-[#0E0E0E]"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6.500A2.500 2.500 0 0 0 13.500 4h-7A2.500 2.500 0 0 0 4 6.500v7A2.500 2.500 0 0 0 6.500 16H8" /></svg>{!small && <span className="whitespace-nowrap max-[1439px]:sr-only">Plan many</span>}</button>
    {open && <><div className="fixed inset-0 z-40" onClick={() => setOpen(false)} /><div role="menu" className="absolute right-0 top-full z-50 mt-2 w-[268px] rounded-2xl border border-[#E6E6E6] bg-white p-1.5 shadow-[0_20px_50px_-18px_#0006]">{ITEMS.map(([id, t, s], i) => <button key={id} type="button" role="menuitem" autoFocus={i === 0} onClick={() => { setOpen(false); pick(id); }} className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-[#F5F5F5] focus-visible:bg-[#F5F5F5] focus-visible:outline-none"><span className="block text-[14px] font-medium">{t}</span><span className="block text-[13px] text-[#666]">{s}</span></button>)}</div></>}
  </div>;
}
