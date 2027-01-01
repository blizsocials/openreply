"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Avatar, Back, Check, Choice, Field, keepMode, Logo, ModeSwitch, savedMode, Threads, useLoad, Words, type Mode, type Net } from "@/components/flows/ui";
import { Pick } from "@/components/flows/home";
import { checkPlan, emptyPlan, GOALS, goalOf, isSearch, NETWORK_NAMES, NETWORKS, planText, type Network, type Plan, type Version } from "@/lib/ads/plan";
import type { AdAccount } from "@/lib/meta/ads";
import { uploadVideo } from "@/lib/schedule/upload-video";

type Page = { id: string; name: string; instagramId: string | null; instagram: string | null };
type Saved = { id: string; network: Network; accountId: string; name: string; mode: Mode; config: Plan; status: string; campaignId: string };
type Formats = { mainLabel: string; accountCpr: number | null };
type People = { audiences: { id: string; name: string; kind: string; size: number | null; ready: boolean }[] };
export const ACCOUNT_KEY = "bliz.adAccount";
export const ICON: Record<Network, Net> = { meta: "facebook", google: "google", tiktok: "tiktok", snapchat: "snapchat", pinterest: "pinterest" };
const MANAGER: Record<Network, [string, string]> = { meta: ["Ads Manager", "https://adsmanager.facebook.com"], google: ["Google Ads", "https://ads.google.com"], tiktok: ["TikTok Ads Manager", "https://ads.tiktok.com"], snapchat: ["Snapchat Ads Manager", "https://ads.snapchat.com"], pinterest: ["Pinterest Ads", "https://ads.pinterest.com"] };
const LATER: Record<Exclude<Network, "meta">, string> = { google: "Google Ads is not connected yet. Save this and it is ready for the day it is, or copy it into Google Ads now.", tiktok: "TikTok Ads is not connected yet. Save this and it is ready for the day it is, or copy it into TikTok now.", snapchat: "Snapchat Ads is not connected yet. Save this and it is ready for the day it is, or copy it into Snapchat now.", pinterest: "Pinterest lets us prepare drafts only for now. Save this, then build it from the Pinterest page or copy it." };
const SPEND = [1000, 2000, 3000, 5000, 10000, 20000, 50000];
const DAYS = [3, 5, 7, 10, 14, 21, 30, 0];
const nid = () => `v${Math.random().toString(36).slice(2, 9)}`;
export const cash = (v: number, cur = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency: cur, maximumFractionDigits: v < 100 && v % 1 ? 2 : 0 }).format(v);
const blankVersion = (name: string): Version => ({ id: nid(), name, mediaUrl: "", kind: "image", text: "", headline: "", seconds: null, ratio: null, pinId: "" });

function measure(f: File): Promise<{ ratio: number | null; seconds: number | null }> {
  const url = URL.createObjectURL(f);
  return new Promise<{ ratio: number | null; seconds: number | null }>((done) => {
    if (f.type.startsWith("video")) { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => done({ ratio: v.videoHeight ? v.videoWidth / v.videoHeight : null, seconds: Number.isFinite(v.duration) ? v.duration : null }); v.onerror = () => done({ ratio: null, seconds: null }); v.src = url; }
    else { const i = new Image(); i.onload = () => done({ ratio: i.naturalWidth / i.naturalHeight, seconds: null }); i.onerror = () => done({ ratio: null, seconds: null }); i.src = url; }
  }).finally(() => URL.revokeObjectURL(url));
}

export default function AdBuilder({ network, id, idea, like }: { network?: string; id?: string; idea?: string; like?: string }) {
  const saved = useLoad<Saved>(id ? `/api/ads/plans?id=${id}` : null);
  if (saved.error) return <div className="fx p-8"><p className="fx-note bad">{saved.error} <Link className="fx-link" href="/ads">Back to ads</Link></p></div>;
  if (id && !saved.data) return <div className="fx grid min-h-[60vh] place-items-center"><p role="status">Opening the ad…</p></div>;
  const n = saved.data?.network ?? (NETWORKS.includes(network as Network) ? (network as Network) : "meta");
  const plan = saved.data?.config ?? { ...emptyPlan(), goal: GOALS[n][0].id, notes: idea ? `Idea to learn from: ${idea}` : like ? `Made from a winner: ${like}` : "", versions: [blankVersion("The offer")] };
  return <Builder key={saved.data?.id ?? "new"} first={{ id: saved.data?.id, network: n, accountId: saved.data?.accountId ?? "", name: saved.data?.name ?? "", plan, status: saved.data?.status ?? "draft", campaignId: saved.data?.campaignId ?? "" }} />;
}

function Builder({ first }: { first: { id?: string; network: Network; accountId: string; name: string; plan: Plan; status: string; campaignId: string } }) {
  const router = useRouter();
  const [n, setN] = useState(first.network);
  const [p, setP] = useState(first.plan);
  const [name, setName] = useState(first.name);
  const [account, setAccount] = useState(first.accountId);
  const [mode, setMode] = useState<Mode>("easy");
  const [savedId, setSavedId] = useState(first.id);
  const [status, setStatus] = useState(first.status);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [at, setAt] = useState(first.plan.versions[0]?.id ?? "");
  const [sel, setSel] = useState("ad");
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [up, setUp] = useState("");

  const accounts = useLoad<AdAccount[]>("/api/ads/accounts");
  const pages = useLoad<Page[]>("/api/ads/pages");
  const meta = n === "meta";
  const acct = accounts.data?.find((a) => a.id === account);
  const cur = meta || n === "google" ? acct?.currency ?? "NGN" : n === "pinterest" ? "USD" : "NGN";
  const past = useLoad<Formats>(meta && account ? `/api/ads/formats?adAccountId=${account}` : null);
  const people = useLoad<People>(meta && account && (mode === "detailed" || p.exclude.length > 0) ? `/api/ads/audiences?account=${account}` : null);
  const forms = useLoad<{ id: string; name: string }[]>(meta && p.goal === "leads" && p.pageId ? `/api/ads/search?kind=forms&q=${p.pageId}` : null);

  useEffect(() => { queueMicrotask(() => setMode(savedMode())); }, []);
  useEffect(() => {
    if (account || !accounts.data?.length) return;
    let keep = ""; try { keep = window.localStorage.getItem(ACCOUNT_KEY) ?? ""; } catch { /* first one */ }
    queueMicrotask(() => setAccount(accounts.data!.some((a) => a.id === keep) ? keep : accounts.data![0].id));
  }, [accounts.data, account]);

  const g = goalOf(n, p.goal), search = isSearch(n, p), locked = status !== "draft";
  const v = p.versions.find((x) => x.id === at) ?? p.versions[0];
  const edit = (x: Partial<Plan>) => { setP((o) => ({ ...o, ...x })); setDirty(true); setNote(null); };
  const ver = (x: Partial<Version>, vid = v?.id) => edit({ versions: p.versions.map((y) => (y.id === vid ? { ...y, ...x } : y)) });
  const pick = (s: string) => { setSel(s); setOpen(true); };
  const checks = checkPlan(n, p), stop = checks.find((x) => x.stop);
  const who = p.pageName || "Your client";
  const total = p.budget * (p.days || 30);
  const label = name.trim() || `${who === "Your client" ? "New ad" : who}, ${g.label}`;
  const place = p.places.length ? p.places.map((x) => x.name.split(",")[0]).slice(0, 2).join(" and ") + (p.places.length > 2 ? ` and ${p.places.length - 2} more` : "") : "choose where";
  const ages = `${p.ageMin} to ${p.ageMax}${p.ageMax === 65 ? "+" : ""}`;

  function changeNet(next: Network) { setN(next); edit({ goal: GOALS[next][0].id, cta: "" }); setNote(null); }
  function choosePage(id: string) { const x = pages.data?.find((y) => y.id === id); edit({ pageId: id, pageName: x?.name ?? "", instagramId: x?.instagramId ?? "", instagram: x?.instagram ?? "", formId: "" }); }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files].filter((f) => /^(image|video)\//.test(f.type)).slice(0, 5);
    let versions = p.versions.filter((x) => x.mediaUrl || x.text || x.headline || x.id === v?.id);
    for (const [i, f] of list.entries()) {
      setUp(list.length > 1 ? `Uploading ${i + 1} of ${list.length}…` : "Uploading…");
      try {
        const m = await measure(f), mediaUrl = await uploadVideo(f), kind = f.type.startsWith("video") ? "video" as const : "image" as const;
        const empty = versions.find((x) => !x.mediaUrl);
        if (empty) versions = versions.map((x) => (x.id === empty.id ? { ...x, mediaUrl, kind, ...m } : x));
        else if (versions.length < 5) versions = [...versions, { ...blankVersion(["The offer", "The face", "The worry", "The proof", "The result"][versions.length]), mediaUrl, kind, ...m, text: v?.text ?? "", headline: v?.headline ?? "" }];
        edit({ versions });
      } catch (e) { setNote({ ok: false, text: (e as Error).message || "That file did not upload. Try again." }); }
    }
    setUp("");
  }
  const addVersion = () => { const x = blankVersion(["The offer", "The face", "The worry", "The proof", "The result"][p.versions.length] ?? "Another"); edit({ versions: [...p.versions, x] }); setAt(x.id); setSel("ad"); };

  async function save(create = false) {
    setBusy(create ? "create" : "save"); setNote(null);
    try {
      const r = await api<{ id: string; status: string }>("/api/ads/plans", { body: { id: savedId, network: n, accountId: meta ? account : "", name: label.slice(0, 120), mode, config: p, create } });
      setSavedId(r.id); setStatus(r.status); setDirty(false); setName(label); window.history.replaceState(null, "", `/ads/new?id=${r.id}`);
      if (create) setSure(true); else setNote({ ok: true, text: "Saved. Nothing is spent." });
    } catch (e) { const x = e as Error & { id?: string }; if (x.id) { setSavedId(x.id); window.history.replaceState(null, "", `/ads/new?id=${x.id}`); setDirty(false); } setNote({ ok: false, text: x.message }); } finally { setBusy(""); }
  }
  async function flip(on: boolean) {
    setBusy("flip");
    try { const r = await api<{ status: string }>("/api/ads/plans", { method: "PATCH", body: { id: savedId, action: on ? "on" : "off" } }); setStatus(r.status); setSure(false); setNote({ ok: true, text: on ? "It is on. Meta reviews it first, usually within a day." : "Paused. Nothing is spent." }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); setSure(false); } finally { setBusy(""); }
  }
  async function copyAd() { setBusy("copy"); try { const r = await api<{ id: string }>("/api/ads/plans", { method: "PATCH", body: { id: savedId, action: "copy" } }); window.location.assign(`/ads/new?id=${r.id}`); } catch (e) { setNote({ ok: false, text: (e as Error).message }); setBusy(""); } }
  const copyText = async () => { try { await navigator.clipboard.writeText(planText(n, label, p, cur)); setNote({ ok: true, text: `Copied. Open ${MANAGER[n][0]} and paste each part in.` }); } catch { setNote({ ok: false, text: "Your browser did not allow copying." }); } };

  /* ---------- fields used by both setups ---------- */
  const uploads = (
    <div className="flex flex-wrap gap-2.5">
      {p.versions.map((x, i) => <button key={x.id} type="button" className="fx-ver" aria-pressed={x.id === v?.id} aria-label={x.name || `Ad ${i + 1}`} onClick={() => setAt(x.id)}>{x.mediaUrl ? x.kind === "video" ? <video src={x.mediaUrl} muted preload="metadata" /> : <img src={x.mediaUrl} alt="" /> : <span className="grid h-full place-items-center px-2 text-center text-[calc(13px*var(--f))] leading-tight">{x.name || `Ad ${i + 1}`}</span>}</button>)}
      {!search && p.versions.length < 5 && <label className="fx-ver grid place-items-center" style={{ border: "2px dashed #9A9A9A", background: "#fff" }}><input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" className="sr-only" disabled={!!up || locked} onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} /><span className="px-1 text-center text-[calc(13.5px*var(--f))] font-semibold leading-tight">{up || "Add pictures or videos"}</span></label>}
      {search && p.versions.length < 5 && <button type="button" className="fx-ver grid place-items-center text-[calc(13.5px*var(--f))] font-semibold" style={{ border: "2px dashed #9A9A9A", background: "#fff" }} onClick={addVersion}>Add another</button>}
    </div>
  );
  const wordsOf = v && <div className="grid gap-4">
    {!search && <Field label="What it says"><textarea className="fx-in" rows={3} maxLength={2000} value={v.text} placeholder="Sending a parcel this week? Get 10% off on Mondays and Fridays." onChange={(e) => ver({ text: e.target.value })} /></Field>}
    <Field label={search ? "Headline" : n === "pinterest" ? "Title" : "Headline under the picture"}><input className="fx-in" maxLength={search ? 30 : 100} value={v.headline} placeholder={search ? "Dispatch riders in Lagos" : "We pick up today"} onChange={(e) => ver({ headline: e.target.value })} /></Field>
    {search && <Field label="The lines under it"><textarea className="fx-in" rows={2} maxLength={90} value={v.text} placeholder="We pick up from your gate. Call now and a rider is on the way." onChange={(e) => ver({ text: e.target.value })} /></Field>}
  </div>;
  const where = <>{g.needs === "link" && <Field label="Website link"><input className="fx-in" type="url" value={p.link} placeholder="https://" onChange={(e) => edit({ link: e.target.value.trim() })} /></Field>}
    {meta && p.goal === "leads" && <Field label="Lead form"><select className="fx-in" value={p.formId} disabled={!p.pageId} onChange={(e) => edit({ formId: e.target.value })}><option value="">{!p.pageId ? "Choose the Page first" : forms.loading ? "Loading the forms…" : forms.data?.length ? "Choose a form" : "No forms on this Page yet"}</option>{forms.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>}
    {meta && p.goal === "whatsapp" && <Field label="Their first WhatsApp message"><input className="fx-in" maxLength={300} value={p.greeting} placeholder="Hello, I want to send a parcel" onChange={(e) => edit({ greeting: e.target.value })} /></Field>}</>;
  const client = meta && <Field label="Which client is it for?"><select className="fx-in" value={p.pageId} onChange={(e) => choosePage(e.target.value)}><option value="">{pages.loading ? "Loading the Pages…" : pages.error ? "Could not load the Pages" : "Choose the Facebook Page"}</option>{pages.data?.map((x) => <option key={x.id} value={x.id}>{x.name}{x.instagram ? ` and @${x.instagram}` : ""}</option>)}</select></Field>;
  const searches = search && <div className="grid gap-4"><div><span className="fx-lab">What they type on Google</span><Words words={p.searches} onChange={(w) => edit({ searches: w })} max={50} placeholder="dispatch rider near me" /></div><div><span className="fx-lab">Never show for</span><Words words={p.avoid} onChange={(w) => edit({ avoid: w })} max={50} placeholder="jobs, salary, free" /></div></div>;
  const forecast = !meta ? null : past.data?.accountCpr ? `This account has been paying about ${cash(past.data.accountCpr, cur)} for each result (${past.data.mainLabel.toLowerCase()}). At that price, this could bring about ${Math.max(1, Math.round(total / past.data.accountCpr)).toLocaleString()}. It is what happened before, not a promise.` : "This account has no history for us to compare with yet, so we don't guess.";
  const sum = <div className="rounded-2xl bg-[#F0F0F0] p-5"><p className="fx-b">{p.days ? `${cash(total, cur)} in total over ${p.days} days` : `${cash(p.budget, cur)} a day until you stop it`}</p>{forecast && <p className="fx-s fx-g mt-1">{forecast}</p>}</div>;
  const list = <div className="grid gap-2.5">{checks.map((x) => <Check key={x.text} ok={x.ok}>{x.text}</Check>)}{!meta && <Check ok={false}>{LATER[n]}</Check>}</div>;

  /* ---------- top ---------- */
  const action = locked ? <><button type="button" className="fx-btn w sm" disabled={!!busy} onClick={copyAd}>Make a copy</button>{status === "on" ? <button type="button" className="fx-btn k" disabled={!!busy} onClick={() => flip(false)}>Pause it</button> : <button type="button" className="fx-btn" disabled={!!busy} onClick={() => setSure(true)}>Turn it on</button>}</>
    : <><button type="button" className="fx-btn w sm" disabled={!!busy || !!up} onClick={() => save()}>{busy === "save" ? "Saving…" : dirty || !savedId ? "Save" : "Saved"}</button>{meta ? <button type="button" className="fx-btn" disabled={!!busy || !!up || !account} onClick={() => (stop ? setNote({ ok: false, text: stop.text }) : void save(true))}>{busy === "create" ? "Building it on Meta…" : "Check and launch"}</button> : <button type="button" className="fx-btn" disabled={!!up} onClick={copyText}>Copy for {n === "google" ? "Google" : NETWORK_NAMES[n]}</button>}</>;
  const top = (
    <div className="fx-top"><Back onClick={() => { if (!dirty || window.confirm("You have changes that are not saved. Leave anyway?")) router.push("/ads"); }} />
      <input className="fx-title" value={name} maxLength={120} placeholder="Name this ad" aria-label="Name of this ad" disabled={locked} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
      <span className="flex gap-1.5" role="group" aria-label="Where the ad runs">{NETWORKS.map((x) => <button key={x} type="button" className="fx-pill soft" aria-pressed={n === x} aria-label={NETWORK_NAMES[x]} title={NETWORK_NAMES[x]} disabled={locked} onClick={() => changeNet(x)}><span className={n === x ? "rounded-md bg-white p-0.5" : ""}><Logo id={ICON[x]} size={20} /></span>{n === x && <span className="hidden min-[1500px]:inline">{NETWORK_NAMES[x]}</span>}</button>)}</span>
      {meta && accounts.data && accounts.data.length > 0 && <span className="fx-pick soft" style={{ padding: "calc(7px*var(--k)) calc(14px*var(--k))", fontWeight: 500, fontSize: "calc(15px*var(--f))", maxWidth: 180 }}><span>{acct?.name ?? "Ad account"}</span><select value={account} disabled={locked} aria-label="Ad account" onChange={(e) => { setAccount(e.target.value); setDirty(true); try { window.localStorage.setItem(ACCOUNT_KEY, e.target.value); } catch { /* not remembered */ } }}>{accounts.data.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></span>}
      <span className="fx-sp" /><ModeSwitch mode={mode} onChange={(m) => { setMode(m); keepMode(m); setOpen(false); }} /><span className="fx-sp" /><div className="fx-row fx-wrap fx-acts" style={{ gap: 9 }}>{action}</div>
      {(note || (meta && accounts.error)) && <p role="status" className={`fx-note fx-s w-full ${note?.ok ? "ok" : "bad"}`}>{note?.text ?? accounts.error}{!note && <> <a className="fx-link" href="/api/facebook/connect">Connect Facebook for ads</a></>}</p>}
      {!meta && !note && <p className="fx-note fx-s w-full">{LATER[n]} <a className="fx-link" href={MANAGER[n][1]} target="_blank" rel="noreferrer">Open {MANAGER[n][0]}</a></p>}
    </div>
  );
  const confirm = sure && <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Turn the ad on"><div className="fx fx-card w-full max-w-lg p-7"><h2>It is built, and it is off</h2><p className="fx-g mt-2">Turning it on will spend up to {cash(p.budget, cur)} a day{p.days ? ` for ${p.days} days, ${cash(total, cur)} in all` : " until you pause it"}, from {acct?.name ?? "this ad account"}.</p><div className="fx-row fx-wrap mt-6"><button type="button" className="fx-btn" disabled={!!busy} onClick={() => flip(true)}>{busy === "flip" ? "Turning on…" : "Turn it on now"}</button><button type="button" className="fx-btn w" onClick={() => setSure(false)}>Leave it off</button><a className="fx-link" href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${account.replace("act_", "")}`} target="_blank" rel="noreferrer">See it on Meta</a></div></div></div>;

  const shots = <Shots n={n} v={v} who={who} cta={p.cta || g.cta} search={search} link={p.link} />;

  /* ---------- EASY ---------- */
  if (mode === "easy") return (
    <div className="fx fx-bd">{top}<div className="fx-ez"><fieldset className="fx-ezf" disabled={locked}>
      <p className="fx-sent mb-7" style={{ fontSize: "calc(24px*var(--f))" }}>I want <Pick value={p.goal} onChange={(x) => edit({ goal: x, cta: "" })} options={GOALS[n].map((x): [string, string] => [x.id, x.label])} label="What you want" /> from <Pick value={p.gender} onChange={(x) => edit({ gender: x as Plan["gender"] })} options={[["all", "people"], ["women", "women"], ["men", "men"]]} label="Who" /> in <button type="button" className="fx-pick soft" onClick={() => pick("places")}><span>{place}</span></button>, <Ages p={p} edit={edit} text={ages} />, spending <Pick value={String(p.budget)} onChange={(x) => edit({ budget: Number(x) })} options={[...new Set([...(cur === "USD" ? [3, 5, 10, 20, 50] : SPEND), p.budget])].sort((a, b) => a - b).map((x): [string, string] => [String(x), `${cash(x, cur)} a day`])} label="How much a day" yellow /> for <Pick value={String(p.days)} onChange={(x) => edit({ days: Number(x) })} options={[...new Set([...DAYS, p.days])].map((x): [string, string] => [String(x), x ? `${x} days` : "as long as it works"])} label="How long" /></p>
      {sel === "places" && <div className="mb-6 rounded-2xl border-[1.5px] border-[#CFCFCF] p-4"><Places p={p} edit={edit} meta={meta} /><button type="button" className="fx-btn w sm mt-3" onClick={() => setSel("ad")}>Done</button></div>}
      <div className="grid gap-6">{client}
        <div><span className="fx-lab">{search ? "The ads" : "The pictures or videos"}</span>{uploads}<p className="fx-s fx-g mt-2">{search ? "Write two or three. Google shows the one that answers best." : p.versions.length > 1 ? "Give each one a different message, and the money goes to the one that works." : "Add two or three, each with a different message."}{meta && <> Or <Link className="fx-link" href="/ads?tab=promote">promote a post you already have</Link>.</>}</p></div>
        {wordsOf}{searches}{where}
        {!search && <div><span className="fx-lab">What they care about</span><Interests p={p} edit={edit} meta={meta} /></div>}
        {sum}{list}{p.notes && <p className="fx-note fx-s">{p.notes}</p>}</div>
      <div className="fx-more"><div className="min-w-[calc(200px*var(--k))] flex-1"><span className="fx-b">Running something big?</span><div className="fx-s" style={{ color: "#CFCFCF" }}>Detailed shows who sees it, every version and where they land, all at once.</div></div><button type="button" className="fx-btn" onClick={() => { setMode("detailed"); keepMode("detailed"); }}>Open Detailed</button></div>
    </fieldset><div className="fx-ezp dark"><div className="fx-duo">{shots}</div></div></div>{confirm}</div>
  );

  /* ---------- DETAILED ---------- */
  const S = (x: string) => (sel === x ? " sel" : "");
  const line = (t: string, b: string) => <span className="fx-line"><span>{t}</span><b>{b}</b></span>;
  const first4 = Math.max(1, Math.round((p.days || 14) * 0.3)), rest = (p.days || 14) - first4;
  const next: [string, string][] = meta
    ? [...(p.goal === "whatsapp" ? [["Your WhatsApp automation replies", "If one is on for this number, they get an answer in seconds."]] : p.goal === "instagram" ? [["Your Instagram automation replies", "Turn on “answer messages too” so nobody waits."]] : p.goal === "leads" ? [["The lead is saved", "Their answers stay with the form on Meta, in Leads Centre."]] : p.goal === "website" ? [["We know which ad sent them", "The link carries the campaign and ad name into your website numbers."]] : [["The chat opens in your inbox", "Loveth or Faith can take it from there."]]) as [string, string][], ["Your rules watch the cost", "When a limit is broken, we suggest a pause and you decide."], ["You see the winner", "Best ads shows which version brought the cheapest results."]]
    : [["Somebody answers them", "Decide now who replies, and how fast."], ["You learn which one works", "Each version says something different, so the winner teaches you why."]];
  const nextIds = next.map((_, i) => `a-n${i}`);
  const links: [string, string][] = [...p.versions.flatMap((x): [string, string][] => [["a-who", `a-${x.id}`], [`a-${x.id}`, "a-land"]]), ...nextIds.map((x): [string, string] => ["a-land", x])];
  const stage = <div className="fx-stage"><div className="fx-cols four"><Threads links={links} watch={JSON.stringify(p) + n} />
    <div><p className="fx-cap">Who sees it</p><button type="button" id="a-who" className={`fx-pc pad${S("who")}`} onClick={() => pick("who")}><span className="fx-m mb-2 block text-[calc(19px*var(--f))]">{search ? "People already looking" : p.include.length ? "People who know you" : p.interests.length ? "People who care about it" : "Anyone likely to answer"}</span>{search ? line("They type", p.searches.slice(0, 5).join(", ") || "Add searches") : line("Who", `${p.gender === "all" ? "Everyone" : p.gender === "women" ? "Women" : "Men"}, ${ages}`)}{!search && p.interests.length > 0 && line("They care about", p.interests.map((i) => i.name).slice(0, 4).join(", "))}{p.include.length > 0 && line("From your lists", p.include.map((i) => i.name).join(", "))}{(p.exclude.length > 0 || p.avoid.length > 0) && line("Left out", [...p.exclude.map((i) => i.name), ...p.avoid].slice(0, 5).join(", "))}{line("Where", p.places.map((x) => x.name).join(", ") || "Choose a place")}</button></div>
    <div><p className="fx-cap">What they see</p>{p.versions.map((x, i) => <button key={x.id} type="button" id={`a-${x.id}`} className={`fx-pc${sel === "ad" && x.id === v?.id ? " sel" : ""}`} style={{ padding: "calc(13px*var(--k))" }} onClick={() => { setAt(x.id); pick("ad"); }}><span className="flex items-center gap-3.5">{!search && <span className="block h-[calc(86px*var(--k))] w-[calc(86px*var(--k))] shrink-0 overflow-hidden rounded-xl bg-[#EEE]">{x.mediaUrl && (x.kind === "video" ? <video src={x.mediaUrl} muted preload="metadata" className="h-full w-full object-cover" /> : <img src={x.mediaUrl} alt="" className="h-full w-full object-cover" />)}</span>}<span className="min-w-0"><span className="fx-b block">{search ? x.headline || "Write a headline" : x.name || `Ad ${i + 1}`}</span><span className="fx-s fx-g mt-0.5 line-clamp-2">{x.text || x.headline || "Tap to write it"}</span></span></span></button>)}{p.versions.length < 5 && !locked && <button type="button" className="fx-add" onClick={addVersion}>Add a different message</button>}</div>
    <div><p className="fx-cap">Where they land</p><button type="button" id="a-land" className={`fx-phb${S("land")}`} onClick={() => pick("land")} aria-label="Edit where they land"><Landing n={n} p={p} who={who} v={v} /></button></div>
    <div><p className="fx-cap">What happens next</p>{next.map(([t, d], i) => <div key={t} id={nextIds[i]} className="fx-pc pad" style={{ cursor: "default" }}><span className="fx-b block">{t}</span><span className="fx-s fx-g mt-0.5 block">{d}</span></div>)}</div>
  </div>
    <button type="button" className="relative z-[1] mt-8 w-full rounded-[calc(18px*var(--k))] bg-white p-4 text-left sm:p-5" onClick={() => pick("money")}><span className="fx-row fx-wrap mb-3"><span className="fx-b fx-sp">How the money is spent</span><span className="fx-s fx-g">{cash(p.budget, cur)} a day{p.days ? `, ${cash(total, cur)} in all` : ""}</span></span><span className="grid gap-1.5 sm:flex"><span className="rounded-xl bg-[#EAEAEA] px-4 py-3" style={{ flex: first4 }}><span className="fx-b block">Days 1 to {first4}, leave it alone</span><span className="fx-s">{cash(first4 * p.budget, cur)} while {NETWORK_NAMES[n].split(" ")[0]} learns</span></span><span className="rounded-xl bg-[#FFD700] px-4 py-3" style={{ flex: Math.max(1, rest) }}><span className="fx-b block">{p.days ? `Days ${first4 + 1} to ${p.days}` : "After that"}, keep the best</span><span className="fx-s">{p.days ? cash(rest * p.budget, cur) : "As long as it works"}. You approve each change.</span></span></span></button></div>;
  const pickPeople = (key: "include" | "exclude") => <div className="grid gap-2">{people.loading && account ? <p className="fx-s fx-g">Loading your lists…</p> : people.error ? <p className="fx-s fx-g">{people.error}</p> : people.data?.audiences.length ? people.data.audiences.slice(0, 12).map((a) => { const on = p[key].some((x) => x.id === a.id); return <Choice key={a.id} on={on} title={a.name} text={`${a.kind}${a.size ? `, about ${a.size.toLocaleString()}` : ""}${a.ready ? "" : ", still filling up"}`} onClick={() => edit({ [key]: on ? p[key].filter((x) => x.id !== a.id) : [...p[key], { id: a.id, name: a.name }] })} />; }) : <p className="fx-s fx-g">No saved people on this account yet. <Link className="fx-link" href="/ads?tab=audiences">Make a list</Link></p>}</div>;
  const editor = <fieldset disabled={locked} className="grid gap-5">
    <div className="fx-row fx-close"><span className="fx-sp" /><button type="button" className="fx-btn w sm" onClick={() => setOpen(false)}>Done</button></div>
    {sel === "who" || sel === "places" ? <><h2>Who sees it</h2>{searches}<div><span className="fx-lab">Where</span><Places p={p} edit={edit} meta={meta} /></div>{!search && <><div className="grid grid-cols-3 gap-2.5">{(["all", "women", "men"] as const).map((x) => <button key={x} type="button" className="fx-pill soft justify-center" aria-pressed={p.gender === x} onClick={() => edit({ gender: x })}>{x === "all" ? "Everyone" : x === "women" ? "Women" : "Men"}</button>)}</div><div className="grid grid-cols-2 gap-3"><Field label="From age"><input className="fx-in" type="number" min={18} max={65} value={p.ageMin} onChange={(e) => edit({ ageMin: Math.min(65, Math.max(18, Number(e.target.value) || 18)) })} /></Field><Field label="To age"><input className="fx-in" type="number" min={18} max={65} value={p.ageMax} onChange={(e) => edit({ ageMax: Math.min(65, Math.max(18, Number(e.target.value) || 65)) })} /></Field></div><div><span className="fx-lab">What they care about</span><Interests p={p} edit={edit} meta={meta} /></div></>}{meta && <><div><span className="fx-lab">Only people from these lists</span>{pickPeople("include")}</div><div><span className="fx-lab">Leave these people out</span>{pickPeople("exclude")}</div></>}</>
      : sel === "land" ? <><h2>Where they land</h2><div className="grid gap-2.5">{GOALS[n].map((x) => <Choice key={x.id} on={p.goal === x.id} onClick={() => edit({ goal: x.id, cta: "" })} title={x.label[0].toUpperCase() + x.label.slice(1)} />)}</div>{where}</>
      : sel === "money" ? <><h2>The money</h2><Field label={`A day, in ${cur}`}><input className="fx-in" type="number" min={0} value={p.budget || ""} onChange={(e) => edit({ budget: Math.max(0, Number(e.target.value) || 0) })} /></Field><Field label="For how many days"><input className="fx-in" type="number" min={0} max={365} value={p.days} onChange={(e) => edit({ days: Math.min(365, Math.max(0, Math.round(Number(e.target.value) || 0))) })} /></Field><p className="fx-s fx-g">0 days means it runs until someone pauses it.</p>{search && <Field label="Most to pay for one click"><input className="fx-in" type="number" min={0} value={p.maxCost || ""} onChange={(e) => edit({ maxCost: Math.max(0, Number(e.target.value) || 0) })} /></Field>}{sum}{meta && <Link className="fx-link" href="/ads?tab=rules">Set rules that protect the money</Link>}<Link className="fx-link" href="/ads?tab=numbers">Work out what a customer is worth</Link></>
      : v && <><h2>{search ? "The ad they see" : "The ad people see"}</h2>{uploads}{!search && <Field label="What this one is about"><input className="fx-in" maxLength={80} value={v.name} placeholder="The offer, the face, the worry" onChange={(e) => ver({ name: e.target.value })} /></Field>}{wordsOf}{p.versions.length > 1 && <button type="button" className="fx-link self-start" onClick={() => { const left = p.versions.filter((x) => x.id !== v.id); edit({ versions: left }); setAt(left[0].id); }}>Remove this one</button>}{client}</>}
    <div><span className="fx-lab">Before it goes live</span>{list}</div>
    <Field label="Notes for the team"><textarea className="fx-in" rows={2} maxLength={2000} value={p.notes} onChange={(e) => edit({ notes: e.target.value })} /></Field>
  </fieldset>;
  return <div className="fx fx-bd">{top}<div className="fx-wk">{stage}{open && <div className="fx-veil" onClick={() => setOpen(false)} />}<aside className="fx-ed" data-open={open} aria-label="Edit">{editor}</aside></div>{confirm}</div>;
}

function Ages({ p, edit, text }: { p: Plan; edit: (x: Partial<Plan>) => void; text: string }) {
  const sets: [number, number][] = [[18, 65], [18, 24], [18, 34], [25, 45], [25, 65], [30, 55], [35, 65], [45, 65]];
  const now = `${p.ageMin}-${p.ageMax}`, all = sets.some(([a, b]) => `${a}-${b}` === now) ? sets : [...sets, [p.ageMin, p.ageMax] as [number, number]];
  return <span className="fx-pick"><span>{text}</span><select value={now} aria-label="Ages" onChange={(e) => { const [a, b] = e.target.value.split("-").map(Number); edit({ ageMin: a, ageMax: b }); }}>{all.map(([a, b]) => <option key={`${a}-${b}`} value={`${a}-${b}`}>{a} to {b}{b === 65 ? "+" : ""}</option>)}</select></span>;
}

/** Looks things up on Meta while typing. Other networks keep what is typed. */
function Finder<T>({ kind, meta, placeholder, show, onAdd, plain }: { kind: "place" | "interest"; meta: boolean; placeholder: string; show: (x: T) => [string, string, string]; onAdd: (x: T) => void; plain: (t: string) => T }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ q: string; list: T[]; error: string }>({ q: "", list: [], error: "" });
  useEffect(() => {
    if (!meta || q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => { api<T[]>(`/api/ads/search?kind=${kind}&q=${encodeURIComponent(q.trim())}`).then((list) => live && setHits({ q, list, error: "" })).catch((e: Error) => live && setHits({ q, list: [], error: e.message })); }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [q, kind, meta]);
  const list = hits.q === q && q.trim().length > 1 ? hits.list : [];
  const add = (x: T) => { onAdd(x); setQ(""); };
  return <div className="relative"><input className="fx-in" value={q} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (list[0]) add(list[0]); else if (!meta && q.trim()) add(plain(q.trim())); } }} />
    {list.length > 0 && <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-2xl bg-white py-1.5 shadow-[0_14px_44px_#0003]">{list.map((x) => { const [k, t, d] = show(x); return <button key={k} type="button" className="block w-full px-4 py-2.5 text-left hover:bg-[#F2F2F2]" onClick={() => add(x)}><span className="fx-b">{t}</span>{d && <span className="fx-s fx-g block">{d}</span>}</button>; })}</div>}
    {hits.q === q && hits.error && <p className="fx-s fx-g mt-1.5">{hits.error}</p>}{!meta && q.trim() && <p className="fx-s fx-g mt-1.5">Press Enter to add it</p>}</div>;
}
type Place = Plan["places"][number];
function Places({ p, edit, meta }: { p: Plan; edit: (x: Partial<Plan>) => void; meta: boolean }) {
  return <div className="grid gap-2.5"><div className="flex flex-wrap gap-2">{p.places.map((x) => <button key={x.key} type="button" className="fx-chip y" aria-label={`Remove ${x.name}`} onClick={() => edit({ places: p.places.filter((y) => y.key !== x.key) })}>{x.name}<span aria-hidden>×</span></button>)}</div>
    <Finder<Place> kind="place" meta={meta} placeholder="Add a country, state or city" show={(x) => [x.key + x.type, x.name, { country: "Country", region: "State", city: "City" }[x.type]]} plain={(t) => ({ key: t.toLowerCase(), name: t, type: "city" })}
      onAdd={(x) => edit({ places: [...p.places.filter((y) => y.key !== x.key && !(x.type !== "country" && y.type === "country" && y.key === "NG")), { key: x.key, name: x.name, type: x.type }] })} /></div>;
}
function Interests({ p, edit, meta }: { p: Plan; edit: (x: Partial<Plan>) => void; meta: boolean }) {
  return <div className="grid gap-2.5">{p.interests.length > 0 && <div className="flex flex-wrap gap-2">{p.interests.map((x) => <button key={x.id} type="button" className="fx-chip y" aria-label={`Remove ${x.name}`} onClick={() => edit({ interests: p.interests.filter((y) => y.id !== x.id) })}>{x.name}<span aria-hidden>×</span></button>)}</div>}
    <Finder<{ id: string; name: string; size?: number | null; path?: string }> kind="interest" meta={meta} placeholder="Small business, skincare, parenting" show={(x) => [x.id, x.name, [x.path, x.size ? `about ${x.size.toLocaleString()} people` : ""].filter(Boolean).join(", ")]} plain={(t) => ({ id: t.toLowerCase().slice(0, 60), name: t })}
      onAdd={(x) => edit({ interests: [...p.interests.filter((y) => y.id !== x.id), { id: x.id, name: x.name }].slice(0, 25) })} />
    {!p.interests.length && <p className="fx-s fx-g">Leave it empty and {meta ? "Meta finds" : "the network finds"} the people most likely to answer.</p>}</div>;
}

const Pic = ({ v, className = "" }: { v?: Version; className?: string }) => v?.mediaUrl ? v.kind === "video" ? <video src={v.mediaUrl} muted loop autoPlay playsInline className={className} /> : <img src={v.mediaUrl} alt="" className={className} /> : <span className={`grid place-items-center bg-[#E4E4E4] text-[#555] ${className}`}>Your picture</span>;
const Frame = ({ children, cap }: { children: React.ReactNode; cap: string }) => <div><p className="fx-cap text-center">{cap}</p><div className="fx-ph"><div>{children}</div></div></div>;

/** The ad as people really meet it on each network. */
function Shots({ n, v, who, cta, search, link }: { n: Network; v?: Version; who: string; cta: string; search: boolean; link: string }) {
  const host = link.replace(/^https?:\/\//, "").split("/")[0] || "yourwebsite.com";
  const text = v?.text || "What the ad says shows here.", head = v?.headline || "Your headline";
  const tall = (foot: React.ReactNode) => <div className="fx-tall"><Pic v={v} className="!absolute inset-0 h-full w-full object-cover" /><div className="foot">{foot}</div></div>;
  if (search) return <Frame cap="On Google"><div className="p-4 pt-12"><div className="rounded-full border border-[#DDD] px-5 py-3 text-[calc(15px*var(--f))]">dispatch rider near me</div><div className="mt-6"><p className="text-[calc(13px*var(--f))] font-semibold">Sponsored</p><div className="fx-row mt-2" style={{ gap: 9 }}><Avatar name={who} size={28} /><span className="text-[calc(13px*var(--f))] leading-tight">{who}<br /><span className="fx-g">{host}</span></span></div><p className="mt-2 text-[calc(20px*var(--f))] leading-snug text-[#1A0DAB]">{head}</p><p className="fx-s mt-1">{text}</p><span className="fx-btn w sm mt-3">{cta}</span></div><div className="mt-7 grid gap-3">{[80, 95, 60].map((w) => <span key={w} className="h-3 rounded bg-[#EEE]" style={{ width: `${w}%` }} />)}</div></div></Frame>;
  if (n === "google") return <Frame cap="On YouTube"><Pic v={v} className="h-[calc(190px*var(--k))] w-full object-cover" /><div className="flex items-start gap-3 p-4"><Avatar name={who} size={36} /><div className="min-w-0 flex-1"><p className="fx-b leading-snug">{head}</p><p className="fx-s fx-g mt-1">{text}</p><span className="fx-btn k sm mt-3 w-full">{cta}</span></div></div></Frame>;
  if (n === "pinterest") return <Frame cap="On Pinterest"><div className="grid grid-cols-2 gap-2.5 p-3 pt-11"><div><Pic v={v} className="h-[calc(250px*var(--k))] w-full rounded-2xl object-cover" /><p className="mt-2 text-[calc(13.5px*var(--f))] font-semibold leading-snug">{head}</p><p className="text-[calc(12.5px*var(--f))] text-[#555]">Promoted by {who}</p></div><div className="grid content-start gap-2.5">{[150, 210, 120].map((h) => <span key={h} className="rounded-2xl bg-[#ECECEC]" style={{ height: h }} />)}</div></div></Frame>;
  if (n === "tiktok" || n === "snapchat") return <Frame cap={n === "tiktok" ? "On TikTok" : "On Snapchat"}>{tall(<><p className="fx-b">{who}</p><p className="fx-s mt-1">{text}</p><p className="mt-1 text-[calc(12.5px*var(--f))] opacity-80">Sponsored</p><span className="fx-btn mt-3 w-full" style={n === "tiktok" ? { background: "#FE2C55", color: "#fff" } : { background: "#fff" }}>{cta}</span></>)}</Frame>;
  return <><Frame cap="In the feed"><div className="overflow-y-auto pb-6"><div className="fx-row px-4 pb-3 pt-10" style={{ gap: 10 }}><Avatar name={who} /><span className="leading-tight"><span className="fx-b block text-[calc(15px*var(--f))]">{who}</span><span className="text-[calc(12.5px*var(--f))] text-[#666]">Sponsored</span></span></div><p className="line-clamp-4 whitespace-pre-wrap px-4 pb-3 text-[calc(14.5px*var(--f))] leading-snug">{text}</p><Pic v={v} className="aspect-square w-full object-cover" /><div className="fx-row bg-[#F2F2F2] px-4 py-3"><span className="fx-b fx-sp break-words text-[calc(15px*var(--f))] leading-tight">{head}</span><span className="max-w-[48%] shrink-0 rounded-lg bg-[#DADADA] px-3 py-2 text-center text-[calc(13px*var(--f))] font-semibold leading-tight">{cta}</span></div></div></Frame>
    <Frame cap="In stories and reels">{tall(<><p className="fx-row" style={{ gap: 9 }}><Avatar name={who} size={30} /><span className="leading-tight"><span className="fx-b block text-[calc(14px*var(--f))]">{who}</span><span className="text-[calc(12px*var(--f))] opacity-80">Sponsored</span></span></p><p className="fx-s mt-2 line-clamp-2">{text}</p><span className="fx-btn w mt-3 w-full">{cta}</span></>)}</Frame></>;
}

function Landing({ n, p, who, v }: { n: Network; p: Plan; who: string; v?: Version }) {
  const g = p.goal;
  const chat = { whatsapp: ["#EFE7DE", "#D9FDD3", "#000", "Business account"], instagram: ["#fff", "#3797F0", "#fff", "Instagram message"], messenger: ["#fff", "#0866FF", "#fff", "Messenger"], messages: ["#fff", "#22A7C9", "#fff", "TikTok message"] }[g];
  const host = p.link.replace(/^https?:\/\//, "").split("/")[0] || "yourwebsite.com";
  const body = useMemo(() => chat ? <><div className="fx-hd bg-white"><Avatar name={who} /><span>{who}<span className="block text-[calc(12.5px*var(--f))] font-normal text-[#666]">{chat[3]}</span></span></div><div className="fx-ms"><div className="fx-bub them bg-[#F0F0F0] text-[calc(13.5px*var(--f))]">They came from your ad: {v?.headline || v?.name || "this ad"}</div><div className="fx-bub me" style={{ background: chat[1], color: chat[2] }}>{p.greeting || "Hello, I saw your ad"}</div></div><div className="fx-typ">Message</div></>
    : g === "leads" ? <div className="grid gap-3 p-5 pt-14"><p className="fx-m text-[calc(21px*var(--f))]">{v?.headline || "Tell us what you need"}</p><p className="fx-s fx-g">{who} will reply to you.</p>{["Full name", "Phone number", "Your question"].map((x) => <span key={x} className="fx-in text-[#777]">{x}</span>)}<span className="fx-btn k mt-2">Send</span></div>
    : g === "calls" ? <div className="grid h-full place-items-center bg-[#111] p-6 text-center text-white"><div><Avatar name={who} size={84} /><p className="fx-m mt-5 text-[calc(22px*var(--f))]">{who}</p><p className="mt-1 opacity-70">Calling…</p></div></div>
    : g === "saves" || g === "views" || g === "video" ? <div className="flex h-full flex-col"><Pic v={v} className="h-[62%] w-full object-cover" /><div className="p-5"><p className="fx-m text-[calc(19px*var(--f))]">{v?.headline || who}</p><p className="fx-s fx-g mt-1">{g === "saves" ? "Saved to come back to later." : "They watch it right there, and we can speak to them again."}</p></div></div>
    : <><div className="px-3 pb-2 pt-10"><span className="block rounded-full bg-[#EFEFEF] px-4 py-2 text-center text-[calc(13.5px*var(--f))]">{host}</span></div><Pic v={v} className="h-[calc(220px*var(--k))] w-full object-cover" /><div className="grid gap-2 p-5"><p className="fx-m text-[calc(21px*var(--f))]">{v?.headline || "The first thing they read"}</p><p className="fx-s fx-g">The page should repeat what the ad promised, with one button.</p><span className="fx-btn mt-2">{goalOf(n, g).cta}</span></div></>, [chat, g, host, n, p.greeting, v, who]);
  return <span className="fx-ph block"><div style={{ background: chat?.[0] }}>{body}</div></span>;
}
