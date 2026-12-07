"use client";

/**
 * Ads: everything for running clients' Meta ads in one place. Overview,
 * Manage (on/off and budgets), Launch (bulk upload), Creative scores,
 * Alerts, Hygiene (rejections) and Change log. Paid only, never mixed with organic.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { upload as blobUpload } from "@vercel/blob/client";
import { PaidAdsReport } from "@/components/paid-ads-report";
import type { AdAccount } from "@/lib/meta/ads";
import type { ManagedCampaign, ScoredCreative } from "@/lib/meta/ads-tools";

const KEY = "bliz.adAccount";
const TABS = [
  ["overview", "Overview"],
  ["manage", "Manage"],
  ["launch", "Bulk launch"],
  ["scores", "Creative scores"],
  ["alerts", "Alerts"],
  ["hygiene", "Rejections"],
  ["changes", "Change log"],
] as const;
type Tab = (typeof TABS)[number][0];

const DAY = 86400000;
const iso = (t: number) => new Date(t + 3600000).toISOString().slice(0, 10);

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const p = await r.json().catch(() => ({}));
  if (!p.success) throw new Error(p.error || "Something went wrong");
  return p.data as T;
}

function useLoad<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    void Promise.resolve().then(() => {
      setData(null);
      setError(null);
    });
    api<T>(url)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not load"));
    return () => {
      live = false;
    };
  }, [url, tick]);
  return { data, error, reload: useCallback(() => setTick((t) => t + 1), []) };
}

const Box = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-2xl border border-border bg-white p-4 ${className}`}>{children}</div>;
const Msg = ({ error, text }: { error?: string | null; text?: string }) => (error ? <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : <p className="p-6 text-sm text-muted">{text ?? "Loading…"}</p>);

export default function AdsPage() {
  const [tab, setTab] = useState<Tab>("overview");
  const [accounts, setAccounts] = useState<AdAccount[] | null>(null);
  const [account, setAccount] = useState("");
  const [connectMsg, setConnectMsg] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q && TABS.some(([id]) => id === q)) void Promise.resolve().then(() => setTab(q as Tab));
    fetch("/api/ads/accounts")
      .then((r) => r.json())
      .then((p) => {
        if (!p.success) {
          setConnectMsg(p.error || "Reconnect Facebook to switch on Ads");
          setAccounts([]);
          return;
        }
        setAccounts(p.data);
        let saved = "";
        try {
          saved = window.localStorage.getItem(KEY) ?? "";
        } catch {}
        setAccount(p.data.some((a: AdAccount) => a.id === saved) ? saved : p.data[0]?.id ?? "");
      })
      .catch(() => setConnectMsg("Could not reach Meta"));
  }, []);

  const pick = (id: string) => {
    setAccount(id);
    try {
      window.localStorage.setItem(KEY, id);
    } catch {}
  };
  const go = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", `/ads?tab=${t}`);
  };
  const acct = accounts?.find((a) => a.id === account);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {accounts && accounts.length > 0 && (
          <select value={account} onChange={(e) => pick(e.target.value)} className="h-9 rounded-lg border border-border bg-white px-3 text-sm font-semibold">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.business ? ` · ${a.business}` : ""}
              </option>
            ))}
          </select>
        )}
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#F4F2EC] p-1">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => go(id)} className="h-8 rounded-lg px-3 text-xs font-semibold" style={tab === id ? { background: "#0E0E0E", color: "#fff" } : undefined}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {connectMsg ? (
        <Box>
          <p className="font-semibold">Ads is ready. It just needs permission to read and manage your ad accounts.</p>
          <p className="mt-1 text-sm text-muted">Press the button, sign in with the Facebook profile that manages your clients&apos; ad accounts and tick every ad account and Page on the permission screen.</p>
          <a href="/api/facebook/connect" className="mt-3 inline-flex h-9 items-center rounded-lg px-4 text-sm font-bold" style={{ background: "#FFD701", color: "#0E0E0E" }}>
            Connect Facebook for ads
          </a>
        </Box>
      ) : accounts == null ? (
        <Msg text="Finding your ad accounts…" />
      ) : !account ? (
        <Msg text="No ad accounts are shared with this Facebook profile yet. Ask each client to add Blizsocials as a partner on their ad account in Business Manager, then reconnect Facebook." />
      ) : tab === "overview" ? (
        <Overview account={account} />
      ) : tab === "manage" ? (
        <Manage account={account} currency={acct?.currency} />
      ) : tab === "launch" ? (
        <Launch account={account} />
      ) : tab === "scores" ? (
        <Scores account={account} currency={acct?.currency} />
      ) : tab === "alerts" ? (
        <Alerts />
      ) : tab === "hygiene" ? (
        <Hygiene account={account} currency={acct?.currency} />
      ) : (
        <Changes account={account} />
      )}
    </div>
  );
}

const money = (v: number | null | undefined, cur = "NGN") => (v == null ? "n/a" : new Intl.NumberFormat("en-NG", { style: "currency", currency: cur, maximumFractionDigits: v < 100 ? 2 : 0 }).format(v));

/* ---------- Overview ---------- */
function Overview({ account }: { account: string }) {
  const [days, setDays] = useState(7);
  const [today] = useState(() => Date.now());
  const r = useMemo(() => ({ from: iso(today - (days - 1) * DAY), to: iso(today), pf: iso(today - (2 * days - 1) * DAY), pt: iso(today - days * DAY) }), [days, today]);
  return (
    <div className="space-y-3">
      <div className="flex gap-1">
        {[7, 14, 30, 90].map((d) => (
          <button key={d} type="button" onClick={() => setDays(d)} className="h-8 rounded-lg border px-3 text-xs font-semibold" style={days === d ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { borderColor: "#E8E6DF" }}>
            Last {d} days
          </button>
        ))}
      </div>
      <Box>
        <PaidAdsReport accountId={account} from={r.from} to={r.to} prevFrom={r.pf} prevTo={r.pt} rangeLabel={`the last ${days} days`} />
      </Box>
    </div>
  );
}

/* ---------- Manage ---------- */
function Toggle({ on, busy, onChange }: { on: boolean; busy: boolean; onChange: () => void }) {
  return (
    <button type="button" disabled={busy} onClick={onChange} aria-pressed={on} className="relative h-5 w-9 rounded-full transition disabled:opacity-50" style={{ background: on ? "#16A34A" : "#D4D4D8" }}>
      <span className="absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all" style={{ left: on ? 18 : 2 }} />
    </button>
  );
}

function Manage({ account, currency }: { account: string; currency?: string }) {
  const { data, error, reload } = useLoad<ManagedCampaign[]>(`/api/ads/structure?adAccountId=${account}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState<string | null>(null);

  async function toggle(id: string, name: string, on: boolean) {
    if (!window.confirm(`${on ? "Pause" : "Turn on"} "${name}"? This changes the live ad account.`)) return;
    setBusy(id);
    try {
      await api("/api/ads/status", { id, status: on ? "PAUSED" : "ACTIVE" });
      setNote(`${name} is now ${on ? "paused" : "on"}.`);
      reload();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not change it");
    } finally {
      setBusy(null);
    }
  }
  async function budget(id: string, name: string, current: number | null) {
    const v = window.prompt(`New daily budget for "${name}" (${currency ?? "NGN"})`, current ? String(current) : "");
    if (!v) return;
    const amount = Number(v.replace(/[^0-9.]/g, ""));
    if (!(amount > 0)) return setNote("Enter a number above zero.");
    setBusy(id);
    try {
      await api("/api/ads/budget", { id, amount });
      setNote(`Daily budget for ${name} is now ${money(amount, currency)}.`);
      reload();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not change the budget");
    } finally {
      setBusy(null);
    }
  }

  if (!data) return <Msg error={error} text="Loading campaigns…" />;
  const row = (x: ManagedCampaign | ManagedCampaign["adsets"][number], level: "campaign" | "adset", camp?: ManagedCampaign) => {
    const on = x.status === "ACTIVE";
    return (
      <tr key={x.id} className="border-t border-border" style={level === "adset" ? { background: "#FAFAF7" } : undefined}>
        <td className="px-3 py-2"><Toggle on={on} busy={busy === x.id} onChange={() => toggle(x.id, x.name, on)} /></td>
        <td className="max-w-[320px] px-3 py-2">
          {level === "campaign" ? (
            <button type="button" className="truncate text-left font-semibold" onClick={() => setOpen((o) => ({ ...o, [x.id]: !o[x.id] }))}>
              {open[x.id] ? "▾" : "▸"} {x.name} <span className="text-xs font-normal text-muted">({camp?.adsets.length ?? 0} ad sets)</span>
            </button>
          ) : (
            <span className="block truncate pl-5 text-sm">{x.name}</span>
          )}
        </td>
        <td className="px-3 py-2 text-xs text-muted">{x.effective.toLowerCase().replace(/_/g, " ")}</td>
        <td className="px-3 py-2 text-right">
          {x.dailyBudget != null ? (
            <button type="button" className="underline decoration-dotted" onClick={() => budget(x.id, x.name, x.dailyBudget)}>{money(x.dailyBudget, currency)}</button>
          ) : (
            <span className="text-xs text-muted">{level === "campaign" ? "set on ad sets" : "campaign budget"}</span>
          )}
        </td>
        <td className="px-3 py-2 text-right">{money(x.spend, currency)}</td>
        <td className="px-3 py-2 text-right">{x.results || "0"}</td>
        <td className="px-3 py-2 text-right">{x.results ? money(x.spend / x.results, currency) : "n/a"}</td>
      </tr>
    );
  };
  return (
    <div className="space-y-3">
      {note && <p className="rounded-xl bg-[#FFFBE3] p-3 text-sm">{note}</p>}
      <div className="overflow-x-auto rounded-2xl border border-border bg-white">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white">
            <tr><th className="px-3 py-2">On/off</th><th className="px-3 py-2">Campaign</th><th className="px-3 py-2">Delivery</th><th className="px-3 py-2 text-right">Daily budget</th><th className="px-3 py-2 text-right">Spent (7 days)</th><th className="px-3 py-2 text-right">Results</th><th className="px-3 py-2 text-right">Cost each</th></tr>
          </thead>
          <tbody>
            {data.flatMap((c) => [row(c, "campaign", c), ...(open[c.id] ? c.adsets.map((s) => row(s, "adset")) : [])])}
            {data.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted">No campaigns in this ad account yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Every change asks you first and goes straight to Meta. Click a budget to change it.</p>
    </div>
  );
}

/* ---------- Bulk launch ---------- */
type Row = { id: string; file: File; preview: string; kind: "image" | "video"; name: string; primaryText: string; headline: string; link: string; cta: string; state: "ready" | "uploading" | "launching" | "done" | "failed"; note?: string };
const CTAS = [["LEARN_MORE", "Learn more"], ["SHOP_NOW", "Shop now"], ["SIGN_UP", "Sign up"], ["MESSAGE_PAGE", "Send message"], ["CONTACT_US", "Contact us"], ["BOOK_TRAVEL", "Book now"], ["GET_OFFER", "Get offer"], ["DOWNLOAD", "Download"]];

function Launch({ account }: { account: string }) {
  const { data: camps } = useLoad<ManagedCampaign[]>(`/api/ads/structure?adAccountId=${account}`);
  const { data: pages } = useLoad<{ id: string; name: string; instagramId: string | null; instagram: string | null }[]>(`/api/ads/pages`);
  const [adset, setAdset] = useState("");
  const [page, setPage] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [defaults, setDefaults] = useState({ primaryText: "", headline: "", link: "https://", cta: "LEARN_MORE" });
  const [goLive, setGoLive] = useState(false);
  const [running, setRunning] = useState(false);

  const add = (files: FileList | null) => {
    if (!files) return;
    const next: Row[] = [...files]
      .filter((f) => /^image\/|^video\//.test(f.type))
      .map((f, i) => ({ id: `${Date.now()}-${i}`, file: f, preview: URL.createObjectURL(f), kind: f.type.startsWith("video") ? "video" : "image", name: f.name.replace(/\.[^.]+$/, ""), ...defaults, state: "ready" }));
    setRows((r) => [...r, ...next].slice(0, 200));
  };
  const edit = (id: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const applyAll = () => setRows((r) => r.map((x) => (x.state === "ready" || x.state === "failed" ? { ...x, primaryText: defaults.primaryText, headline: defaults.headline, link: defaults.link, cta: defaults.cta } : x)));

  async function launch() {
    const todo = rows.filter((r) => r.state === "ready" || r.state === "failed");
    if (!adset || !page) return window.alert("Choose the ad set and the Page first.");
    if (!todo.length) return;
    const where = camps?.flatMap((c) => c.adsets).find((s) => s.id === adset)?.name;
    if (!window.confirm(`Create ${todo.length} ad${todo.length === 1 ? "" : "s"} in "${where}"${goLive ? " and switch them ON straight away" : " as PAUSED, so nothing spends until you turn them on"}?`)) return;
    setRunning(true);
    const pg = pages?.find((p) => p.id === page);
    for (const r of todo) {
      try {
        edit(r.id, { state: "uploading", note: undefined });
        const up = await blobUpload(`ads/${r.file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`, r.file, { access: "public", handleUploadUrl: "/api/blob-upload", contentType: r.file.type });
        edit(r.id, { state: "launching" });
        const res = await api<{ adId: string }>("/api/ads/launch", { accountId: account, adsetId: adset, pageId: page, instagramId: pg?.instagramId, goLive, row: { name: r.name, mediaUrl: up.url, kind: r.kind, primaryText: r.primaryText, headline: r.headline, link: r.link, cta: r.cta } });
        edit(r.id, { state: "done", note: `Ad ${res.adId}` });
      } catch (e) {
        edit(r.id, { state: "failed", note: e instanceof Error ? e.message : "Failed" });
      }
    }
    setRunning(false);
  }

  const done = rows.filter((r) => r.state === "done").length;
  return (
    <div className="space-y-3">
      <Box className="space-y-3">
        <p className="text-sm font-semibold">1. Where should the ads go?</p>
        <div className="flex flex-wrap gap-2">
          <select value={adset} onChange={(e) => setAdset(e.target.value)} className="h-9 min-w-[260px] rounded-lg border border-border bg-white px-3 text-sm">
            <option value="">Choose a testing ad set…</option>
            {camps?.map((c) => (
              <optgroup key={c.id} label={c.name}>
                {c.adsets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </optgroup>
            ))}
          </select>
          <select value={page} onChange={(e) => setPage(e.target.value)} className="h-9 min-w-[220px] rounded-lg border border-border bg-white px-3 text-sm">
            <option value="">Post as which Page…</option>
            {pages?.map((p) => <option key={p.id} value={p.id}>{p.name}{p.instagram ? ` · @${p.instagram}` : ""}</option>)}
          </select>
        </div>
        <p className="text-sm font-semibold">2. Same text for every ad (you can still change any row)</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <textarea value={defaults.primaryText} onChange={(e) => setDefaults((d) => ({ ...d, primaryText: e.target.value }))} placeholder="Primary text" rows={2} className="rounded-lg border border-border p-2 text-sm" />
          <div className="grid gap-2">
            <input value={defaults.headline} onChange={(e) => setDefaults((d) => ({ ...d, headline: e.target.value }))} placeholder="Headline" className="h-9 rounded-lg border border-border px-2 text-sm" />
            <div className="flex gap-2">
              <input value={defaults.link} onChange={(e) => setDefaults((d) => ({ ...d, link: e.target.value }))} placeholder="https://" className="h-9 flex-1 rounded-lg border border-border px-2 text-sm" />
              <select value={defaults.cta} onChange={(e) => setDefaults((d) => ({ ...d, cta: e.target.value }))} className="h-9 rounded-lg border border-border px-2 text-sm">{CTAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
          </div>
        </div>
        <button type="button" onClick={applyAll} className="h-8 rounded-lg border border-border px-3 text-xs font-semibold">Apply to all rows</button>
        <p className="text-sm font-semibold">3. Drop your creatives (images or videos, up to 200)</p>
        <label className="flex h-28 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-border text-sm text-muted" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" className="hidden" onChange={(e) => add(e.target.files)} />
          Drag files here or click to choose
        </label>
        <p className="rounded-lg bg-[#F4F7FF] p-2 text-xs text-[#2B4C9B]">Meta&apos;s automatic &quot;creative enhancements&quot; (touch-ups, music, text changes, templates) are switched off on every ad we create, so your creative runs exactly as designed.</p>
      </Box>

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-border bg-white">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white">
              <tr><th className="px-2 py-2">Creative</th><th className="px-2 py-2">Ad name</th><th className="px-2 py-2">Primary text</th><th className="px-2 py-2">Headline</th><th className="px-2 py-2">Link</th><th className="px-2 py-2">Button</th><th className="px-2 py-2">Status</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border align-top">
                  <td className="px-2 py-2">{r.kind === "image" ? <img src={r.preview} alt="" className="h-14 w-14 rounded object-cover" /> : <video src={r.preview} className="h-14 w-14 rounded object-cover" muted />}</td>
                  <td className="px-2 py-2"><input value={r.name} onChange={(e) => edit(r.id, { name: e.target.value })} className="h-8 w-40 rounded border border-border px-1" /></td>
                  <td className="px-2 py-2"><textarea value={r.primaryText} onChange={(e) => edit(r.id, { primaryText: e.target.value })} rows={2} className="w-48 rounded border border-border p-1" /></td>
                  <td className="px-2 py-2"><input value={r.headline} onChange={(e) => edit(r.id, { headline: e.target.value })} className="h-8 w-36 rounded border border-border px-1" /></td>
                  <td className="px-2 py-2"><input value={r.link} onChange={(e) => edit(r.id, { link: e.target.value })} className="h-8 w-44 rounded border border-border px-1" /></td>
                  <td className="px-2 py-2"><select value={r.cta} onChange={(e) => edit(r.id, { cta: e.target.value })} className="h-8 rounded border border-border">{CTAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                  <td className="px-2 py-2 text-xs">
                    <span className="font-semibold" style={{ color: r.state === "done" ? "#15803D" : r.state === "failed" ? "#B91C1C" : undefined }}>{({ ready: "Ready", uploading: "Uploading…", launching: "Creating ad…", done: "Created", failed: "Failed" } as const)[r.state]}</span>
                    {r.note && <p className="max-w-[180px] text-muted">{r.note}</p>}
                  </td>
                  <td className="px-2 py-2">{(r.state === "ready" || r.state === "failed") && <button type="button" onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))} className="text-xs text-muted">Remove</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={goLive} onChange={(e) => setGoLive(e.target.checked)} /> Switch ads on immediately (otherwise they are created paused)</label>
          <div className="flex-1" />
          <span className="text-sm text-muted">{done} of {rows.length} created</span>
          <button type="button" disabled={running} onClick={launch} className="h-10 rounded-lg px-5 text-sm font-bold disabled:opacity-50" style={{ background: "#FFD701", color: "#0E0E0E" }}>{running ? "Launching…" : `Launch ${rows.filter((r) => r.state === "ready" || r.state === "failed").length} ads`}</button>
        </div>
      )}
    </div>
  );
}

/* ---------- Creative scores ---------- */
function Scores({ account, currency }: { account: string; currency?: string }) {
  const { data, error } = useLoad<ScoredCreative[]>(`/api/ads/scores?adAccountId=${account}`);
  if (!data) return <Msg error={error} text="Scoring every creative from the last 90 days…" />;
  if (!data.length) return <Msg text="No ads spent money in the last 90 days, so there is nothing to score yet." />;
  const color = (s: number) => (s >= 75 ? "#16A34A" : s >= 55 ? "#65A30D" : s >= 40 ? "#CA8A04" : "#DC2626");
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Each creative is scored out of 100 against this account&apos;s own history: cost per result counts most, then click-through rate. 50 is the account average. Small spends are pulled towards 50 until there is enough data.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {data.map((c) => (
          <div key={c.id} className="overflow-hidden rounded-2xl border border-border bg-white">
            <div className="relative aspect-square bg-[#F4F2EC]">
              {c.thumb && <img src={c.thumb} alt="" className="h-full w-full object-cover" />}
              <span className="absolute bottom-2 left-2 rounded-md px-2 py-1 text-xs font-bold text-white" style={{ background: color(c.score) }}>SCORE {c.score}</span>
            </div>
            <div className="space-y-0.5 p-3 text-xs">
              <p className="truncate font-semibold" title={c.name}>{c.name}</p>
              <p style={{ color: color(c.score) }} className="font-semibold">{c.verdict}</p>
              <p className="text-muted">{money(c.spend, currency)} spent · {c.results} results</p>
              <p className="text-muted">{c.costPerResult != null ? `${money(c.costPerResult, currency)} each` : "no results yet"} · CTR {c.ctr != null ? `${c.ctr.toFixed(2)}%` : "n/a"}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Alerts ---------- */
function Alerts() {
  const { data, error, reload } = useLoad<{ id: string; level: string; message: string; at: string; resolved: boolean }[]>(`/api/ads/alerts`);
  if (!data) return <Msg error={error} />;
  return (
    <div className="space-y-3">
      <Box>
        <p className="text-sm font-semibold">What we watch for you</p>
        <p className="mt-1 text-sm text-muted">Every hour: cost per result jumping 50% or more, spend doubling, or money spent with no results. At 8 AM, 12 PM, 4 PM and 8 PM Lagos: rejected ads, a top ad being rejected and a rising rejection rate. Restricted ad accounts are flagged straight away.</p>
      </Box>
      {data.length === 0 ? (
        <Msg text="All quiet. No alerts yet." />
      ) : (
        data.map((a) => (
          <div key={a.id} className="flex items-start gap-3 rounded-2xl border border-border bg-white p-3" style={{ opacity: a.resolved ? 0.5 : 1 }}>
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: a.level === "ERROR" ? "#DC2626" : "#EA580C" }}>⚡</span>
            <div className="flex-1">
              <p className="text-sm font-semibold">{a.message}</p>
              <p className="text-xs text-muted">{new Date(a.at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}</p>
            </div>
            {!a.resolved && <button type="button" onClick={() => api("/api/ads/alerts", { id: a.id }).then(reload)} className="h-8 rounded-lg border border-border px-3 text-xs font-semibold">Mark handled</button>}
          </div>
        ))
      )}
    </div>
  );
}

/* ---------- Hygiene ---------- */
type HygieneData = { accountRestricted: boolean; totalAds: number; rejectedCount: number; rejectionRate: number; risk: string; rejected: { id: string; name: string; spend: number; share: number }[]; topSpenders: { id: string; name: string; status: string; spend: number; share: number }[] };
function Hygiene({ account, currency }: { account: string; currency?: string }) {
  const { data, error } = useLoad<HygieneData>(`/api/ads/hygiene?adAccountId=${account}`);
  if (!data) return <Msg error={error} text="Checking every ad in this account…" />;
  const pct = Math.min(100, (data.rejectionRate / 15) * 100);
  return (
    <div className="space-y-3">
      {data.accountRestricted && <p className="rounded-xl bg-red-600 p-3 text-sm font-semibold text-white">This ad account is restricted or disabled. Open Account Quality in Meta Business Suite and request a review.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl p-5 text-white" style={{ background: "#0E0E0E" }}>
          <p className="text-xs font-bold tracking-widest" style={{ color: "#FFD701" }}>REJECTION RATE</p>
          <div className="relative mt-4 h-3 rounded-full" style={{ background: "linear-gradient(90deg,#16A34A,#CA8A04,#DC2626)" }}>
            <span className="absolute -top-2 h-0 w-0 border-x-[7px] border-t-[9px] border-x-transparent border-t-white" style={{ left: `calc(${pct}% - 7px)` }} />
          </div>
          <div className="mt-3 flex items-end justify-between">
            <p className="text-3xl font-semibold">{data.rejectionRate.toFixed(1)}%</p>
            <p className="text-sm font-bold" style={{ color: data.risk === "high" ? "#F87171" : data.risk === "watch" ? "#FACC15" : "#4ADE80" }}>{data.risk === "high" ? "ACCOUNT AT RISK" : data.risk === "watch" ? "KEEP AN EYE ON IT" : "HEALTHY"}</p>
          </div>
          <p className="mt-1 text-xs text-zinc-400">{data.rejectedCount} rejected out of {data.totalAds} ads. Checked automatically at 8:00, 12:00, 16:00 and 20:00.</p>
        </div>
        <Box>
          <p className="text-sm font-semibold">Top spenders (last 7 days)</p>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {data.topSpenders.map((a) => (
                <tr key={a.id} className="border-t border-border" style={a.status === "DISAPPROVED" ? { outline: "2px solid #DC2626" } : undefined}>
                  <td className="max-w-[200px] truncate py-1.5 pr-2">{a.name}</td>
                  <td className="py-1.5 text-xs" style={{ color: a.status === "DISAPPROVED" ? "#DC2626" : "#16A34A" }}>{a.status === "DISAPPROVED" ? "▲ Rejected" : "● " + a.status.toLowerCase().replace(/_/g, " ")}</td>
                  <td className="py-1.5 text-right">{money(a.spend, currency)}</td>
                  <td className="py-1.5 text-right font-semibold">{Math.round(a.share)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      </div>
      <Box>
        <p className="text-sm font-semibold">Rejected ads to fix</p>
        {data.rejected.length === 0 ? (
          <p className="mt-1 text-sm text-muted">None. Lovely.</p>
        ) : (
          <>
            <p className="mt-1 text-xs text-muted">Deleting a rejected ad does not clear it. Edit it to follow the policy, or request a review in Account Quality.</p>
            <ul className="mt-2 space-y-1 text-sm">
              {data.rejected.map((r) => <li key={r.id} className="flex justify-between border-t border-border pt-1"><span className="truncate">{r.name}</span><span className="text-muted">{money(r.spend, currency)} · {Math.round(r.share)}% of spend</span></li>)}
            </ul>
          </>
        )}
      </Box>
    </div>
  );
}

/* ---------- Change log ---------- */
function Changes({ account }: { account: string }) {
  const [days, setDays] = useState(7);
  const { data, error } = useLoad<{ people: { name: string; count: number }[]; items: { who: string; what: string; on: string; type: string; at: string }[] }>(`/api/ads/changes?adAccountId=${account}&days=${days}`);
  const max = Math.max(1, ...(data?.people ?? []).map((p) => p.count));
  return (
    <div className="space-y-3">
      <div className="flex gap-1">{[7, 30].map((d) => <button key={d} type="button" onClick={() => setDays(d)} className="h-8 rounded-lg border px-3 text-xs font-semibold" style={days === d ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { borderColor: "#E8E6DF" }}>Last {d} days</button>)}</div>
      {!data ? (
        <Msg error={error} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
          <div className="rounded-2xl p-5 text-white" style={{ background: "#0E0E0E" }}>
            <p className="text-xs font-bold tracking-widest" style={{ color: "#FFD701" }}>CHANGES, LAST {days} DAYS</p>
            <div className="mt-4 space-y-3">
              {data.people.map((p) => (
                <div key={p.name}>
                  <div className="flex justify-between text-sm"><span>{p.name}</span><span className="font-semibold">{p.count}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-zinc-800"><div className="h-2 rounded-full" style={{ width: `${(p.count / max) * 100}%`, background: "#FFD701" }} /></div>
                </div>
              ))}
              {data.people.length === 0 && <p className="text-sm text-zinc-400">No changes in this period.</p>}
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-white">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-[#F4F2EC] text-left text-[11px] uppercase tracking-wide"><tr><th className="px-3 py-2">Who</th><th className="px-3 py-2">What changed</th><th className="px-3 py-2">On</th><th className="px-3 py-2">When</th></tr></thead>
              <tbody>
                {data.items.map((it, i) => (
                  <tr key={i} className="border-t border-border"><td className="px-3 py-2 font-medium">{it.who}</td><td className="px-3 py-2">{it.what}</td><td className="max-w-[220px] truncate px-3 py-2 text-muted">{it.on}</td><td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{new Date(it.at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
