"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Logo, NAMES, Pretty, Switch, Tick, useLoad, type Net } from "@/components/flows/ui";
import { DESK, PUBLIC_ONLY } from "@/lib/flows/preview";
import { type Flow, type FlowPlatform } from "@/lib/flows/types";
import { onClientChange, readClient } from "@/lib/client-selection";

type Ig = { id: string; name: string; keywords: string[]; matchAnyWord: boolean; matchAnyPost: boolean; pendingNextReel: boolean; dmMessage: string; isActive: boolean; instagramAccountId: string; instagramAccount: { username: string }; analytics: { sent: number; failed: number; clicks: number } };
type Info = { flows: Flow[]; targets: { platform: FlowPlatform; clientId: string | null; connectionId: string; name: string }[]; gates: Record<FlowPlatform, { open: boolean; why: string }>; canApprove: boolean };
type Row = { key: string; kind: "instagram" | "flow"; id: string; net: Net; client: string | null; name: string; words: string[]; where: string; says: string; people: number; failed: number; on: boolean; state: string; account: string; error: string };

const MOMENTS: Partial<Record<Net, [string, string][]>> & { all: [string, string][] } = {
  all: [["comment", "comments a word"]],
  facebook: [["comment", "comments a word"], ["message", "messages your Page"]],
  whatsapp: [["first", "messages for the first time"], ["word", "messages a word"], ["late", "messages after hours"]],
  telegram: [["start", "opens your bot"], ["word", "sends a word"]],
  threads: [["comment", "replies with a word"]],
  linkedin: [["comment", "comments"]],
  x: [["mention", "mentions you"]],
};
const GOALS: [string, string][] = [["price", "send the price list"], ["link", "send a link"], ["guide", "send a guide"], ["questions", "ask what they need"], ["person", "bring in a person"]];
const ORDER: Net[] = ["instagram", "whatsapp", "telegram", "linkedin", "facebook", "threads", "youtube", "tiktok", "x"];

export default function Home() {
  const router = useRouter();
  const ig = useLoad<Ig[]>("/api/automations");
  const info = useLoad<Info>("/api/flows");
  const review = useLoad<{ items: { id: string; review: string; note: string; builtBy: string }[] }>("/api/flows/instagram");
  const desk = useLoad<{ id: number }[]>("/api/flows/desk");
  const [net, setNet] = useState<Net>("instagram");
  const [moment, setMoment] = useState("comment");
  const [goal, setGoal] = useState("price");
  const [only, setOnly] = useState<Net | "all">("all");
  const [show, setShow] = useState<"on" | "off">("on");
  const [q, setQ] = useState("");
  const [client, setClient] = useState("all");
  const [busy, setBusy] = useState("");
  const [menu, setMenu] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => { const c = readClient(); if (c) queueMicrotask(() => setClient(c)); return onClientChange(setClient); }, []);
  // Old links such as /campaigns?platform=whatsapp open with that platform chosen.
  useEffect(() => { const p = new URLSearchParams(window.location.search).get("platform") as Net | null; if (p && ORDER.includes(p)) queueMicrotask(() => { setNet(p); setMoment((MOMENTS[p] ?? MOMENTS.all)[0][0]); setOnly(p); }); }, []);

  const waiting = useMemo(() => new Map((review.data?.items ?? []).map((i) => [i.id, i.review])), [review.data]);
  const rows = useMemo<Row[]>(() => {
    const a = (ig.data ?? []).map((x): Row => ({ key: `i${x.id}`, kind: "instagram", id: x.id, net: "instagram", client: x.instagramAccountId, name: x.name, words: x.matchAnyWord ? ["any word"] : x.keywords, where: x.matchAnyPost ? "any post" : x.pendingNextReel ? "your next reel" : "one post", says: x.dmMessage, people: x.analytics.sent, failed: x.analytics.failed, on: x.isActive, state: waiting.get(x.id) === "waiting" ? "Waiting to be checked" : waiting.get(x.id) === "sent_back" ? "Sent back" : x.isActive ? "On" : "Paused", account: `@${x.instagramAccount.username}`, error: "" }));
    const names = new Map((info.data?.targets ?? []).map((t) => [t.connectionId, t.name]));
    const b = (info.data?.flows ?? []).map((f): Row => {
      const t = f.config.trigger;
      const moments = { start: "opens the bot", join: "joins the group", mention: "mentions you", message: t.when === "first" ? "first message" : t.when === "after_hours" ? "after hours" : t.when === "any" ? "any message" : "", comment: DESK.includes(f.platform) ? "every comment" : "" }[t.kind];
      return { key: `f${f.id}`, kind: "flow", id: f.id, net: f.platform, client: f.clientId, name: f.name, words: t.anyWord ? ["any word"] : moments ? [moments] : t.words, where: t.kind === "comment" ? (t.scope === "any" ? "any post" : t.scope === "next" ? "Your next post" : "One post") : NAMES[f.platform], says: DESK.includes(f.platform) ? "A reply is written and waits for a person" : PUBLIC_ONLY.includes(f.platform) ? f.config.publicReplies[0] ?? "" : f.config.message.text, people: f.people, failed: f.failed, on: f.status === "on", state: { on: "On", paused: "Paused", review: "Waiting to be checked", draft: f.note ? "Sent back" : "Draft" }[f.status], account: names.get(f.connectionId) ?? "", error: f.lastError };
    });
    return [...a, ...b].filter((r) => client === "all" || !r.client || r.client === client).sort((x, y) => y.people - x.people);
  }, [ig.data, info.data, waiting, client]);

  const tab = rows.filter((r) => (show === "on") === r.on);
  const list = tab.filter((r) => (only === "all" || r.net === only) && (!q.trim() || `${r.name} ${r.words.join(" ")} ${r.says} ${r.account}`.toLowerCase().includes(q.trim().toLowerCase())));
  const toCheck = rows.filter((r) => r.state === "Waiting to be checked").length;
  const used = ORDER.filter((n) => tab.some((r) => r.net === n));
  const has = (n: Net) => (n === "instagram" ? true : !!info.data?.targets.some((t) => t.platform === n && (client === "all" || !t.clientId || t.clientId === client)));

  async function change(r: Row, what: "toggle" | "copy" | "delete") {
    setMenu(""); setErr("");
    if (what === "delete" && !window.confirm(`Delete “${r.name}”? This cannot be undone.`)) return;
    setBusy(r.key);
    try {
      if (r.kind === "instagram") {
        if (what === "toggle") await api(`/api/automations?id=${r.id}`, { method: "PATCH", body: { isActive: !r.on } });
        else if (what === "copy") await api(`/api/automations/duplicate?id=${r.id}`, { method: "POST" });
        else await api(`/api/automations?id=${r.id}`, { method: "DELETE" });
        ig.reload();
      } else {
        if (what === "delete") await api(`/api/flows?id=${r.id}`, { method: "DELETE" });
        else await api("/api/flows", { method: "PATCH", body: { id: r.id, action: what === "copy" ? "copy" : r.on ? "pause" : "on" } });
        info.reload();
      }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  const edit = (r: Row) => (r.kind === "instagram" ? `/campaigns/${r.id}/edit` : `/campaigns/flow?id=${r.id}`);
  const build = () => router.push(net === "instagram" ? `/campaigns/new?goal=${goal}` : `/campaigns/flow?platform=${net}&moment=${moment}&goal=${goal}`);
  const moments = MOMENTS[net] ?? MOMENTS.all;
  const tell = (n: Net): { text: string; ok: boolean | null; act: string } => {
    const mine = rows.filter((r) => r.net === n && r.on).length;
    if (n === "instagram") return { text: mine ? `${mine} running` : "Ready", ok: mine ? true : null, act: "Build" };
    const g = info.data?.gates[n as FlowPlatform];
    if (g && !g.open) return { text: { facebook: "Waiting for Meta", threads: "Waiting for Meta", youtube: "Waiting for Google", tiktok: "Build now, turn on later", x: "Costs money to run" }[n as string] ?? "", ok: false, act: "Build" };
    if (!has(n)) return { text: n === "telegram" ? "Needs a bot, about 2 minutes" : "Not connected yet", ok: null, act: "Connect" };
    return { text: mine ? `${mine} running` : n === "linkedin" ? "Replies with one tap" : "Build your first one", ok: mine ? true : null, act: "Build" };
  };

  return (
    <div className="fx pb-10">
      <div className="fx-row fx-wrap mb-6">
        <h1>Automations</h1><span className="fx-sp" />
        {toCheck > 0 && <Link href="/campaigns/review" className="fx-btn sm">{toCheck} to check</Link>}
        <Link href="/campaigns/starters" className="fx-btn w sm">Ready-made</Link>
        <Link href="/campaigns/conversations" className="fx-btn w sm">Conversations{desk.data?.length ? `, ${desk.data.length}` : ""}</Link>
      </div>

      <section className="fx-dark p-6 sm:p-9 lg:px-12 lg:py-11" aria-label="Build an automation">
        <p className="fx-sent">When someone <Pick value={moment} onChange={setMoment} options={moments} label="What they do" /> on <Pick value={net} onChange={(v) => { setNet(v as Net); setMoment((MOMENTS[v as Net] ?? MOMENTS.all)[0][0]); }} options={ORDER.map((n): [string, string] => [n, NAMES[n]])} label="Platform" icon={<Logo id={net} size={28} />} />,<br className="hidden lg:block" />{DESK.includes(net as FlowPlatform) ? <> write me a reply to send.</> : <> answer them and <Pick value={goal} onChange={setGoal} options={GOALS} label="What to send" yellow /></>}</p>
        <div className="fx-row fx-wrap mt-6" style={{ gap: 18 }}><button type="button" className="fx-btn" style={{ minHeight: "calc(54px*var(--k))", padding: "calc(0px*var(--k)) calc(28px*var(--k))", fontSize: "calc(17px*var(--f))" }} onClick={build}>Build this</button><span style={{ color: "#D0D0D0" }}>Tap any part to change it. You see every message before it goes live.</span></div>
      </section>

      <div className="mt-8 grid gap-8 2xl:grid-cols-[minmax(0,1fr)_280px]">
        <section aria-label="Your automations">
          <div className="fx-row fx-wrap mb-4" style={{ gap: 9 }}>
            <span className="fx-seg"><button type="button" aria-pressed={show === "on"} onClick={() => setShow("on")}>Running, {rows.filter((r) => r.on).length}</button><button type="button" aria-pressed={show === "off"} onClick={() => setShow("off")}>Not running, {rows.filter((r) => !r.on).length}</button></span>
            {used.length > 1 && <button type="button" className="fx-pill" aria-pressed={only === "all"} onClick={() => setOnly("all")}>All</button>}
            {used.map((n) => <button key={n} type="button" className="fx-pill" aria-pressed={only === n} aria-label={NAMES[n]} onClick={() => setOnly(only === n ? "all" : n)}><span className={only === n ? "rounded-md bg-white p-0.5" : ""}><Logo id={n} size={19} /></span>{tab.filter((r) => r.net === n).length}</button>)}
            <span className="fx-sp" />{rows.length > 6 && <input className="fx-in" style={{ width: "calc(210px*var(--k))", padding: "calc(9px*var(--k)) calc(14px*var(--k))" }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find one" aria-label="Find an automation" />}
          </div>
          {err && <p className="fx-note bad mb-3" role="alert">{err}</p>}
          {(ig.error || info.error) && <p className="fx-note bad mb-3">{ig.error || info.error} <button className="fx-link" onClick={() => { ig.reload(); info.reload(); }}>Try again</button></p>}
          {ig.loading || info.loading ? <div className="grid gap-2.5" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="fx-card h-[calc(92px*var(--k))] animate-pulse" />)}</div>
            : !list.length ? <div className="fx-card p-10 text-center"><h2>{q || only !== "all" ? "Nothing matches that" : show === "on" ? "Nothing is running yet" : "Everything is running"}</h2><p className="fx-g mx-auto mt-2 max-w-md">{show === "on" ? "Build one above, or start from a ready-made one and change the words." : "Paused ones and drafts show up here."}</p>{show === "on" && <Link href="/campaigns/starters" className="fx-btn mt-5">See ready-made ones</Link>}</div>
            : <div className="grid gap-2.5">{list.map((r) => (
              <article key={r.key} className="fx-conv" style={{ position: "relative", zIndex: menu === r.key ? 5 : undefined }}>
                <Logo id={r.net} size={27} />
                <div className="min-w-0"><Link href={edit(r)} className="flex flex-wrap gap-1.5">{r.words.slice(0, 2).map((w) => <span key={w} className="max-w-full truncate rounded-[calc(13px*var(--k))] bg-[#EDEDED] px-2.5 py-1.5 text-[calc(14.5px*var(--f))] leading-tight"><mark>{w}</mark></span>)}{r.words.length > 2 && <span className="fx-s fx-g self-center">+{r.words.length - 2}</span>}</Link><div className="fx-s fx-g mt-1 truncate">{r.name}, {r.where}</div></div>
                <svg className="line" width="56" height="12" aria-hidden><path d="M6 6H50" stroke="#FFD700" strokeWidth="3" /><circle cx="6" cy="6" r="4.5" fill="#FFD700" /><circle cx="50" cy="6" r="4.5" fill="#FFD700" /></svg>
                <div className="say min-w-0"><Link href={edit(r)} className="fx-say"><span><Pretty text={r.says || "No message yet"} /></span></Link>{(r.state !== "On" && r.state !== "Paused") && <div className="fx-s mt-1 fx-b">{r.state}</div>}{r.error && r.on && <div className="fx-s mt-1" style={{ color: "#9A2D00" }}>{r.error}</div>}<div className="numm fx-s fx-g mt-1">{r.people ? `${r.people} ${r.people === 1 ? "person" : "people"} answered` : "Nobody yet"}</div></div>
                <Link href={`/campaigns/results?kind=${r.kind}&id=${r.id}`} className="num"><span className="fx-m text-[calc(21px*var(--f))]">{r.people}</span><span className="fx-s fx-g block">{r.people === 1 ? "person answered" : r.people ? "people answered" : "nobody yet"}</span></Link>
                <div className="fx-row" style={{ gap: 6 }}><Switch on={r.on} disabled={busy === r.key} label={`${r.name} is ${r.on ? "on" : "off"}`} onChange={() => void change(r, "toggle")} />
                  <div className="relative"><button type="button" aria-label={`More for ${r.name}`} aria-expanded={menu === r.key} className="grid h-10 w-8 place-items-center" onClick={() => setMenu(menu === r.key ? "" : r.key)}><svg width="5" height="20" aria-hidden><circle cx="2.5" cy="3" r="2.2" /><circle cx="2.5" cy="10" r="2.2" /><circle cx="2.5" cy="17" r="2.2" /></svg></button>
                    {menu === r.key && <><div className="fixed inset-0 z-10" onClick={() => setMenu("")} /><div className="absolute right-0 top-11 z-20 grid w-44 overflow-hidden rounded-2xl bg-white py-1.5 shadow-[0_12px_40px_#0003]">{[["Edit", () => router.push(edit(r))], ["Results", () => router.push(`/campaigns/results?kind=${r.kind}&id=${r.id}`)], ["Make a copy", () => void change(r, "copy")], ["Delete", () => void change(r, "delete")]].map(([t, fn]) => <button key={t as string} type="button" className="px-4 py-2.5 text-left font-medium hover:bg-[#F2F2F2]" style={t === "Delete" ? { color: "#9A2D00" } : undefined} onClick={fn as () => void}>{t as string}</button>)}</div></>}</div></div>
              </article>))}</div>}
          <Link href="/campaigns/instagram" className="fx-link mt-4 inline-block">Instagram links, clicks and importing from a file</Link>
        </section>

        <aside className="fx-card self-start p-6" aria-label="Platforms"><h2 className="mb-3">Where you can use it</h2><div className="grid gap-x-10 md:grid-cols-3 2xl:grid-cols-1">
          {ORDER.map((n) => { const s = tell(n); return <div key={n} className="fx-st"><Logo id={n} size={26} /><div className="fx-sp"><span className="fx-b">{NAMES[n]}</span><div className="fx-s fx-g">{s.text}</div></div>{s.ok !== null && <Tick ok={s.ok} />}<Link className="fx-link fx-s" aria-label={`${s.act} ${NAMES[n]}`} href={s.act === "Connect" ? "/clients" : n === "instagram" ? "/campaigns/new" : `/campaigns/flow?platform=${n}`}>{s.act}</Link></div>; })}</div>
        </aside>
      </div>
    </div>
  );
}

export function Pick({ value, onChange, options, label, icon, yellow }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string; icon?: React.ReactNode; yellow?: boolean }) {
  return <span className={`fx-pick${yellow ? " y" : ""}`}>{icon}<span>{options.find((o) => o[0] === value)?.[1] ?? options[0][1]}</span><select value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></span>;
}
