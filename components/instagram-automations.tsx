"use client";

/** Every Instagram automation with its numbers: sent, tapped the link, not sent. */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Btn, copyText, Icon, Say, short, Switcher, Window } from "@/components/studio/kit";
import { Pick } from "@/components/people/shared";
import { useLoad } from "@/components/growth/ui";
import { readCache, writeCache } from "@/lib/client-cache";

type Auto = {
  id: string; name: string; postId: string | null; postUrl: string | null; pendingNextReel: boolean; matchAnyPost: boolean; keywords: string[]; matchAnyWord: boolean; dmMessage: string; requireFollow: boolean; isActive: boolean;
  instagramAccountId: string; instagramAccount: { username: string }; trackedLinks: { id: string; label: string | null; trackedUrl: string; _count: { clicks: number } }[]; analytics: { sent: number; failed: number; clicks: number; ctr: number };
};
type Account = { id: string; username: string; label?: string };
type Pictures = { thumbs: Record<string, string>; videos: Record<string, string> };
type Order = "sent" | "clicks" | "failed";

/** The same word typed in capitals and small letters is one word to a reader. */
export const wordsOf = (k: string[]) => [...new Set(k.map((w) => w.trim().toUpperCase()).filter(Boolean))];
const act = async (url: string, method: string, body?: object) => {
  const p = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).then((r) => r.json()).catch(() => null);
  if (!p?.success) throw new Error(p?.error ?? "That did not save. Check the internet and try again.");
};

export default function InstagramAutomations() {
  const { data, error, reload } = useLoad<Auto[]>("/api/automations");
  const [edits, setEdits] = useState<Record<string, boolean>>({}), [gone, setGone] = useState<string[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]), [client, setClient] = useState(""), [find, setFind] = useState(""), [show, setShow] = useState<"all" | "on" | "off">("all"), [by, setBy] = useState<Order>("sent");
  const [pics, setPics] = useState<Pictures>({ thumbs: {}, videos: {} }), [film, setFilm] = useState<Auto | null>(null), [drop, setDrop] = useState<Auto | null>(null), [menu, setMenu] = useState(""), [busy, setBusy] = useState(""), [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  useEffect(() => { void fetch("/api/instagram/accounts").then((r) => r.json()).then((p) => setAccounts(p?.data?.instagramAccounts ?? [])).catch(() => undefined); }, []);

  // Instagram's picture addresses run out, so they are asked for fresh and never saved with the automation.
  const owners = useMemo(() => [...new Set((data ?? []).filter((a) => a.postId).map((a) => a.instagramAccountId))].sort().join(","), [data]);
  useEffect(() => {
    if (!owners) return;
    let on = true;
    const key = `ig-media:${owners}`, old = readCache<Pictures>(key, 15 * 60_000);
    if (old.data) queueMicrotask(() => on && setPics(old.data!));
    void Promise.all(owners.split(",").map((id) => fetch(`/api/instagram/posts?instagramAccountId=${id}&limit=50`).then((r) => r.json()).then((p) => (p.success ? p.data : []) as { id: string; media_type?: string; media_url?: string; thumbnail_url?: string }[]).catch(() => []))).then((lists) => {
      if (!on) return;
      const next: Pictures = { thumbs: {}, videos: {} };
      for (const m of lists.flat()) { const t = m.thumbnail_url ?? m.media_url; if (t) next.thumbs[m.id] = t; if (m.media_type === "VIDEO" && m.media_url) next.videos[m.id] = m.media_url; }
      setPics(next); writeCache(key, next);
    });
    return () => { on = false; };
  }, [owners]);

  const nameOf = (u: string) => accounts.find((a) => a.username === u)?.label ?? `@${u}`, isOn = (a: Auto) => edits[a.id] ?? a.isActive;
  const q = find.trim().toLowerCase();
  const mine = (data ?? []).filter((a) => !gone.includes(a.id) && (!client || a.instagramAccountId === client));
  const list = mine.filter((a) => (show === "all" || isOn(a) === (show === "on")) && (!q || [a.name, a.dmMessage, ...a.keywords].some((x) => x.toLowerCase().includes(q)))).sort((a, b) => b.analytics[by] - a.analytics[by] || a.name.localeCompare(b.name));
  const sum = (k: Order) => mine.reduce((n, a) => n + a.analytics[k], 0), linked = mine.filter((a) => a.trackedLinks.length).reduce((n, a) => n + a.analytics.sent, 0);
  const running = mine.filter(isOn).length;

  async function doIt(a: Auto, what: "toggle" | "copy" | "delete") {
    setMenu(""); setBusy(a.id); setSay(null);
    const next = !isOn(a);
    if (what === "toggle") setEdits((e) => ({ ...e, [a.id]: next }));
    try {
      if (what === "toggle") await act(`/api/automations?id=${a.id}`, "PATCH", { isActive: next });
      if (what === "copy") { await act(`/api/automations/duplicate?id=${a.id}`, "POST"); reload(); setSay({ text: `Copied. The copy of ${a.name} is in the list.` }); }
      if (what === "delete") { await act(`/api/automations?id=${a.id}`, "DELETE"); setGone((g) => [...g, a.id]); setDrop(null); setSay({ text: `${a.name} is deleted.` }); }
    } catch (e) {
      if (what === "toggle") setEdits((x) => ({ ...x, [a.id]: !next }));
      setDrop(null); setSay({ bad: true, text: e instanceof Error ? e.message : "That did not save." });
    } finally { setBusy(""); }
  }
  const copy = async (text: string, what: string) => { setMenu(""); setSay((await copyText(text)) ? { text: `${what} copied.` } : { bad: true, text: `Your browser did not allow copying. Here it is: ${text}` }); };

  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    <header className="grid gap-4"><Link href="/campaigns" className="-ml-2 inline-flex h-10 w-max items-center gap-1 rounded-xl pl-1.5 pr-3 text-[14px] font-medium hover:bg-[#EFEFEF]"><Icon n="back" />Automations</Link>
      <div className="flex flex-wrap items-center gap-3"><div className="mr-auto"><h1 className="text-[28px] font-semibold tracking-[-.03em]">Instagram numbers</h1>{data && <p className="mt-0.5 text-[14.5px] text-[#555]">{running} of {mine.length} running</p>}</div>
        <div className="flex gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2"><Link href="/campaigns/import" className="inline-flex h-11 items-center justify-center rounded-xl border border-[#D6D6D6] bg-white px-4 text-[14px] font-medium hover:border-[#0E0E0E]">Add many from a file</Link><Link href="/campaigns/new" className="inline-flex h-11 items-center justify-center rounded-xl bg-[#FFD701] px-4 text-[14px] font-semibold hover:bg-[#F5CE00]">New automation</Link></div></div></header>

    {say && <Say say={say} onClose={() => setSay(null)} />}
    {error && <Say say={{ bad: true, text: error }} />}
    {!data && !error && <><div className="h-[104px] animate-pulse rounded-[20px] bg-white" aria-label="Loading" /><div className="h-[380px] animate-pulse rounded-[20px] bg-white" /></>}

    {data && data.length === 0 && <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><p className="text-[18px] font-semibold">No Instagram automations yet</p><p className="mx-auto mt-1.5 max-w-[44ch] text-[14.5px] leading-relaxed text-[#555]">Somebody comments a word, and they get your message. Make the first one and its numbers will show here.</p></div>}

    {data && data.length > 0 && <>
      <dl className="grid grid-cols-3 overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{([["sent", "Messages sent", sum("sent"), ""], ["clicks", "Tapped the link", sum("clicks"), !linked ? "No link sent yet" : !sum("clicks") ? "No taps yet" : `${Math.round((sum("clicks") / linked) * 100)}% of those sent a link`], ["failed", "Not sent", sum("failed"), sum("failed") ? "See why" : "Nothing failed"]] as const).map(([k, title, n, note]) => <div key={k} className="border-l border-[#EEE] px-4 py-4 first:border-0 sm:px-6"><dt className="text-[13.5px] text-[#555]">{title}</dt><dd className={`mt-1 text-[28px] font-semibold leading-none tracking-[-.03em] ${k === "failed" && n ? "text-[#8A1C1C]" : ""}`}>{short(n)}</dd>{note && <dd className="mt-1.5 text-[13px] text-[#666]">{k === "failed" && n ? <Link href="/logs" className="underline underline-offset-4">{note}</Link> : note}</dd>}</div>)}</dl>

      <div className="grid gap-2 sm:flex sm:flex-wrap"><label className="relative min-w-[220px] flex-1"><span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#777]"><Icon n="search" /></span><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a word, a name or a message" aria-label="Find an automation" className="h-11 w-full rounded-xl border border-[#D6D6D6] bg-white pl-10 pr-3 text-[14.5px] outline-none focus:border-[#0E0E0E]" /></label>
        <div className="grid grid-cols-2 gap-2 sm:flex"><Pick label="Client" value={client} on={!!client} onChange={setClient}><option value="">Every client</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label || a.username}</option>)}</Pick><Pick label="Order" value={by} onChange={(v) => setBy(v as Order)}><option value="sent">Most sent first</option><option value="clicks">Most taps first</option><option value="failed">Most not sent first</option></Pick></div>
        <Switcher label="Which ones" value={show} onChange={setShow} items={[["all", "All"], ["on", "Running"], ["off", "Paused"]] as const} /></div>

      {!list.length ? <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-12 text-center"><p className="text-[17px] font-semibold">Nothing matches that</p><Btn className="mt-4" onClick={() => { setFind(""); setClient(""); setShow("all"); }}>Show them all</Btn></div>
        : <ul className="rounded-[20px] border border-[#E6E6E6] bg-white">{list.map((a) => {
          const words = wordsOf(a.keywords), pic = a.postId ? pics.thumbs[a.postId] : undefined, video = a.postId ? pics.videos[a.postId] : undefined, on = isOn(a), results = `/campaigns/results?kind=instagram&id=${a.id}`;
          const where = a.matchAnyPost ? "any post" : a.pendingNextReel ? "waiting for the next reel" : a.postId ? "one post" : "no post chosen";
          return <li key={a.id} className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-3 border-b border-[#EEE] px-4 py-4 last:border-0 sm:px-5 lg:grid-cols-[52px_minmax(0,1fr)_270px_auto]">
            {pic ? <button type="button" aria-label={video ? `Play the reel for ${a.name}` : `Open the post for ${a.name}`} onClick={() => (video ? setFilm(a) : a.postUrl && window.open(a.postUrl, "_blank", "noopener"))} className="relative h-[52px] w-[52px] overflow-hidden rounded-xl bg-[#EEE]"><img src={pic} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />{video && <span className="absolute inset-0 grid place-items-center bg-black/25 text-white"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5.500v13l10.500-6.500z" /></svg></span>}</button>
              : <span aria-hidden className="grid h-[52px] w-[52px] place-items-center rounded-xl bg-[#F1F1F1] text-[#666]"><Icon n={a.pendingNextReel ? "reel" : "photo"} size={20} /></span>}
            <div className="min-w-0"><Link href={results} className="block truncate text-[16px] font-semibold hover:underline hover:underline-offset-4">{a.matchAnyWord ? "Any word" : words.slice(0, 2).join(", ") || a.name}{words.length > 2 && !a.matchAnyWord ? ` and ${words.length - 2} more` : ""}</Link><p className="truncate text-[14px] text-[#555]">{nameOf(a.instagramAccount.username)}, {where}{a.requireFollow ? ", must follow first" : ""}</p><p className="truncate text-[13.5px] text-[#666]">{a.dmMessage.replace(/\s*\{link\}/g, " (link)").replace(/\{username\}/g, "@name")}</p></div>
            <Link href={results} aria-label={`Results for ${a.name}`} className="order-last col-span-3 grid grid-cols-3 rounded-xl bg-[#F7F7F7] py-2.5 text-center hover:bg-[#F0F0F0] lg:order-none lg:col-span-1">{([["sent", a.analytics.sent], ["tapped", a.trackedLinks.length ? a.analytics.clicks : null], ["not sent", a.analytics.failed]] as const).map(([k, n]) => <span key={k}><b className={`block text-[17px] font-semibold leading-tight ${k === "not sent" && n ? "text-[#8A1C1C]" : ""}`}>{n === null ? "No link" : short(n)}</b><span className="text-[12.5px] text-[#666]">{k}</span></span>)}</Link>
            <div className="flex items-center gap-1"><button type="button" role="switch" aria-checked={on} aria-label={`${a.name} is ${on ? "running" : "paused"}`} disabled={busy === a.id} onClick={() => void doIt(a, "toggle")} className="grid h-11 w-[52px] place-items-center disabled:opacity-60"><span className={`relative h-[26px] w-[46px] rounded-full transition-colors ${on ? "bg-[#0E0E0E]" : "bg-[#C9C9C9]"}`}><span className={`absolute top-[3px] h-5 w-5 rounded-full transition-[left] ${on ? "left-[23px] bg-[#FFD701]" : "left-[3px] bg-white"}`} /></span></button>
              <div className="relative"><button type="button" aria-label={`More for ${a.name}`} aria-expanded={menu === a.id} onClick={() => setMenu(menu === a.id ? "" : a.id)} className="grid h-11 w-10 place-items-center rounded-xl hover:bg-[#F1F1F1]"><Icon n="more" /></button>
                {menu === a.id && <><button type="button" aria-label="Close" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu("")} /><div className="absolute right-0 top-11 z-20 w-60 rounded-2xl border border-[#E6E6E6] bg-white p-1.5 shadow-[0_12px_40px_rgba(0,0,0,.18)]">{([["Edit", `/campaigns/${a.id}/edit`], ["Results", results]] as const).map(([t, h]) => <Link key={t} href={h} className="flex h-11 items-center rounded-xl px-3 text-[14.5px] hover:bg-[#F5F5F5]">{t}</Link>)}{a.trackedLinks.map((l, i) => <button key={l.id} type="button" onClick={() => void copy(l.trackedUrl, "Link")} className="flex h-11 w-full items-center rounded-xl px-3 text-left text-[14.5px] hover:bg-[#F5F5F5]">Copy {a.trackedLinks.length > 1 ? `link ${i + 1}` : "the link we send"}</button>)}{a.postUrl && <button type="button" onClick={() => void copy(a.postUrl!, "Post address")} className="flex h-11 w-full items-center rounded-xl px-3 text-left text-[14.5px] hover:bg-[#F5F5F5]">Copy the post address</button>}<button type="button" onClick={() => void doIt(a, "copy")} className="flex h-11 w-full items-center rounded-xl px-3 text-left text-[14.5px] hover:bg-[#F5F5F5]">Make a copy</button><button type="button" onClick={() => { setMenu(""); setDrop(a); }} className="flex h-11 w-full items-center rounded-xl px-3 text-left text-[14.5px] text-[#8A1C1C] hover:bg-[#FDECEA]">Delete</button></div></>}</div></div>
          </li>; })}</ul>}
    </>}

    {film && <Window title={film.name} onClose={() => setFilm(null)} foot={film.postUrl && <a href={film.postUrl} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center rounded-xl border border-[#D6D6D6] px-4 text-[14px] font-medium hover:border-[#0E0E0E]">Open on Instagram</a>}><video src={pics.videos[film.postId ?? ""]} controls autoPlay loop playsInline className="mx-auto max-h-[66dvh] rounded-2xl bg-black" /></Window>}
    {drop && <Window title={`Delete ${drop.name}?`} sub="People who comment the word will get nothing. This cannot be undone. You can pause it instead." onClose={() => setDrop(null)} foot={<><Btn onClick={() => setDrop(null)}>Keep it</Btn><Btn skin="black" busy={busy === drop.id && "Deleting"} onClick={() => void doIt(drop, "delete")}>Delete</Btn></>}><p className="text-[14.5px] text-[#555]">{drop.analytics.sent ? `It has sent ${short(drop.analytics.sent)} messages so far.` : "It has not sent anything yet."}</p></Window>}
  </div>;
}
