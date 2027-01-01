"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addMonths, brainGaps, lagosToday, mixOf, monthName, planWeeks, STEP_NAME, stepOf, type Brain, type Live, type Strategy, type StudioPost } from "@/lib/studio/types";
import { Brand } from "./brand";
import { Btn, copyText, day, Face, formatIcon, Icon, Say, send, short, Spin, Switcher, useFast, usePictures, Window } from "./kit";
import { PostPanel } from "./post-panel";
import { Shoot } from "./shoot";
import { Start, type Ask, type Campaign } from "./start";
import { Worked } from "./worked";

/** One client's month: the thinking, the storyboard, and each post beside it. */

type Plan = { id: string; brief: string; posts: StudioPost[]; strategy: Strategy | null; createdAt: string; status: "approved" | "changes" | null; note: string | null; drafted: boolean; feedback: Record<string, { reaction: string; note?: string }> };
export type MonthData = { client: { id: string; username: string; label: string }; month: string; brain: Brain | null; brainAt: string | null; aiReady: boolean; plan: Plan | null; live: Record<string, Live>; portal: string | null; campaigns: Campaign[] };
export type StudioTab = "month" | "brand" | "worked";
type Note = { bad?: boolean; text: string; go?: { href: string; label: string } } | null;
const err = (e: unknown) => (e instanceof Error ? e.message : "That did not work. Try again.");

export function Month({ id, month, tab, onMonth, onTab, onBack }: { id: string; month: string; tab: StudioTab; onMonth: (m: string) => void; onTab: (t: StudioTab) => void; onBack: () => void }) {
  const url = `/api/studio?client=${id}&month=${month}`;
  const { data, error, reload, put } = useFast<MonthData>(url), pictures = usePictures();
  const [sel, setSel] = useState<number | null>(null);
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<Note>(null);
  const [view, setView] = useState<"board" | "shoot">("board");
  const [writing, setWriting] = useState<number[]>([]);
  const [menu, setMenu] = useState(false);
  const [sending, setSending] = useState(false);
  const [thought, setThought] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const here = lagosToday().slice(0, 7), months = [0, 1, 2].map((n) => addMonths(here, n));
  const plan = data?.plan ?? null, label = data?.client.label ?? "", posts = useMemo(() => plan?.posts ?? [], [plan]);
  const weeks = useMemo(() => planWeeks(posts), [posts]), order = weeks.flatMap((w) => w.posts);
  const act = <T,>(body: object) => send<T>("/api/studio", { client: id, ...(plan ? { planId: plan.id } : {}), ...body });
  const closeSending = useCallback(() => setSending(false), []);

  /** Writes posts a few at a time, showing each as it lands. */
  async function write(planId: string, list: number[], note = "") {
    const groups: number[][] = [];
    for (let i = 0; i < list.length; i += 3) groups.push(list.slice(i, i + 3));
    setWriting(list);
    let missed = 0;
    const next = async (): Promise<void> => {
      const g = groups.shift();
      if (!g || !alive.current) return;
      try { const r = await send<{ written: number }>("/api/studio", { client: id, action: "write", planId, which: g, note }); missed += g.length - r.written; } catch { missed += g.length; }
      if (alive.current) { setWriting((w) => w.filter((x) => !g.includes(x))); reload(); }
      return next();
    };
    await Promise.all([next(), next()]);
    if (alive.current) { setWriting([]); setSay(missed ? { bad: true, text: `${missed} ${missed === 1 ? "post was" : "posts were"} not written. The free AI is busy. Press Write to finish them.` } : list.length > 1 ? { text: `${monthName(month)} is written. Read it through, then send it to ${label}.` } : null); }
  }
  async function run(tag: string, job: () => Promise<void>) { setBusy(tag); setSay(null); try { await job(); } catch (e) { if (alive.current) setSay({ bad: true, text: err(e) }); } finally { if (alive.current) setBusy(""); } }

  const create = (a: Ask) => run("create", async () => {
    const r = await act<{ planId: string }>({ action: "create", month, ...a });
    const fresh = await fetch(url).then((x) => x.json()).then((p) => p.data as MonthData);
    put(() => fresh);
    void write(r.planId, fresh.plan?.posts.map((_, i) => i) ?? []);
  });
  const takeCampaign = (c: Campaign) => run(`c:${c.key ?? c.id}`, async () => { await send("/api/campaign-ideas", { client: id, month, action: "plan", ...(c.key ? { key: c.key } : { id: c.id }) }); reload(); setSay({ text: `${c.name} is now ${monthName(month)}. Read each post and fill anything in [brackets].` }); });
  const savePost = async (i: number, ch: Partial<StudioPost>) => {
    put((d) => ({ ...d, plan: d.plan ? { ...d.plan, posts: d.plan.posts.map((p, j) => (j === i ? { ...p, ...ch } : p)) } : null }));
    try { await act({ action: "save", index: i, post: ch }); return true; } catch (e) { setSay({ bad: true, text: err(e) }); reload(); return false; }
  };
  const rewrite = (i: number, note: string) => run(`w:${i}`, async () => { const r = await act<{ written: number }>({ action: "write", which: [i], note }); if (!r.written) throw new Error("Nothing came back. Try again."); reload(); });
  const script = (i: number) => run(`s:${i}`, async () => { const r = await act<{ script: StudioPost["script"]; score: number }>({ action: "script", index: i }); put((d) => ({ ...d, plan: d.plan ? { ...d.plan, posts: d.plan.posts.map((p, j) => (j === i ? { ...p, script: r.script, scriptScore: r.score } : p)) } : null })); });
  const toSchedule = (i?: number, approved?: boolean) => run(i === undefined ? "schedule" : `p:${i}`, async () => { const r = await act<{ created: number; skipped: number }>({ action: approved ? "approve" : "schedule", ...(i === undefined ? {} : { index: i }) }); reload(); setSay({ text: `${r.created} ${r.created === 1 ? "post is" : "posts are"} in Schedule, each on its day. Add the pictures and videos there.${r.skipped ? ` ${r.skipped} had a time that has passed.` : ""}`, go: { href: "/schedule", label: "Open Schedule" } }); });
  const fix = () => run("fix", async () => { const r = await act<{ written: number }>({ action: "fix" }); reload(); setSay({ text: `${r.written} ${r.written === 1 ? "post is" : "posts are"} changed. Read ${r.written === 1 ? "it" : "them"}, then send the plan again.` }); });
  const remove = (i: number) => run("remove", async () => { await act({ action: "remove", index: i }); setSel(null); reload(); });
  // Arriving from an opening: show that post and write it.
  const came = useRef(false);
  useEffect(() => {
    const at = new URLSearchParams(window.location.search).get("post");
    if (came.current || at === null || !plan || !posts[Number(at)]) return;
    came.current = true;
    const u = new URL(window.location.href); u.searchParams.delete("post"); window.history.replaceState(null, "", u);
    queueMicrotask(() => { setSel(Number(at)); if (posts[Number(at)].written === false) void write(plan.id, [Number(at)]); });
  });
  const step = (d: number) => { if (sel === null) return; const at = order.indexOf(sel) + d; if (order[at] !== undefined) setSel(order[at]); };

  useEffect(() => { if (sel === null) return; const k = (e: KeyboardEvent) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return; if (e.key === "Escape") setSel(null); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [sel]);

  const s = plan?.strategy ?? null, unwritten = posts.flatMap((p, i) => (p.written === false && !writing.includes(i) ? [i] : [])), shared = !!plan && (s ? s.shared !== false : true), waiting = shared && !plan?.status && !plan?.drafted;
  const gaps = brainGaps(data?.brain), post = sel !== null ? posts[sel] : undefined;
  const wrote = posts.filter((p) => p.written !== false).length, liveN = posts.filter((p) => p.postId && data?.live[p.postId]?.status === "PUBLISHED").length, inSched = posts.filter((p) => p.postId).length;
  const facts = [data?.brain?.proof, data?.brain?.offers, data?.brain?.summary, plan?.brief].flat().filter(Boolean).join("\n");

  return <div className={`grid gap-4 ${post && tab === "month" ? "lg:pr-[396px]" : ""}`}>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 print:hidden">
      <div className="mr-auto flex min-w-0 items-center gap-2.5 max-sm:w-full"><button type="button" aria-label="All clients" onClick={onBack} className="-ml-2 flex h-11 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-[#EAEAEA]"><Icon n="back" size={20} /></button><Face src={pictures[id]} name={data?.client.username ?? ""} size={40} /><div className="min-w-0 max-sm:flex-1"><h1 className="truncate text-[19px] font-semibold leading-tight">{label || " "}</h1><p className="truncate text-[13px] text-[#666]">{data ? `@${data.client.username}` : " "}</p></div>{tab === "month" && <select aria-label="Month" value={month} onChange={(e) => { setSel(null); setSay(null); onMonth(e.target.value); }} className="ml-auto h-11 shrink-0 rounded-xl border border-[#D6D6D6] bg-white px-3 text-[14px] font-medium sm:hidden">{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>}</div>
      <Switcher label="What to see" items={[["month", "The month"], ["brand", gaps.missing.length && data ? `Brand, ${gaps.known} of ${gaps.of}` : "Brand"], ["worked", "What worked"]] as const} value={tab} onChange={onTab} />
      {tab === "month" && <div className={`max-sm:hidden ${post ? "lg:hidden" : ""}`}><Switcher label="Month" items={months.map((m) => [m, monthName(m).slice(0, 3)] as const)} value={month} onChange={(m) => { setSel(null); setSay(null); onMonth(m); }} /></div>}
    </div>
    {say && <Say say={say} onClose={() => setSay(null)} />}
    {error && !data && <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-5 text-[14.5px]">{error}<Btn onClick={reload}>Try again</Btn></div>}
    {!data && !error && <div className="grid gap-4"><span className="h-[120px] animate-pulse rounded-[20px] bg-[#EDEDED]" /><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <span key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-[#EDEDED]" />)}</div></div>}

    {data && tab === "brand" && <Brand key={data.brainAt ?? "new"} id={id} label={label} brain={data.brain} at={data.brainAt} onSaved={() => { reload(); }} />}
    {data && tab === "worked" && <Worked id={id} label={label} onMake={plan ? (hook) => run("add", async () => { const d = new Date(Date.parse(lagosToday()) + 3 * 86_400_000).toISOString().slice(0, 10), r = await act<{ index: number }>({ action: "add", date: d, hook: "", idea: `Another post built like the one that opened "${hook}", on a new subject.` }); reload(); onTab("month"); setSel(r.index); }) : undefined} />}
    {data && tab === "month" && !plan && <Start key={month} client={id} label={label} month={month} brain={data.brain} campaigns={data.campaigns} busy={busy} onPlan={(a) => void create(a)} onCampaign={(c) => void takeCampaign(c)} onBrand={() => onTab("brand")} />}

    {data && tab === "month" && plan && <div className={`grid items-start gap-5 ${post ? "" : "xl:grid-cols-[minmax(0,1fr)_340px]"}`}>
      <div className="grid min-w-0 gap-5">
        <section className="print:hidden">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3"><h2 className="mr-auto max-w-[24ch] text-[30px] font-semibold leading-[1.08] tracking-[-.03em] sm:text-[36px]">{s?.name || monthName(month)}</h2><Switcher label="How to see it" items={[["board", "Storyboard"], ["shoot", "Shoot list"]] as const} value={view} onChange={setView} /></div>
          {(s?.message || s?.bigIdea) && <p className="mt-2 max-w-[70ch] text-[15.5px] leading-relaxed text-[#333]">{s.message || s.bigIdea}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-4">
            <Steps items={[["Written", `${wrote} of ${posts.length}`, wrote === posts.length], ["Client", plan.status === "approved" ? "Said yes" : plan.status === "changes" ? "Wants changes" : waiting ? "Reading it" : plan.drafted ? "Agreed elsewhere" : "Not sent", plan.status === "approved" || plan.drafted], ["In Schedule", inSched ? `${inSched} of ${posts.length}` : "Not yet", inSched === posts.length], ["Live", liveN ? `${liveN} of ${posts.length}` : "Not yet", liveN === posts.length]]} />
            <div className="flex flex-wrap gap-2 max-sm:w-full">
              {writing.length > 0 ? <span role="status" className="inline-flex h-11 items-center gap-2.5 rounded-xl bg-[#FFF6C4] px-4 text-[14px] font-medium"><Spin />Writing {writing.length} {writing.length === 1 ? "post" : "posts"}</span>
                : unwritten.length ? <Btn skin="yellow" disabled={!!busy} onClick={() => void write(plan.id, unwritten)}>Write {unwritten.length} {unwritten.length === 1 ? "post" : "posts"}</Btn>
                : plan.status === "changes" ? <><Btn skin="yellow" busy={busy === "fix" && "Changing them"} disabled={!!busy} onClick={() => void fix()}>Make their changes</Btn><Btn disabled={!!busy} onClick={() => setSending(true)}>Send again</Btn></>
                : inSched === posts.length || (plan.drafted && !posts.some((p) => !p.postId && (p.date ?? "") > lagosToday())) ? <a href="/schedule" className="inline-flex h-11 items-center rounded-xl bg-[#0E0E0E] px-4 text-[14px] font-medium text-white">Open Schedule</a>
                : plan.status === "approved" ? <Btn skin="yellow" busy={busy === "schedule" && "Adding them"} disabled={!!busy} onClick={() => void toSchedule()}>Put it in Schedule</Btn>
                : waiting ? <><Btn onClick={() => setSending(true)}>Share the link again</Btn><Btn skin="black" busy={busy === "schedule" && "Adding them"} disabled={!!busy} onClick={() => void toSchedule(undefined, true)}>They said yes</Btn></>
                : <Btn skin="yellow" disabled={!!busy} onClick={() => setSending(true)}>Send to {label.length > 16 ? "the client" : label}</Btn>}
              <div className="relative"><Btn aria-label="More" aria-expanded={menu} className="!w-11 !px-0" onClick={() => setMenu(!menu)}><Icon n="more" /></Btn>{menu && <><button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-20 cursor-default" onClick={() => setMenu(false)} /><div role="menu" className="absolute right-0 z-30 mt-2 w-[250px] rounded-2xl border border-[#E6E6E6] bg-white p-1.5 shadow-[0_12px_36px_rgba(0,0,0,.14)] [&_button]:flex [&_button]:h-11 [&_button]:w-full [&_button]:items-center [&_button]:rounded-xl [&_button]:px-3 [&_button]:text-left [&_button]:text-[14px] [&_button]:font-medium hover:[&_button]:bg-[#F4F4F4]" onClick={() => setMenu(false)}>
                <button type="button" role="menuitem" onClick={() => void run("add", async () => { const last = order.length ? posts[order[order.length - 1]].date! : lagosToday(), min = new Date(Date.parse(lagosToday()) + 2 * 86_400_000).toISOString().slice(0, 10); const r = await act<{ index: number }>({ action: "add", date: last > min ? last : min, idea: "A new post. Say what it is about.", hook: "" }); reload(); setSel(r.index); })}>Add a post</button>
                {!plan.drafted && !waiting && <button type="button" role="menuitem" onClick={() => void toSchedule()}>Skip the client, go to Schedule</button>}
                <button type="button" role="menuitem" onClick={() => { if (window.confirm(`Plan ${monthName(month)} again? This plan stays saved, and posts already in Schedule are not touched.`)) put((d) => ({ ...d, plan: null })); }}>Plan this month again</button></div></>}</div>
            </div>
          </div>
          {plan.note && plan.status === "changes" && <p className="mt-4 rounded-xl bg-[#FFF1EE] px-4 py-3 text-[14.5px] leading-relaxed text-[#7A1F14]"><b className="font-semibold">{label} said:</b> {plan.note}</p>}
          <button type="button" onClick={() => setThought(!thought)} aria-expanded={thought} className={`mt-2 inline-flex h-10 items-center text-[14px] font-medium underline underline-offset-4 ${post ? "" : "xl:hidden"}`}>{thought ? "Hide the thinking" : "See the thinking"}</button>
          {thought && <div className={`mt-2 rounded-[20px] border border-[#E6E6E6] bg-white p-5 ${post ? "" : "xl:hidden"}`}><Thinking s={s} posts={posts} /></div>}
        </section>

        {view === "shoot" ? <Shoot posts={posts} label={label} month={monthName(month)} onTick={(i, v) => void savePost(i, { filmed: v })} onOpen={setSel} />
          : <div className="grid gap-8">{weeks.map((w, wi) => <section key={w.start} aria-label={`Week ${wi + 1}`}><div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5"><h3 className="text-[16px] font-semibold">{day(w.start, { day: "numeric", month: "short" })} to {day(w.end, { day: "numeric", month: "short" })}</h3>{s?.weeks[wi]?.focus && <p className="text-[14.5px] text-[#555]">{s.weeks[wi].focus}</p>}</div>
            <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${post ? "xl:grid-cols-4" : "md:grid-cols-4 2xl:grid-cols-5"}`}>{w.posts.map((i) => <Cover key={i} p={posts[i]} live={posts[i].postId ? data.live[posts[i].postId!] : undefined} fb={plan.feedback[String(i)]} on={sel === i} writing={writing.includes(i) || busy === `w:${i}`} onClick={() => setSel(sel === i ? null : i)} />)}</div></section>)}</div>}
      </div>

      {post && sel !== null ? <><button type="button" aria-hidden tabIndex={-1} onClick={() => setSel(null)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" /><aside aria-label="The post" className="overflow-hidden border-[#E0E0E0] bg-white max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:h-[92dvh] max-lg:rounded-t-[22px] lg:fixed lg:inset-y-0 lg:right-0 lg:z-30 lg:w-[400px] lg:border-l print:hidden"><PostPanel key={`${sel}:${post.written}:${post.hook}:${post.caption?.length}:${post.visual?.length}`} post={post} index={sel} live={post.postId ? data.live[post.postId] : undefined} feedback={plan.feedback[String(sel)]} facts={facts} locked={waiting} busy={busy || (writing.includes(sel) ? `w:${sel}` : "")} onSave={savePost} onRewrite={(i, n) => void rewrite(i, n)} onScript={(i) => void script(i)} onSchedule={(i) => void toSchedule(i)} onRemove={(i) => void remove(i)} onClose={() => setSel(null)} onStep={step} /></aside></>
        : <aside aria-label="The thinking" className="sticky top-0 hidden rounded-[20px] border border-[#E6E6E6] bg-white p-6 xl:block print:hidden"><Thinking s={s} posts={posts} /></aside>}
    </div>}
    {sending && data && plan && <Sender data={data} plan={plan} onClose={closeSending} onSent={(text) => { setSending(false); setSay({ text }); reload(); }} />}
  </div>;
}

function Steps({ items }: { items: [string, string, boolean][] }) {
  return <ol className="grid min-w-0 flex-1 basis-[420px] grid-cols-4 gap-1.5">{items.map(([t, v, on]) => <li key={t} className="min-w-0"><span className={`block h-1.5 rounded-full ${on ? "bg-[#0E0E0E]" : /^\d/.test(v) || /Reading|changes/.test(v) ? "bg-[#FFD701]" : "bg-[#DDD]"}`} /><span className="mt-2 block truncate text-[13px] text-[#666]">{t}</span><b className="block truncate text-[14px] font-medium">{v}</b></li>)}</ol>;
}

/** A planned post as people will meet it: its first line, big, or its real picture once there is one. */
function Cover({ p, live, fb, on, writing, onClick }: { p: StudioPost; live?: Live; fb?: { reaction: string }; on: boolean; writing: boolean; onClick: () => void }) {
  const step = stepOf(p, live, fb), idea = step === "idea", reel = /reel|video/i.test(p.format ?? ""), story = /story/i.test(p.format ?? ""), line = (p.hook || p.idea || "").trim();
  const skin = live?.thumb ? "bg-[#111] text-white" : idea || writing ? "border border-dashed border-[#BDBDBD] bg-white text-[#555]" : reel ? "bg-[#0E0E0E] text-white" : story ? "bg-[#FFE97A]" : /photo/i.test(p.format ?? "") ? "bg-[#E4E2DC]" : "border border-[#DCDCDC] bg-white";
  const size = line.length > 92 ? "text-[13.5px]" : line.length > 58 ? "text-[15px]" : "text-[17px]";
  const tone = step === "live" ? "text-[#1F7A3A]" : step === "changes" || step === "failed" ? "text-[#B3261E]" : step === "schedule" ? "text-[#8A5A00]" : "text-[#555]";
  return <button type="button" onClick={onClick} aria-pressed={on} className="group min-w-0 rounded-2xl text-left outline-offset-4">
    <span className={`relative flex aspect-[4/5] flex-col overflow-hidden rounded-2xl p-3.5 transition-shadow ${skin} ${on ? "shadow-[0_0_0_3px_#FFD701,0_0_0_5px_#0E0E0E]" : "group-hover:shadow-[0_10px_26px_rgba(0,0,0,.13)]"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {live?.thumb && <><img src={live.thumb} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /><span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/35" /></>}
      <span className="relative flex items-center justify-between text-[12.5px] font-medium"><span>{day(p.date, { weekday: "short", day: "numeric" })}</span><Icon n={formatIcon(p.format)} size={17} /></span>
      {writing ? <span className="relative mt-auto grid gap-2"><span className="h-3 w-full animate-pulse rounded bg-[#E6E6E6]" /><span className="h-3 w-4/5 animate-pulse rounded bg-[#E6E6E6]" /><span className="h-3 w-1/2 animate-pulse rounded bg-[#E6E6E6]" /></span> : <span className={`relative mt-auto line-clamp-6 break-words font-semibold leading-[1.22] tracking-[-.01em] ${size} ${idea ? "!font-medium" : ""}`}>{line}</span>}
    </span>
    <span className={`mt-2 flex items-center justify-between gap-2 px-0.5 text-[13px] ${tone}`}><span className="truncate">{writing ? "Writing" : step === "live" && live?.reach != null ? `${short(live.reach)} reached` : STEP_NAME[step]}</span>{p.script && <span title="Has a script" className="text-[#555]"><Icon n="film" size={15} /></span>}</span>
  </button>;
}

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-1.5 mt-5 text-[14px] font-semibold first:mt-0">{children}</h3>;
function Thinking({ s, posts }: { s: Strategy | null; posts: StudioPost[] }) {
  const mix = mixOf(posts), any = mix.some((m) => m.count), SHADE = ["#0E0E0E", "#FFD701", "#BDBDBD"];
  if (!s) return <p className="text-[14px] leading-relaxed text-[#555]">This plan was made before the studio kept its reasons. Plan the month again to see them.</p>;
  return <div className="text-[14px] leading-relaxed text-[#333] [&_h3]:text-[#0E0E0E]">
    {s.message && s.bigIdea && <><H>The idea</H><p>{s.bigIdea}</p></>}
    <H>Who we are talking to</H><p>{s.audience}</p>
    {any && <><H>What the posts are for</H><div className="mt-2 flex h-3 gap-[3px] overflow-hidden rounded-full" role="img" aria-label={mix.map((m) => `${m.name} ${m.pct}%`).join(", ")}>{mix.map((m, i) => m.count > 0 && <span key={m.id} style={{ width: `${m.pct}%`, background: SHADE[i] }} />)}</div><ul className="mt-2.5 grid gap-1.5">{mix.map((m, i) => <li key={m.id} className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: SHADE[i] }} /><span className="flex-1">{m.name}</span><b className="font-medium tabular-nums">{m.count}</b></li>)}</ul></>}
    {!!s.learned?.length && <><H>What their numbers told us</H><ul className="grid gap-1.5">{s.learned.map((l) => <li key={l}>{l}</li>)}</ul></>}
    {!s.learned?.length && s.whyNow && <><H>Why now</H><p>{s.whyNow}</p></>}
    {!!s.needs?.length && <><H>What we need from them</H><ul className="grid gap-1.5">{s.needs.map((l) => <li key={l} className="flex gap-2.5"><i className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFD701]" />{l}</li>)}</ul></>}
    {s.kpis.length > 0 && <><H>How we will know it worked</H><dl className="grid gap-1.5">{s.kpis.map((k) => <div key={k.metric} className="flex items-baseline justify-between gap-4"><dt>{k.metric}</dt><dd className="text-right font-medium text-[#0E0E0E]">{k.target}</dd></div>)}</dl></>}
    {s.watchOut.length > 0 && <><H>Be careful with</H><ul className="grid gap-1.5">{s.watchOut.map((l) => <li key={l}>{l}</li>)}</ul></>}
  </div>;
}

/** Sends the month: turns it on in their private page and hands over the message to go with it. */
function Sender({ data, plan, onClose, onSent }: { data: MonthData; plan: Plan; onClose: () => void; onSent: (t: string) => void }) {
  const s = plan.strategy, needs = s?.needs?.length ? `\n\nTo make it, we need from you:\n${s.needs.map((n) => `• ${n}`).join("\n")}` : "";
  const [text, setText] = useState(`${s?.pitch || `Your ${monthName(data.month)} content plan is ready.`}${needs}`);
  const [busy, setBusy] = useState("");
  const [say, setSay] = useState<Note>(null);
  const brackets = plan.posts.filter((p) => /\[[^\]]+\]/.test(`${p.hook} ${p.caption}`)).length;
  async function go(how: "whatsapp" | "copy") {
    setBusy(how); setSay(null);
    // Opened before the wait, or the browser treats it as a pop-up and blocks it.
    const tab = how === "whatsapp" ? window.open("", "_blank") : null;
    try {
      let token = data.portal;
      if (!token) { const l = await send<{ id: string; token: string; enabled: boolean }>("/api/portal/links", { instagramAccountId: data.client.id, clientName: data.client.label }); token = l.token; if (!l.enabled) throw new Error("Their private page is switched off. Turn it on in Clients, then send this."); }
      await send("/api/studio", { client: data.client.id, action: "send", planId: plan.id });
      const full = `${text.trim()}\n\nRead it and say yes here: ${window.location.origin}/portal/${token}`;
      if (tab) tab.location.href = `https://wa.me/?text=${encodeURIComponent(full)}`; else await copyText(full);
      onSent(how === "copy" ? "Copied. Paste it to the client. You get an email when they answer." : "WhatsApp is open with the message. You get an email when they answer.");
    } catch (e) { tab?.close(); setSay({ bad: true, text: err(e) }); setBusy(""); }
  }
  return <Window title={`Send ${monthName(data.month)} to ${data.client.label}`} sub="They read every post on their private page, like it or ask for a change, and say yes. No login." onClose={onClose} foot={<><Btn busy={busy === "copy" && "Copying"} disabled={!!busy} onClick={() => void go("copy")}>Copy the message</Btn><Btn skin="yellow" busy={busy === "whatsapp" && "Opening"} disabled={!!busy} onClick={() => void go("whatsapp")}>Send on WhatsApp</Btn></>}>
    {brackets > 0 && <p className="mb-3 rounded-xl bg-[#FFF8DC] px-3.5 py-3 text-[14px]">{brackets} {brackets === 1 ? "post has" : "posts have"} something in [brackets] for the client to fill. That is fine to send if you ask them for it.</p>}
    <label className="text-[14px] font-semibold">Your message<textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} className="mt-2 w-full rounded-xl border border-[#D6D6D6] px-3.5 py-3 text-[14.5px] font-normal leading-relaxed outline-none focus:border-[#0E0E0E]" /></label><p className="mt-1.5 text-[13.5px] text-[#666]">Their link is added at the end.</p>{say && <div className="mt-3"><Say say={say} /></div>}
  </Window>;
}
