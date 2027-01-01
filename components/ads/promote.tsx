"use client";

/* eslint-disable @next/next/no-img-element */
/** Promote Instagram posts: tap the posts, set the money, create it switched off. */
import { useEffect, useRef, useState } from "react";
import { cash } from "@/components/ads/ad-builder";
import { api, useLoad } from "@/components/flows/ui";
import type { PromotablePost, PromoteResult } from "@/lib/meta/promote";

type Page = { id: string; name: string; instagramId: string | null; instagram: string | null };
type Interest = { id: string; name: string; path?: string; size?: number | null };
const DAY = 86400000, KEY = "bliz.boostPage", MAX = 30;
const iso = (t: number) => new Date(t + 3600000).toISOString().slice(0, 10);
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const GOALS = [["messages", "Messages"], ["profile", "Profile visits"], ["engagement", "Likes"], ["reach", "More views"]] as const;
const PLACES = [["NG", "Nigeria"], ["GH", "Ghana"], ["GB", "United Kingdom"], ["US", "United States"], ["CA", "Canada"], ["KE", "Kenya"], ["ZA", "South Africa"], ["AE", "UAE"]] as const;

export function Promote({ account, accountName, currency, manage }: { account: string; accountName?: string; currency?: string; manage: () => void }) {
  const cur = currency ?? "NGN", sign = cur === "NGN" ? "₦" : cur;
  const pages = useLoad<Page[]>("/api/ads/pages");
  const list = (pages.data ?? []).filter((p) => p.instagramId);
  const [page, setPage] = useState("");
  const pg = list.find((p) => p.id === page) ?? (list.length === 1 ? list[0] : undefined);
  const posts = useLoad<PromotablePost[]>(pg ? `/api/ads/promote?instagramId=${pg.instagramId}` : null);
  const [picked, setPicked] = useState<Record<string, number | null>>({});
  const [goal, setGoal] = useState<string>("messages");
  const [total, setTotal] = useState(false);
  const [budget, setBudget] = useState(cur === "NGN" ? "5000" : "");
  const [start, setStart] = useState(() => iso(Date.now()));
  const [days, setDays] = useState(7);
  const [where, setWhere] = useState<string[]>(["NG"]);
  const [age, setAge] = useState<[number, number]>([18, 45]);
  const [name, setName] = useState("");
  const [likes, setLikes] = useState<Interest[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Interest[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<PromoteResult | null>(null);
  const [near, setNear] = useState(false);
  const form = useRef<HTMLDivElement>(null);

  useEffect(() => { try { const k = window.localStorage.getItem(KEY); if (k) queueMicrotask(() => setPage(k)); } catch { /* not remembered */ } }, []);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(() => { api<Interest[]>(`/api/ads/promote/interests?q=${encodeURIComponent(q)}`).then(setHits).catch(() => setHits([])); }, 350);
    return () => clearTimeout(t);
  }, [q]);
  const ready = !!posts.data;
  useEffect(() => {
    if (!form.current) return;
    const o = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "0px 0px -120px 0px" });
    o.observe(form.current);
    return () => o.disconnect();
  }, [ready]);

  const ids = Object.keys(picked), n = ids.length, money = Number(budget) || 0;
  const end = iso(new Date(`${start}T00:00:00Z`).getTime() + days * DAY);
  const all = total ? money : money * days;
  const floor = ids.reduce((t, k) => t + (picked[k] ?? 0), 0);
  const many = `${n} ${n === 1 ? "post" : "posts"}`;
  const choose = (id: string) => { setPage(id); setPicked({}); setDone(null); setErr(""); try { window.localStorage.setItem(KEY, id); } catch { /* not remembered */ } };
  const tap = (id: string) => { setDone(null); setPicked((p) => { const x = { ...p }; if (id in x) delete x[id]; else if (Object.keys(x).length < MAX) x[id] = null; return x; }); };
  const wrong = !n ? "Pick at least one post" : !(money > 0) ? "Say how much to spend" : !where.length ? "Pick at least one country" : age[0] < 18 || age[1] > 65 || age[0] > age[1] ? "Ages run from 18 to 65" : floor >= money && floor > 0 ? "The amounts set aside for single posts must stay below the budget" : "";

  async function create() {
    if (!pg || wrong) return;
    setBusy(true); setErr(""); setDone(null);
    try {
      setDone(await api<PromoteResult>("/api/ads/promote", { body: {
        accountId: account, pageId: pg.id, instagramId: pg.instagramId, name: name.trim() || `${pg.instagram ?? pg.name} | Promote ${many} | ${start}`, goal, budgetType: total ? "lifetime" : "daily", budget: money,
        startDate: start, endDate: end, countries: where, interests: likes.map(({ id, name }) => ({ id, name })), ageMin: age[0], ageMax: age[1], posts: ids.map((id) => ({ id, minSpend: picked[id] || null })),
      } }));
      setPicked({});
    } catch (e) { setErr(e instanceof Error ? e.message : "That did not work. Try again."); } finally { setBusy(false); }
  }

  if (!pages.data) return pages.error ? <div className="fx-card p-6"><b>We cannot see the clients’ Pages</b><p className="fx-g mt-1">{pages.error}</p></div> : <div className="fx-card h-40 animate-pulse" aria-label="Loading" />;
  if (!list.length) return <div className="fx-card p-6"><b>No Page with an Instagram account is shared yet</b><p className="fx-g mt-1">Connect Facebook again and tick the client’s Page and Instagram account.</p></div>;
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Client">
        {list.map((p) => <button key={p.id} type="button" className="fx-pill" aria-pressed={pg?.id === p.id} onClick={() => choose(p.id)}>{p.name}</button>)}
      </div>
      {!pg ? <div className="fx-card p-6"><b>Whose post is it?</b><p className="fx-g mt-1">Pick a client above and their posts show here.</p></div>
        : posts.error ? <div className="fx-card p-6"><b>We cannot see @{pg.instagram}’s posts</b><p className="fx-g mt-1">{posts.error}</p></div>
        : !posts.data ? <div className="fx-boost"><div className="fx-bg">{Array.from({ length: 8 }, (_, i) => <div key={i} className="fx-card animate-pulse" style={{ aspectRatio: "4/5" }} />)}</div></div>
        : <div className="fx-boost">
          <div className="fx-bg">
            {posts.data.map((p) => { const on = p.id in picked, no = p.eligible === false; return (
              <button key={p.id} type="button" className="fx-bp" aria-pressed={on} disabled={no} onClick={() => tap(p.id)} aria-label={`${on ? "Remove" : "Pick"}: ${p.caption.slice(0, 80) || "post with no caption"}`}>
                <span className="pic">{p.thumb ? <img src={p.thumb} alt="" loading="lazy" /> : null}<i aria-hidden>{on ? <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#000" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg> : null}</i></span>
                <span className="cap"><b>{p.caption || "No caption"}</b><span className="fx-s fx-g">{no ? `Instagram does not allow this one${p.reason ? `: ${p.reason}` : ""}` : `${p.type === "Image" ? "Picture" : p.type}, ${nice(p.timestamp.slice(0, 10))}`}</span></span>
              </button>); })}
            {!posts.data.length && <p className="fx-g">@{pg.instagram} has no posts yet.</p>}
          </div>
          <div ref={form} className="fx-card fx-bf">
            {done && <div className="fx-done"><b>{done.ads.filter((a) => a.adId).length} of {done.ads.length} {done.ads.length === 1 ? "post is" : "posts are"} ready, and switched off</b><p className="fx-s mt-1">Nothing is spent until you turn it on.</p>{done.ads.filter((a) => a.error).map((a) => <p key={a.postId} className="fx-s mt-1">One post was refused: {a.error}</p>)}<button type="button" className="fx-btn k sm mt-3" onClick={manage}>Go and turn it on</button></div>}
            <h2>{n ? `Promote ${many}` : "Pick a post to promote"}</h2>
            <p className="fx-l">What should it bring?</p>
            <div className="grid grid-cols-2 gap-2">{GOALS.map(([id, t]) => <button key={id} type="button" className="fx-ch" aria-pressed={goal === id} onClick={() => setGoal(id)}><b>{t}</b></button>)}</div>
            <div className="fx-l flex items-center justify-between gap-3"><span>How much?</span><span className="fx-seg"><button type="button" aria-pressed={!total} onClick={() => setTotal(false)}>A day</button><button type="button" aria-pressed={total} onClick={() => setTotal(true)}>In all</button></span></div>
            <label className="fx-amt"><span>{sign}</span><input inputMode="numeric" aria-label="Budget" value={budget ? Number(budget).toLocaleString("en-NG") : ""} placeholder="0" onChange={(e) => setBudget(e.target.value.replace(/[^0-9]/g, "").slice(0, 9))} /></label>
            {cur === "NGN" && <div className="mt-2 flex flex-wrap gap-2">{(total ? [20000, 50000, 100000] : [3000, 5000, 10000]).map((v) => <button key={v} type="button" className="fx-chip o" onClick={() => setBudget(String(v))}>{cash(v, cur)}</button>)}</div>}
            <p className="fx-l">For how long?</p>
            <div className="flex flex-wrap gap-2">{[3, 5, 7, 14, 30].map((d) => <button key={d} type="button" className="fx-pill soft" aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>)}</div>
            <p className="fx-l">Where?</p>
            <div className="flex flex-wrap gap-2">{PLACES.map(([c, t]) => <button key={c} type="button" className={`fx-chip ${where.includes(c) ? "y" : "o"}`} aria-pressed={where.includes(c)} onClick={() => setWhere((w) => w.includes(c) ? w.filter((x) => x !== c) : [...w, c])}>{t}</button>)}</div>
            <details className="fx-mr"><summary>More choices</summary>
              <div className="grid grid-cols-2 gap-3"><label><span className="fx-l">Youngest</span><input type="number" min={18} max={65} className="fx-in" value={age[0]} onChange={(e) => setAge([Number(e.target.value), age[1]])} /></label><label><span className="fx-l">Oldest</span><input type="number" min={18} max={65} className="fx-in" value={age[1]} onChange={(e) => setAge([age[0], Number(e.target.value)])} /></label></div>
              <label><span className="fx-l">People who like</span><input className="fx-in" value={q} placeholder="Small business, baking, fashion" onChange={(e) => setQ(e.target.value)} /></label>
              {q.trim().length > 1 && hits.length > 0 && <div className="fx-hits">{hits.filter((h) => !likes.some((i) => i.id === h.id)).map((h) => <button key={h.id} type="button" onClick={() => { setLikes((x) => [...x, h].slice(0, 25)); setQ(""); setHits([]); }}><b>{h.name}</b>{h.size ? <span className="fx-s fx-g"> up to {h.size.toLocaleString("en-NG")} people</span> : null}</button>)}</div>}
              {likes.length > 0 ? <div className="mt-2 flex flex-wrap gap-2">{likes.map((i) => <button key={i.id} type="button" className="fx-chip y" aria-label={`Remove ${i.name}`} onClick={() => setLikes((x) => x.filter((y) => y.id !== i.id))}>{i.name} ×</button>)}</div> : <p className="fx-s fx-g mt-1">Leave this empty and Meta finds the people.</p>}
              <label><span className="fx-l">Start on</span><input type="date" className="fx-in" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
              {n > 1 && <><p className="fx-l">Set money aside for one post</p>{ids.map((id) => { const p = posts.data!.find((x) => x.id === id); return <label key={id} className="mb-2 flex items-center gap-3">{p?.thumb ? <img src={p.thumb} alt="" className="h-10 w-10 flex-none rounded-lg object-cover" /> : null}<span className="fx-s min-w-0 flex-1 truncate">{p?.caption || "No caption"}</span><input type="number" min={0} className="fx-in" style={{ width: 110 }} placeholder={sign} value={picked[id] ?? ""} onChange={(e) => setPicked((x) => ({ ...x, [id]: e.target.value ? Number(e.target.value) : null }))} /></label>; })}</>}
              <label><span className="fx-l">Campaign name</span><input className="fx-in" value={name} placeholder="We fill this in for you" onChange={(e) => setName(e.target.value)} /></label>
            </details>
            <div className="fx-end"><div className="fx-sum"><span className="fx-s fx-g">{nice(start)} to {nice(end)}</span><b>{money ? `${total ? "" : "About "}${cash(all, cur)}` : "No budget yet"}</b></div>
            <p className="fx-s mb-3">Paid by the <b>{accountName ?? "chosen"}</b> ad account. Change it at the top if that is the wrong client.</p>
            {err && <p className="fx-bad" role="alert">{err}</p>}
            <button type="button" className="fx-btn w-full" disabled={busy || !!wrong} onClick={create}>{busy ? "Creating…" : "Create it, switched off"}</button>
            <p className="fx-s fx-g mt-2 text-center">{wrong || "You check it, then turn it on."}</p></div>
          </div>
          {n > 0 && !near && <button type="button" className="fx-btn fx-fab" onClick={() => form.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>{many}, set the budget</button>}
        </div>}
    </div>
  );
}
