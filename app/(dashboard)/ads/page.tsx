"use client";

/**
 * Ads: everything for running clients' Meta ads in one place. Overview,
 * Manage (on/off and budgets), Launch (bulk upload), Creative scores,
 * Alerts, Hygiene (rejections) and Change log. Paid only, never mixed with organic.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { uploadVideo } from "@/lib/schedule/upload-video";
import { PaidAdsReport } from "@/components/paid-ads-report";
import type { AdAccount } from "@/lib/meta/ads";
import type { ManagedCampaign, ScoredCreative } from "@/lib/meta/ads-tools";
import type { Performance, Recommendation } from "@/lib/meta/ads-insights";
import AdRules from "@/components/ads/ad-rules";
import PinterestAds from "@/components/ads/pinterest-ads";
import { PlatformIcon } from "@/components/platform-icon";

const KEY = "bliz.adAccount";
const TABS = [
  ["today", "Today"],
  ["overview", "Performance"],
  ["workflows", "Workflows"],
  ["manage", "Manage"],
  ["promote", "Promote posts"],
  ["launch", "Bulk launch"],
  ["scores", "Creative scores"],
  ["rules", "Rules"],
  ["alerts", "Alerts"],
  ["hygiene", "Rejections"],
  ["changes", "Change log"],
] as const;
type Tab = (typeof TABS)[number][0];
const ADS_GROUPS: Array<{ label: string; tabs: Tab[] }> = [
  { label: "Overview", tabs: ["today", "overview"] },
  { label: "Create", tabs: ["promote", "launch"] },
  { label: "Manage", tabs: ["manage", "rules", "workflows"] },
  { label: "Improve", tabs: ["scores", "alerts", "hygiene", "changes"] },
];
type AdsPlatform = "facebook" | "pinterest" | "tiktok" | "google" | "snapchat";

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
  const [tab, setTab] = useState<Tab>("today");
  const [platform, setPlatform] = useState<AdsPlatform>("facebook");
  const [accounts, setAccounts] = useState<AdAccount[] | null>(null);
  const [account, setAccount] = useState("");
  const [connectMsg, setConnectMsg] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const selectedPlatform = params.get("platform");
    if (selectedPlatform === "pinterest" || selectedPlatform === "tiktok" || selectedPlatform === "google" || selectedPlatform === "snapchat") void Promise.resolve().then(() => setPlatform(selectedPlatform));
    const q = params.get("tab");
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
  const activeGroup = ADS_GROUPS.find((group) => group.tabs.includes(tab)) ?? ADS_GROUPS[0];
  const choosePlatform = (next: AdsPlatform) => {
    setPlatform(next);
    window.history.replaceState(null, "", next === "facebook" ? `/ads?tab=${tab}` : `/ads?platform=${next}`);
  };

  return (
    <div className="space-y-5 pb-10">
      <header className="rounded-[28px] bg-[#10130F] px-6 py-8 text-white sm:px-9">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFD701]">Blizsocials / Paid media</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Campaign control, without the clutter.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/70">Choose an ad network, then focus on its campaigns, performance and next action.</p>
      </header>
      <div className="rounded-[24px] border border-[#E4E1D8] bg-white p-3 sm:p-5">
        <p className="px-2 pb-3 text-xs font-bold uppercase tracking-[0.15em] text-[#777]">Advertising network</p>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose advertising platform">
          {([["facebook", "Facebook & Instagram", "Campaign desk"], ["pinterest", "Pinterest", "Pin ads"], ["tiktok", "TikTok", "Access setup"], ["google", "Google Ads", "Access setup"], ["snapchat", "Snapchat", "Access setup"]] as const).map(([id, label, description]) => (
            <button key={id} type="button" onClick={() => choosePlatform(id)} aria-pressed={platform === id} className={`flex min-h-14 shrink-0 items-center gap-3 rounded-xl px-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111] ${platform === id ? "bg-[#10130F] text-white" : "bg-[#F5F4F0] text-[#222] hover:bg-[#EBE8DF]"}`}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white">{id === "google" ? <span aria-hidden className="text-xl font-black text-[#4285F4]">G</span> : <PlatformIcon id={id} size={20} />}</span>
              <span><strong className="block whitespace-nowrap text-sm">{label}</strong><span className={`text-[11px] ${platform === id ? "text-white/65" : "text-[#777]"}`}>{description}</span></span>
            </button>
          ))}
        </div>
      </div>
      {platform === "pinterest" ? <PinterestAds /> : platform !== "facebook" ? <AdsSetupPanel platform={platform} /> : <>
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
      </div>
      <nav className="rounded-2xl border border-[#E4E1D8] bg-white p-2" aria-label="Ads workspace">
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {ADS_GROUPS.map((group) => <button key={group.label} type="button" onClick={() => go(group.tabs[0])} aria-current={activeGroup.label === group.label ? "page" : undefined} className={`min-h-10 rounded-xl px-4 text-sm font-bold transition ${activeGroup.label === group.label ? "bg-[#10130F] text-white" : "text-[#555] hover:bg-[#F4F2EC]"}`}>{group.label}</button>)}
        </div>
        <div className="mt-2 flex gap-1 overflow-x-auto border-t border-[#ECEAE4] pt-2" role="tablist" aria-label={`${activeGroup.label} tools`}>
          {TABS.filter(([id]) => activeGroup.tabs.includes(id)).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => go(id)} className={`min-h-9 shrink-0 rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111] ${tab === id ? "bg-[#FFD701] text-[#10130F]" : "text-[#666] hover:bg-[#F4F2EC]"}`}>{label}</button>)}
        </div>
      </nav>

      {tab === "workflows" ? <AcademyWorkflows /> : connectMsg ? (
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
      ) : tab === "today" ? (
        <Today account={account} goTo={go} />
      ) : tab === "overview" ? (
        <Overview account={account} />
      ) : tab === "manage" ? (
        <Manage account={account} currency={acct?.currency} />
      ) : tab === "promote" ? (
        <Promote account={account} currency={acct?.currency} />
      ) : tab === "launch" ? (
        <Launch account={account} />
      ) : tab === "scores" ? (
        <Scores account={account} currency={acct?.currency} />
      ) : tab === "rules" ? (
        <AdRules account={account} currency={acct?.currency} />
      ) : tab === "alerts" ? (
        <Alerts />
      ) : tab === "hygiene" ? (
        <Hygiene account={account} currency={acct?.currency} />
      ) : (
        <Changes account={account} />
      )}
      </>}
    </div>
  );
}

function AdsSetupPanel({ platform }: { platform: "tiktok" | "google" | "snapchat" }) {
  const setup = {
    tiktok: { title: "TikTok Ads", summary: "Publishing access does not grant ad account access. TikTok Marketing API authorization is required.", steps: ["Approve a TikTok for Business developer app and Marketing API permissions.", "Authorize each client advertiser account or Business Center.", "Build and test current Smart+ campaign, ad group, creative and reporting flows."], url: "https://business-api.tiktok.com/portal/docs/marketing-api/v2.0", color: "#0E0E0E" },
    google: { title: "Google Ads", summary: "YouTube sign-in does not authorize Google Ads. This needs separate OAuth and API access.", steps: ["Enable Google Ads API in Google Cloud and obtain appropriate developer access.", "Authorize the agency or client ad account with the adwords OAuth scope.", "Build and test campaign, budget, ad group, creative and reporting flows."], url: "https://developers.google.com/google-ads/api/docs/get-started/introduction", color: "#4285F4" },
    snapchat: { title: "Snapchat Ads", summary: "Snap Marketing API needs an OAuth app and advertiser account access.", steps: ["Create an OAuth app in Snap Business Manager.", "Authorize the snapchat-marketing-api scope for each advertiser.", "Build and test campaign, ad squad, creative and reporting flows."], url: "https://developers.snap.com/marketing-api/Ads-API/quick-start", color: "#615400" },
  }[platform];
  return <section className="overflow-hidden rounded-[24px] border border-[#E4E1D8] bg-white">
    <div className="px-5 py-6 text-white sm:px-7" style={{ background: setup.color }}><p className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">Advertising setup</p><h2 className="mt-1 text-2xl font-bold">{setup.title}</h2><p className="mt-2 max-w-2xl text-sm text-white/85">{setup.summary}</p></div>
    <div className="grid gap-4 p-5 sm:grid-cols-3 sm:p-7">{setup.steps.map((step, i) => <div key={step} className="rounded-2xl border border-[#E4E1D8] bg-[#FAF9F6] p-4"><span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FFD701] text-sm font-bold">{i + 1}</span><p className="mt-3 text-sm font-semibold leading-6">{step}</p></div>)}</div>
    <div className="border-t border-[#E4E1D8] px-5 py-4 sm:px-7"><a href={setup.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-xl bg-[#0E0E0E] px-4 text-sm font-bold text-white">Open official setup guide ↗</a><span className="ml-3 text-xs text-[#6B6A66]">Campaign actions stay off until this connection is ready.</span></div>
  </section>;
}

function AcademyWorkflows() {
  const track = "https://blizsocials.com/creatoracademy/#/relations/funnel";
  return (
    <div className="space-y-3">
      <Box className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Ads follow-up workflows</h2>
          <p className="mt-1 text-sm text-muted">Track the next action for your website-design enquiries in Academy Client Relations.</p>
        </div>
        <a href={track} className="inline-flex min-h-10 items-center rounded-lg bg-[#FFD701] px-3 text-sm font-semibold">Open Academy lead tracker</a>
      </Box>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["First reply", "The Client Relations lead owns new enquiries from the configured Blizstudio ad. The Operations Manager can claim an unanswered enquiry after 10 staffed minutes."],
          ["Missed discovery call", "Record the missed call in Academy. The next action is due after one staffed hour."],
          ["Proposal follow-up", "Record when the proposal was sent. The next action is due after one staffed workday."],
        ].map(([title, body]) => <Box key={title}><h3 className="text-sm font-semibold">{title}</h3><p className="mt-1 text-sm text-muted">{body}</p></Box>)}
      </div>
    </div>
  );
}

const money = (v: number | null | undefined, cur = "NGN") => (v == null ? "n/a" : new Intl.NumberFormat("en-NG", { style: "currency", currency: cur, maximumFractionDigits: v < 100 ? 2 : 0 }).format(v));

/* ---------- Performance ---------- */
type AdsRange = { from: string; to: string };
const dateStart = (value: string) => Date.parse(value + "T00:00:00Z");
const reportDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const reportPeriod = ({ from, to }: AdsRange) => `${reportDate.format(dateStart(from))} to ${reportDate.format(dateStart(to))}`;
function calendarMonth(value: string, offset: number): AdsRange {
  const month = new Date(dateStart(value));
  const year = month.getUTCFullYear();
  const index = month.getUTCMonth() + offset;
  return { from: iso(Date.UTC(year, index, 1)), to: iso(Date.UTC(year, index + 1, 0)) };
}

function Overview({ account }: { account: string }) {
  const [today] = useState(() => Date.now());
  const todayDate = iso(today);
  const [selection, setSelection] = useState({
    range: { from: iso(today - 29 * DAY), to: todayDate },
    comparison: "period",
    preset: "30",
  });
  const [draft, setDraft] = useState<AdsRange>(selection.range);
  const [comparison, setComparison] = useState(selection.comparison);
  const [invalid, setInvalid] = useState(false);
  const { range } = selection;
  const days = (dateStart(range.to) - dateStart(range.from)) / DAY + 1;
  const previous = selection.comparison === "month"
    ? calendarMonth(range.from, -1)
    : { from: iso(dateStart(range.from) - days * DAY), to: iso(dateStart(range.from) - DAY) };
  const auditDays = Math.min(90, (dateStart(todayDate) - dateStart(range.from)) / DAY + 1);
  const { data: changes } = useLoad<{ items: { at: string }[] }>(`/api/ads/changes?adAccountId=${encodeURIComponent(account)}&days=${auditDays}`);
  const marks = useMemo(() => new Set((changes?.items ?? []).map((i) => iso(Date.parse(i.at)))), [changes]);

  function preset(value: string) {
    const next = value === "last-month"
      ? calendarMonth(todayDate, -1)
      : { from: iso(today - (Number(value) - 1) * DAY), to: todayDate };
    const mode = value === "last-month" ? "month" : "period";
    setDraft(next);
    setComparison(mode);
    setSelection({ range: next, comparison: mode, preset: value });
    setInvalid(false);
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.from || !draft.to || draft.from > draft.to || draft.to > todayDate) {
      setInvalid(true);
      return;
    }
    setSelection({ range: draft, comparison, preset: "custom" });
    setInvalid(false);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        {[["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["last-month", "Last full month"]].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={selection.preset === id} onClick={() => preset(id)} className="min-h-11 rounded-lg border px-3 text-xs font-semibold" style={selection.preset === id ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { borderColor: "#E8E6DF" }}>
            {label}
          </button>
        ))}
      </div>
      <form onSubmit={apply} className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 gap-1 text-xs font-semibold">Start date
          <input type="date" required max={todayDate} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className="min-h-11 min-w-0 rounded-lg border border-border bg-white px-2 text-sm" />
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-semibold">End date
          <input type="date" required max={todayDate} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} className="min-h-11 min-w-0 rounded-lg border border-border bg-white px-2 text-sm" />
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-semibold">Compare with
          <select value={comparison} onChange={(e) => setComparison(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-border bg-white px-2 text-sm">
            <option value="period">Previous equal period</option>
            <option value="month">Previous calendar month</option>
          </select>
        </label>
        <button className="min-h-11 rounded-lg bg-[#FFD701] px-4 text-sm font-bold">Apply dates</button>
      </form>
      {invalid && <p role="alert" className="text-sm text-red-700">Choose a start date on or before the end date.</p>}
      <p aria-live="polite" className="text-xs text-muted">{reportPeriod(range)} compared with {reportPeriod(previous)}</p>
      <PaidAdsReport full accountId={account} marks={marks} from={range.from} to={range.to} prevFrom={previous.from} prevTo={previous.to} rangeLabel={reportPeriod(range)} />
    </div>
  );
}

/* ---------- Today ---------- */
type TodayData = { currency: string; mainLabel: string; recs: Recommendation[]; pacing: { today: number; yesterday: number; weekAvg: number; projectedMonth: number; activeBudgets: number } };
const SEV: Record<Recommendation["severity"], [string, string, string]> = {
  urgent: ["Urgent", "#DC2626", "#FEF2F2"],
  act: ["Act now", "#EA580C", "#FFF7ED"],
  opportunity: ["Opportunity", "#16A34A", "#F0FDF4"],
  info: ["Good to know", "#2B4C9B", "#F4F7FF"],
};
function Today({ account, goTo }: { account: string; goTo: (t: Tab) => void }) {
  const { data, error, reload } = useLoad<TodayData>(`/api/ads/today?adAccountId=${account}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  if (!data) return <Msg error={error} text="Checking every campaign, ad set and ad from the last 7 days…" />;
  const m = (v: number) => money(v, data.currency);
  async function run(r: Recommendation) {
    const a = r.action;
    if (!a) return;
    if (!window.confirm(`${a.label}?\n\n${r.why}\n\nThis changes the live ad account.`)) return;
    setBusy(a.id);
    try {
      if (a.type === "pause") await api("/api/ads/status", { id: a.id, status: "PAUSED" });
      else await api("/api/ads/budget", { id: a.id, amount: a.value });
      setDone((d) => ({ ...d, [a.id]: a.type === "pause" ? "Paused" : "Budget raised" }));
    } catch (e) {
      setDone((d) => ({ ...d, [a.id]: e instanceof Error ? e.message : "Failed" }));
    } finally {
      setBusy(null);
    }
  }
  const order = ["urgent", "act", "opportunity", "info"];
  const recs = [...data.recs].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {([["Spent today", m(data.pacing.today)], ["Yesterday", m(data.pacing.yesterday)], ["Daily average (7 days)", m(data.pacing.weekAvg)], ["Live daily budgets", m(data.pacing.activeBudgets)], ["30-day spend at this pace", m(data.pacing.projectedMonth)]] as const).map(([l, v], i) => (
          <div key={l} className="rounded-xl border border-border p-4" style={i === 0 ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { background: "#fff" }}>
            <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: i === 0 ? "#FFD701" : undefined }}>{l}</p>
            <p className="mt-1 text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>{v}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold">What to do today ({recs.filter((r) => r.severity !== "info").length})</p>
        <button type="button" onClick={reload} className="h-7 rounded-lg border border-border px-2 text-xs">Check again</button>
        <span className="ml-auto text-[11px] text-muted">Based on the last 7 days against the 7 before. Main result: {data.mainLabel.toLowerCase()}.</span>
      </div>
      {recs.map((r, i) => {
        const [label, col, bg] = SEV[r.severity];
        return (
          <div key={i} className="flex flex-wrap items-start gap-3 rounded-2xl border p-4" style={{ background: bg, borderColor: col + "33" }}>
            <span className="rounded-md px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: col }}>{label}</span>
            <div className="min-w-[240px] flex-1">
              <p className="text-sm font-semibold">{r.title}</p>
              <p className="mt-0.5 text-sm text-zinc-700">{r.why}</p>
            </div>
            {r.action && (done[r.action.id] ? (
              <span className="text-sm font-semibold text-green-700">{done[r.action.id]}</span>
            ) : (
              <button type="button" disabled={busy === r.action.id} onClick={() => run(r)} className="h-9 rounded-lg px-4 text-sm font-bold disabled:opacity-50" style={{ background: "#0E0E0E", color: "#fff" }}>{r.action.label}</button>
            ))}
            {!r.action && r.title.startsWith("Creative fatigue") && <button type="button" onClick={() => goTo("launch")} className="h-9 rounded-lg border border-border bg-white px-4 text-sm font-semibold">Launch fresh creatives</button>}
          </div>
        );
      })}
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
type Row = { id: string; file: File; preview: string; kind: "image" | "video"; ratio: number | null; seconds: number | null; name: string; primaryText: string; headline: string; link: string; cta: string; state: "ready" | "uploading" | "launching" | "done" | "failed"; note?: string };
type Formats = { mainLabel: string; accountCpr: number | null; formats: { format: string; ads: number; spend: number; results: number; costPerResult: number | null; avgCtr: number | null }[] };
const CTAS = [["LEARN_MORE", "Learn more"], ["SHOP_NOW", "Shop now"], ["SIGN_UP", "Sign up"], ["MESSAGE_PAGE", "Send message"], ["CONTACT_US", "Contact us"], ["BOOK_TRAVEL", "Book now"], ["GET_OFFER", "Get offer"], ["DOWNLOAD", "Download"], ["ORDER_NOW", "Order now"], ["WHATSAPP_MESSAGE", "Send WhatsApp message"]];

function measure(file: File, url: string): Promise<{ ratio: number | null; seconds: number | null }> {
  return new Promise((resolve) => {
    if (file.type.startsWith("video")) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => resolve({ ratio: v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : null, seconds: v.duration || null });
      v.onerror = () => resolve({ ratio: null, seconds: null });
      v.src = url;
    } else {
      const i = new Image();
      i.onload = () => resolve({ ratio: i.naturalWidth / i.naturalHeight, seconds: null });
      i.onerror = () => resolve({ ratio: null, seconds: null });
      i.src = url;
    }
  });
}

/** Score a creative before it spends: 60 points from this account's own history for the format, 40 from proven best practice. */
function preScore(r: Row, h: Formats | null): { score: number; notes: string[] } {
  const notes: string[] = [];
  let hist = 30;
  const fmt = h?.formats.find((f) => f.format === (r.kind === "video" ? "Video" : "Image"));
  if (fmt?.costPerResult && h?.accountCpr && fmt.results >= 3) {
    const idx = Math.max(0.5, Math.min(1.6, h.accountCpr / fmt.costPerResult));
    hist = Math.round(((idx - 0.5) / 1.1) * 60);
    const diff = Math.round((1 - fmt.costPerResult / h.accountCpr) * 100);
    notes.push(`${r.kind === "video" ? "Videos" : "Images"} in this account cost ${Math.abs(diff)}% ${diff >= 0 ? "less" : "more"} per ${h.mainLabel.toLowerCase().replace(/s$/, "")} than average (${fmt.ads} ads).`);
  } else notes.push(`Not enough ${r.kind} history in this account yet, so the format counts as average.`);
  let bp = 0;
  if (r.ratio != null && r.ratio <= 0.85) { bp += 12; notes.push("Vertical (4:5 or 9:16): fills the phone screen."); } else if (r.ratio != null) notes.push("Not vertical: square or wide creatives get less screen space on phones.");
  if (r.kind === "image") bp += 8;
  else if (r.seconds != null && r.seconds <= 30) { bp += 8; notes.push(`${Math.round(r.seconds)} seconds long: short enough to hold attention.`); } else if (r.seconds != null) notes.push(`${Math.round(r.seconds)} seconds long: consider a cut under 30 seconds.`);
  const len = r.primaryText.trim().length;
  if (len >= 20 && len <= 125) bp += 8; else notes.push(len ? `Primary text is ${len} characters: 20 to 125 shows in full without "See more".` : "Add primary text.");
  if (r.headline.trim() && r.headline.length <= 40) bp += 6; else notes.push("Headline: keep it under 40 characters.");
  if (/^https:\/\/.+\..+/.test(r.link)) bp += 6; else notes.push("Add a working https:// link.");
  return { score: Math.min(100, hist + bp), notes };
}

function Launch({ account }: { account: string }) {
  const { data: camps } = useLoad<ManagedCampaign[]>(`/api/ads/structure?adAccountId=${account}`);
  const { data: pages } = useLoad<{ id: string; name: string; instagramId: string | null; instagram: string | null }[]>(`/api/ads/pages`);
  const { data: hist } = useLoad<Formats>(`/api/ads/formats?adAccountId=${account}`);
  const [adsets, setAdsets] = useState<string[]>([]);
  const [page, setPage] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [defaults, setDefaults] = useState({ primaryText: "", headline: "", link: "https://", cta: "LEARN_MORE" });
  const [naming, setNaming] = useState("{client} | {format} | {file} | {date}");
  const [utm, setUtm] = useState(true);
  const [goLive, setGoLive] = useState(false);
  const [running, setRunning] = useState(false);
  const [showCsv, setShowCsv] = useState(false);

  const client = pages?.find((p) => p.id === page)?.name.trim() ?? "Client";
  const nameFor = (f: File, kind: string, i: number) =>
    naming.replace("{client}", client).replace("{format}", kind === "video" ? "Video" : "Image").replace("{file}", f.name.replace(/\.[^.]+$/, "")).replace("{date}", new Date().toISOString().slice(0, 10)).replace("{n}", String(i + 1));

  const add = async (files: FileList | null) => {
    if (!files) return;
    const list = [...files].filter((f) => /^image\/|^video\//.test(f.type));
    const next: Row[] = await Promise.all(list.map(async (f, i) => {
      const preview = URL.createObjectURL(f);
      const kind = f.type.startsWith("video") ? "video" : "image";
      const m = await measure(f, preview);
      return { id: `${Date.now()}-${i}`, file: f, preview, kind, ...m, name: nameFor(f, kind, rows.length + i), ...defaults, state: "ready" as const };
    }));
    setRows((r) => [...r, ...next].slice(0, 200));
  };
  const edit = (id: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const open = (x: Row) => x.state === "ready" || x.state === "failed";
  const applyAll = () => setRows((r) => r.map((x) => (open(x) ? { ...x, ...defaults } : x)));
  const renameAll = () => setRows((r) => r.map((x, i) => (open(x) ? { ...x, name: nameFor(x.file, x.kind, i) } : x)));

  function importCsv(text: string) {
    const lines = text.trim().split(/\r?\n/);
    const head = lines.shift()?.split(",").map((h) => h.trim().toLowerCase()) ?? [];
    const col = (cells: string[], k: string) => cells[head.indexOf(k)]?.trim() ?? "";
    let matched = 0;
    setRows((r) => r.map((x) => {
      const line = lines.find((l) => l.split(",")[head.indexOf("file_name")]?.trim() === x.file.name);
      if (!line) return x;
      matched++;
      const c = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((v) => v.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"')) ?? [];
      return { ...x, name: col(c, "ad_name") || x.name, primaryText: col(c, "primary_text") || x.primaryText, headline: col(c, "headline") || x.headline, link: col(c, "link") || x.link, cta: col(c, "cta") || x.cta };
    }));
    window.alert(`CSV read. Rows are matched to creatives by file_name.${matched ? "" : " No file names matched yet: add the creatives first."}`);
  }

  const withUtm = (link: string, adsetName: string, adName: string) => {
    if (!utm) return link;
    try {
      const u = new URL(link);
      const set = (k: string, v: string) => !u.searchParams.has(k) && u.searchParams.set(k, v);
      set("utm_source", "meta"); set("utm_medium", "paid_social"); set("utm_campaign", adsetName); set("utm_content", adName);
      return u.toString();
    } catch { return link; }
  };

  async function launch() {
    const todo = rows.filter(open);
    if (!adsets.length || !page) return window.alert("Choose at least one ad set and the Page first.");
    if (!todo.length) return;
    const names = camps?.flatMap((c) => c.adsets).filter((s) => adsets.includes(s.id)).map((s) => s.name) ?? [];
    if (!window.confirm(`Create ${todo.length * adsets.length} ad${todo.length * adsets.length === 1 ? "" : "s"} (${todo.length} creative${todo.length === 1 ? "" : "s"} in ${adsets.length} ad set${adsets.length === 1 ? "" : "s"}: ${names.join(", ")})${goLive ? " and switch them ON straight away" : " as PAUSED, so nothing spends until you turn them on"}?`)) return;
    setRunning(true);
    const pg = pages?.find((p) => p.id === page);
    for (const r of todo) {
      try {
        edit(r.id, { state: "uploading", note: undefined });
        const mediaUrl = await uploadVideo(r.file);
        edit(r.id, { state: "launching" });
        const ids: string[] = [];
        for (const as of adsets) {
          const asName = camps?.flatMap((c) => c.adsets).find((s) => s.id === as)?.name ?? "";
          const res = await api<{ adId: string }>("/api/ads/launch", { accountId: account, adsetId: as, pageId: page, instagramId: pg?.instagramId, goLive, row: { name: r.name, mediaUrl, kind: r.kind, primaryText: r.primaryText, headline: r.headline, link: withUtm(r.link, asName, r.name), cta: r.cta } });
          ids.push(res.adId);
        }
        edit(r.id, { state: "done", note: `${ids.length} ad${ids.length === 1 ? "" : "s"} created` });
      } catch (e) {
        edit(r.id, { state: "failed", note: e instanceof Error ? e.message : "Failed" });
      }
    }
    setRunning(false);
  }

  const done = rows.filter((r) => r.state === "done").length;
  const scoreColor = (s: number) => (s >= 75 ? "#16A34A" : s >= 55 ? "#65A30D" : s >= 40 ? "#CA8A04" : "#DC2626");
  return (
    <div className="space-y-3">
      <Box className="space-y-3">
        <p className="text-sm font-semibold">1. Where should the ads go? (tick one or more ad sets)</p>
        <div className="grid gap-2 md:grid-cols-[1fr_280px]">
          <div className="max-h-48 overflow-y-auto rounded-lg border border-border p-2 text-sm">
            {camps?.map((c) => (
              <div key={c.id} className="mb-1">
                <p className="text-xs font-semibold text-muted">{c.name}</p>
                {c.adsets.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 py-0.5 pl-2">
                    <input type="checkbox" checked={adsets.includes(s.id)} onChange={(e) => setAdsets((a) => (e.target.checked ? [...a, s.id] : a.filter((x) => x !== s.id)))} />
                    <span className="truncate">{s.name}</span><span className="text-[11px] text-muted">{s.effective.toLowerCase().replace(/_/g, " ")}</span>
                  </label>
                ))}
              </div>
            ))}
            {!camps && <p className="text-muted">Loading campaigns…</p>}
          </div>
          <select value={page} onChange={(e) => setPage(e.target.value)} className="h-9 rounded-lg border border-border bg-white px-3 text-sm">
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
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={applyAll} className="h-8 rounded-lg border border-border px-3 text-xs font-semibold">Apply text to all rows</button>
          <span className="text-xs text-muted">Naming rule</span>
          <input value={naming} onChange={(e) => setNaming(e.target.value)} className="h-8 w-72 rounded-lg border border-border px-2 text-xs" title="Use {client}, {format}, {file}, {date} and {n}" />
          <button type="button" onClick={renameAll} className="h-8 rounded-lg border border-border px-3 text-xs font-semibold">Rename all</button>
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={utm} onChange={(e) => setUtm(e.target.checked)} /> Add UTM tags to links (source, medium, ad set, ad name)</label>
          <button type="button" onClick={() => setShowCsv((v) => !v)} className="h-8 rounded-lg border border-border px-3 text-xs font-semibold">Import text from a spreadsheet (CSV)</button>
        </div>
        {showCsv && (
          <div className="rounded-lg bg-[#F4F2EC] p-3 text-xs">
            <p>Columns: <code>file_name, ad_name, primary_text, headline, link, cta</code>. Each line is matched to the creative with the same file name.</p>
            <input type="file" accept=".csv,text/csv" className="mt-2" onChange={async (e) => { const f = e.target.files?.[0]; if (f) importCsv(await f.text()); }} />
          </div>
        )}
        <p className="text-sm font-semibold">3. Drop your creatives (images or videos, up to 200)</p>
        <label className="flex h-28 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-border text-sm text-muted" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer.files); }}>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" className="hidden" onChange={(e) => void add(e.target.files)} />
          Drag files here or click to choose
        </label>
        <p className="rounded-lg bg-[#F4F7FF] p-2 text-xs text-[#2B4C9B]">Every creative gets a score before it spends: up to 60 points from how that format has performed in this ad account, and up to 40 for proven basics (vertical, short video, text length, headline, working link). Meta&apos;s automatic &quot;creative enhancements&quot; are switched off on every ad we create, so your creative runs exactly as designed.</p>
      </Box>

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-border bg-white">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white">
              <tr><th className="px-2 py-2">Creative</th><th className="px-2 py-2">Score</th><th className="px-2 py-2">Ad name</th><th className="px-2 py-2">Primary text</th><th className="px-2 py-2">Headline</th><th className="px-2 py-2">Link</th><th className="px-2 py-2">Button</th><th className="px-2 py-2">Status</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const sc = preScore(r, hist);
                return (
                  <tr key={r.id} className="border-t border-border align-top">
                    <td className="px-2 py-2">{r.kind === "image" ? <img src={r.preview} alt="" className="h-14 w-14 rounded object-cover" /> : <video src={r.preview} className="h-14 w-14 rounded object-cover" muted />}</td>
                    <td className="px-2 py-2"><span className="rounded-md px-2 py-1 text-xs font-bold text-white" style={{ background: scoreColor(sc.score) }} title={sc.notes.join("\n")}>{sc.score}</span><ul className="mt-1 w-44 list-disc pl-4 text-[10px] text-muted">{sc.notes.slice(0, 3).map((n) => <li key={n}>{n}</li>)}</ul></td>
                    <td className="px-2 py-2"><input value={r.name} onChange={(e) => edit(r.id, { name: e.target.value })} className="h-8 w-44 rounded border border-border px-1" /></td>
                    <td className="px-2 py-2"><textarea value={r.primaryText} onChange={(e) => edit(r.id, { primaryText: e.target.value })} rows={2} className="w-48 rounded border border-border p-1" /></td>
                    <td className="px-2 py-2"><input value={r.headline} onChange={(e) => edit(r.id, { headline: e.target.value })} className="h-8 w-36 rounded border border-border px-1" /></td>
                    <td className="px-2 py-2"><input value={r.link} onChange={(e) => edit(r.id, { link: e.target.value })} className="h-8 w-44 rounded border border-border px-1" /></td>
                    <td className="px-2 py-2"><select value={r.cta} onChange={(e) => edit(r.id, { cta: e.target.value })} className="h-8 rounded border border-border">{CTAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                    <td className="px-2 py-2 text-xs">
                      <span className="font-semibold" style={{ color: r.state === "done" ? "#15803D" : r.state === "failed" ? "#B91C1C" : undefined }}>{({ ready: "Ready", uploading: "Uploading…", launching: "Creating ads…", done: "Created", failed: "Failed" } as const)[r.state]}</span>
                      {r.note && <p className="max-w-[180px] text-muted">{r.note}</p>}
                    </td>
                    <td className="px-2 py-2">{open(r) && <button type="button" onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))} className="text-xs text-muted">Remove</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={goLive} onChange={(e) => setGoLive(e.target.checked)} /> Switch ads on immediately (otherwise they are created paused)</label>
          <div className="flex-1" />
          <span className="text-sm text-muted">{done} of {rows.length} creatives done</span>
          <button type="button" disabled={running} onClick={launch} className="h-10 rounded-lg px-5 text-sm font-bold disabled:opacity-50" style={{ background: "#FFD701", color: "#0E0E0E" }}>{running ? "Launching…" : `Launch ${rows.filter(open).length * Math.max(1, adsets.length)} ads`}</button>
        </div>
      )}
    </div>
  );
}

/* ---------- Creative scores ---------- */
function Scores({ account, currency }: { account: string; currency?: string }) {
  const { data, error } = useLoad<ScoredCreative[]>(`/api/ads/scores?adAccountId=${account}`);
  const { data: fmts } = useLoad<Formats>(`/api/ads/formats?adAccountId=${account}`);
  if (!data) return <Msg error={error} text="Scoring every creative from the last 90 days…" />;
  if (!data.length) return <Msg text="No ads spent money in the last 90 days, so there is nothing to score yet." />;
  const color = (s: number) => (s >= 75 ? "#16A34A" : s >= 55 ? "#65A30D" : s >= 40 ? "#CA8A04" : "#DC2626");
  return (
    <div className="space-y-3">
      {fmts && fmts.formats.length > 0 && (
        <Box>
          <p className="text-sm font-semibold">Which formats win in this account (last 90 days)</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {[...fmts.formats].sort((a, b) => (a.costPerResult ?? Infinity) - (b.costPerResult ?? Infinity)).map((f, i) => (
              <div key={f.format} className="rounded-xl p-3" style={{ background: i === 0 ? "#F0FDF4" : "#F4F2EC" }}>
                <p className="text-sm font-semibold">{i === 0 ? "🏆 " : ""}{f.format}</p>
                <p className="text-xs text-muted">{f.ads} ads · {money(f.spend, currency)} spent · {f.results} {fmts.mainLabel.toLowerCase()}</p>
                <p className="text-sm font-semibold">{f.costPerResult != null ? `${money(f.costPerResult, currency)} each` : "no results yet"}</p>
              </div>
            ))}
          </div>
        </Box>
      )}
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
type HygieneData = { accountRestricted: boolean; totalAds: number; rejectedCount: number; rejectionRate: number; risk: string; rejected: { id: string; name: string; spend: number; share: number; reasons?: string[] }[]; topSpenders: { id: string; name: string; status: string; spend: number; share: number }[] };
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
              {data.rejected.map((r) => (
                <li key={r.id} className="border-t border-border pt-1">
                  <div className="flex justify-between gap-2"><span className="truncate font-medium">{r.name}</span><span className="shrink-0 text-muted">{money(r.spend, currency)} · {Math.round(r.share)}% of spend</span></div>
                  {r.reasons?.length ? <p className="text-xs text-red-700">Why Meta rejected it: {r.reasons.join(" · ")}</p> : null}
                </li>
              ))}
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
  const [now] = useState(() => Date.now());
  const perfUrl = `/api/ads/performance?adAccountId=${account}&since=${iso(now - (days + 3) * DAY)}&until=${iso(now)}&prevSince=${iso(now - (days + 4) * DAY)}&prevUntil=${iso(now - (days + 4) * DAY)}`;
  const { data: perf } = useLoad<Performance>(perfUrl);
  const impact = (at: string) => {
    if (!perf) return null;
    const day = Date.parse(iso(Date.parse(at)) + "T12:00:00Z");
    const win = (from: number, to: number) => {
      const rows = perf.daily.filter((d) => { const t = Date.parse(d.date + "T12:00:00Z"); return t >= from && t <= to; });
      const sp = rows.reduce((x, d) => x + d.spend, 0), rs = rows.reduce((x, d) => x + d.results, 0);
      return rows.length ? (rs ? sp / rs : null) : undefined;
    };
    const before = win(day - 3 * DAY, day - DAY), after = win(day + DAY, day + 3 * DAY);
    if (before == null || after === undefined || after === null) return null;
    return { before, after, pct: Math.round(((after - before) / before) * 100) };
  };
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
              <thead className="bg-[#F4F2EC] text-left text-[11px] uppercase tracking-wide"><tr><th className="px-3 py-2">Who</th><th className="px-3 py-2">What changed</th><th className="px-3 py-2">On</th><th className="px-3 py-2">When</th><th className="px-3 py-2" title="Account cost per result for the 3 days before and the 3 days after the change">Cost per result after</th></tr></thead>
              <tbody>
                {data.items.map((it, i) => (
                  <tr key={i} className="border-t border-border"><td className="px-3 py-2 font-medium">{it.who}</td><td className="px-3 py-2">{it.what}</td><td className="max-w-[220px] truncate px-3 py-2 text-muted">{it.on}</td><td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{new Date(it.at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}</td><td className="whitespace-nowrap px-3 py-2 text-xs">{(() => { const im = impact(it.at); return im ? <span style={{ color: im.pct <= 0 ? "#15803D" : "#B91C1C" }} className="font-semibold">{im.pct <= 0 ? "▼" : "▲"} {Math.abs(im.pct)}% <span className="font-normal text-muted">({money(im.before, perf?.account.currency)} to {money(im.after, perf?.account.currency)})</span></span> : <span className="text-muted">too soon</span>; })()}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Promote posts: several existing Instagram posts, one budget ---------------- */

type PromotablePost = { id: string; caption: string; type: string; thumb: string | null; permalink: string; timestamp: string; eligible: boolean | null; reason: string | null };
type PromoteResult = { campaignId: string; adsets: number; ads: { postId: string; adId?: string; error?: string }[] };

function Promote({ account, currency }: { account: string; currency?: string }) {
  const { data: pages, error: pagesErr } = useLoad<{ id: string; name: string; instagramId: string | null; instagram: string | null }[]>(`/api/ads/pages`);
  const igPages = (pages ?? []).filter((p) => p.instagramId);
  const [page, setPage] = useState("");
  const pg = igPages.find((p) => p.id === page);
  const { data: posts, error: postsErr } = useLoad<PromotablePost[]>(pg ? `/api/ads/promote?instagramId=${pg.instagramId}` : null);
  const [picked, setPicked] = useState<Record<string, number | null>>({});
  const [today] = useState(() => iso(Date.now()));
  const [f, setF] = useState(() => ({ name: "", goal: "messages", budgetType: "daily", budget: 5000, startDate: iso(Date.now()), endDate: iso(Date.now() + 7 * DAY), countries: "NG", ageMin: 18, ageMax: 45 }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<PromoteResult | null>(null);
  const [interests, setInterests] = useState<{ id: string; name: string }[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: string; name: string; size: number | null; path: string }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { void Promise.resolve().then(() => setHits([])); return; }
    const t = setTimeout(() => { api<typeof hits>(`/api/ads/promote/interests?q=${encodeURIComponent(q)}`).then(setHits).catch(() => setHits([])); }, 350);
    return () => clearTimeout(t);
  }, [q]);
  const cur = currency === "NGN" ? "₦" : currency ? `${currency} ` : "";
  const ids = Object.keys(picked);
  const minTotal = ids.reduce((t, k) => t + (picked[k] ?? 0), 0);

  const toggle = (id: string) => setPicked((p) => { const n = { ...p }; if (id in n) delete n[id]; else n[id] = null; return n; });

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!pg) return;
    const codes = f.countries.split(/[,\s]+/).map((c) => c.trim().toUpperCase()).filter(Boolean).map((c) => ({ USA: "US", UK: "GB", UAE: "AE" } as Record<string, string>)[c] ?? c);
    const badCodes = codes.filter((c) => !/^[A-Z]{2}$/.test(c));
    if (badCodes.length) { setErr(`Use two-letter country codes: ${badCodes.join(", ")} is not one (Nigeria NG, United States US, United Kingdom GB, Ghana GH)`); return; }
    setBusy(true); setErr(null); setDone(null);
    try {
      const name = f.name.trim() || `${pg.instagram ?? pg.name} | Promote ${ids.length} posts | ${today}`;
      const r = await api<PromoteResult>("/api/ads/promote", {
        accountId: account, pageId: pg.id, instagramId: pg.instagramId, name, goal: f.goal, budgetType: f.budgetType, budget: Number(f.budget),
        startDate: f.startDate, endDate: f.endDate || null, countries: [...new Set(codes)], interests,
        ageMin: Number(f.ageMin), ageMax: Number(f.ageMax), posts: ids.map((id) => ({ id, minSpend: picked[id] || null })),
      });
      setDone(r); setPicked({});
    } catch (x) { setErr(x instanceof Error ? x.message : "Failed"); } finally { setBusy(false); }
  }

  const input = "mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm";
  return (
    <div className="space-y-4">
      <Box className="space-y-2">
        <p className="text-sm">Tick the client&apos;s Instagram posts, set one budget, and Meta spends it on whichever posts work best. Each post keeps its likes and comments. Give a post a minimum spend if it must get money. Everything is created <b>paused</b>: check it, then switch it on in Manage.</p>
        {pagesErr ? <Msg error={pagesErr} /> : !pages ? <Msg /> : (
          <label className="block text-sm">Client (Facebook Page with Instagram)
            <select className={input} value={page} onChange={(e) => { setPage(e.target.value); setPicked({}); setDone(null); }}>
              <option value="">Choose a client</option>
              {igPages.map((p) => <option key={p.id} value={p.id}>{p.name} (@{p.instagram})</option>)}
            </select>
          </label>
        )}
      </Box>

      {done && (
        <Box className="space-y-1 text-sm">
          <p className="font-semibold">Campaign created, paused: {done.ads.filter((a) => a.adId).length} of {done.ads.length} posts became ads in {done.adsets} ad set{done.adsets > 1 ? "s" : ""}.</p>
          {done.ads.filter((a) => a.error).map((a) => <p key={a.postId} className="text-red-700">Post {a.postId}: {a.error}</p>)}
          <p className="text-muted">Switch it on from the Manage tab, or in Ads Manager (campaign {done.campaignId}).</p>
        </Box>
      )}

      {pg && (postsErr ? <Msg error={postsErr} /> : !posts ? <Msg text="Loading posts…" /> : (
        <form onSubmit={create} className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {posts.map((p) => {
              const on = p.id in picked;
              const blocked = p.eligible === false;
              return (
                <div key={p.id} className={`overflow-hidden rounded-2xl border bg-white ${on ? "border-black ring-2 ring-[#F5C518]" : "border-border"} ${blocked ? "opacity-50" : ""}`}>
                  <button type="button" disabled={blocked} onClick={() => toggle(p.id)} className="block w-full text-left">
                    {p.thumb ? <img src={p.thumb} alt="" className="aspect-square w-full object-cover" /> : <div className="flex aspect-square items-center justify-center bg-gray-100 text-xs text-muted">{p.type}</div>}
                    <div className="space-y-1 p-2 text-xs">
                      <p className="font-semibold">{on ? "✓ Selected" : p.type} · {new Date(p.timestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
                      <p className="line-clamp-2 text-muted">{p.caption || "No caption"}</p>
                      {blocked && <p className="text-red-700">Can&apos;t be promoted{p.reason ? `: ${p.reason}` : ""}</p>}
                    </div>
                  </button>
                  {on && (
                    <label className="block border-t border-border p-2 text-xs">Minimum spend ({cur.trim() || "amount"}, optional)
                      <input type="number" min={0} className="mt-1 w-full rounded-lg border border-border px-2 py-1" value={picked[p.id] ?? ""} onChange={(e) => setPicked((x) => ({ ...x, [p.id]: e.target.value ? Number(e.target.value) : null }))} />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          <Box className="h-fit space-y-3 text-sm lg:sticky lg:top-4">
            <p className="font-semibold">{ids.length} post{ids.length === 1 ? "" : "s"} selected</p>
            <label className="block">Goal
              <select className={input} value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })}>
                <option value="messages">More DMs</option><option value="profile">Profile visits</option><option value="engagement">Likes and comments</option><option value="reach">Reach</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">Budget type
                <select className={input} value={f.budgetType} onChange={(e) => setF({ ...f, budgetType: e.target.value })}><option value="daily">Per day</option><option value="lifetime">Total</option></select>
              </label>
              <label className="block">Budget ({cur.trim() || currency})
                <input type="number" min={1} className={input} value={f.budget} onChange={(e) => setF({ ...f, budget: Number(e.target.value) })} />
              </label>
              <label className="block">Start<input type="date" className={input} value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></label>
              <label className="block">End<input type="date" className={input} value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></label>
              <label className="block">Age from<input type="number" min={18} max={65} className={input} value={f.ageMin} onChange={(e) => setF({ ...f, ageMin: Number(e.target.value) })} /></label>
              <label className="block">Age to<input type="number" min={18} max={65} className={input} value={f.ageMax} onChange={(e) => setF({ ...f, ageMax: Number(e.target.value) })} /></label>
            </div>
            <div className="space-y-1">
              <label className="block">Detailed targeting (interests, behaviours)
                <input className={input} value={q} placeholder="Search, e.g. small business, baking, fashion" onChange={(e) => setQ(e.target.value)} />
              </label>
              {hits.length > 0 && (
                <div className="max-h-48 overflow-auto rounded-xl border border-border">
                  {hits.filter((h) => !interests.some((i) => i.id === h.id)).map((h) => (
                    <button key={h.id} type="button" onClick={() => { setInterests((x) => [...x, { id: h.id, name: h.name }].slice(0, 25)); setQ(""); setHits([]); }} className="block w-full px-3 py-1.5 text-left text-xs hover:bg-gray-50">
                      <b>{h.name}</b>{h.path ? <span className="text-muted"> · {h.path}</span> : null}{h.size ? <span className="text-muted"> · up to {h.size.toLocaleString("en-NG")}</span> : null}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-1">
                {interests.map((i) => <button key={i.id} type="button" onClick={() => setInterests((x) => x.filter((y) => y.id !== i.id))} className="rounded-full bg-[#F5C518] px-2 py-0.5 text-xs font-semibold">{i.name} ×</button>)}
              </div>
              <p className="text-xs text-muted">{interests.length ? "Meta shows the ads to people matching any of these." : "Leave empty to let Meta find the audience itself (Advantage+ audience)."}</p>
            </div>
            <label className="block">Countries (two-letter codes: NG, US, GB, GH)<input className={input} value={f.countries} onChange={(e) => setF({ ...f, countries: e.target.value })} /></label>
            <label className="block">Campaign name (optional)<input className={input} value={f.name} placeholder="Filled in for you" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            {minTotal > 0 && <p className={minTotal >= f.budget ? "text-red-700" : "text-muted"}>Minimum spends: {cur}{minTotal.toLocaleString("en-NG")} of {cur}{Number(f.budget).toLocaleString("en-NG")}</p>}
            {err && <p className="rounded-lg bg-red-50 p-2 text-red-700">{err}</p>}
            <button disabled={busy || !ids.length} className="h-10 w-full rounded-xl bg-[#F5C518] font-semibold disabled:opacity-50">{busy ? "Creating…" : `Create paused campaign`}</button>
            <p className="text-xs text-muted">Shown on Instagram only. Nothing spends until it is switched on.</p>
          </Box>
        </form>
      ))}
    </div>
  );
}
