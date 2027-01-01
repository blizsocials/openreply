"use client";

import { useCallback, useEffect, useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";

type Connection = { id: string; clientName: string; name: string; platform: string };
type Account = { id: string; name?: string; currency?: string };
type Entity = { id: string; name?: string; status?: string; objective_type?: string; campaign_id?: string; ad_group_id?: string; pin_id?: string; daily_spend_cap?: number };
type Data = { accounts: Account[]; campaigns?: Entity[]; groups?: Entity[]; ads?: Entity[]; hasMore?: boolean };
const field = "min-h-11 w-full rounded-xl border border-[#DDDAD1] bg-white px-3 text-sm focus:border-[#0E0E0E] focus:outline-none";
const money = (micro?: number, currency = "USD") => micro == null ? "No cap" : new Intl.NumberFormat("en", { style: "currency", currency }).format(micro / 1_000_000);
const box = "rounded-2xl border border-[#E4E1D8] bg-white p-4 sm:p-5";

async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const result = await response.json().catch(() => null);
  if (!result?.success) throw new Error(result?.error || "Pinterest did not answer. Please try again.");
  return result.data as T;
}

export default function PinterestAds() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [connectionId, setConnectionId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [campaignName, setCampaignName] = useState("");
  const [objective, setObjective] = useState("AWARENESS");
  const [dailyBudget, setDailyBudget] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupBudget, setGroupBudget] = useState("");
  const [groupId, setGroupId] = useState("");
  const [pinId, setPinId] = useState("");
  const [adName, setAdName] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [budgetEdit, setBudgetEdit] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch("/api/connect-links").then((r) => r.json()).then((p) => {
      const list: Connection[] = (p?.data?.connections ?? []).filter((c: Connection) => c.platform === "pinterest");
      setConnections(list);
      setConnectionId((v) => v || list[0]?.id || "");
    }).catch(() => setError("Could not load Pinterest connections."));
  }, []);

  const load = useCallback(async () => {
    if (!connectionId) return;
    setError("");
    try {
      const base = `/api/ads/pinterest?connectionId=${encodeURIComponent(connectionId)}`;
      const first = await request<Data>(base);
      const chosen = first.accounts.some((a) => a.id === accountId) ? accountId : first.accounts[0]?.id || "";
      setAccountId(chosen);
      setData(chosen ? await request<Data>(base + `&adAccountId=${encodeURIComponent(chosen)}`) : first);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load Pinterest ads"); }
  }, [connectionId, accountId]);

  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  async function run(action: string, fields: Record<string, unknown>, message: string) {
    if (!connectionId || !accountId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await request<Entity>("/api/ads/pinterest", { action, connectionId, adAccountId: accountId, ...fields });
      setNotice(message);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Pinterest rejected this change"); }
    finally { setBusy(false); }
  }

  const account = data?.accounts.find((a) => a.id === accountId);
  const campaigns = data?.campaigns ?? [];
  const groups = data?.groups ?? [];
  const ads = data?.ads ?? [];
  const selectedCampaign = campaigns.find((c) => c.id === campaignId);
  const selectedGroup = groups.find((g) => g.id === groupId);

  return <div className="space-y-4">
    <section className="overflow-hidden rounded-[24px] bg-[#BD081C] px-5 py-6 text-white sm:px-7">
      <div className="flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white"><PlatformIcon id="pinterest" size={28} color="#BD081C" /></span>
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">Pinterest Ads</p><h2 className="mt-1 text-2xl font-bold">Turn the right Pin into a campaign.</h2><p className="mt-2 max-w-2xl text-sm text-white/85">Build a draft campaign, set its budget in an ad group, then attach a Pin. Review every level before switching on spend.</p></div>
      </div>
    </section>
    <div className={box}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">Client Pinterest account<select className={field} value={connectionId} onChange={(e) => { setConnectionId(e.target.value); setAccountId(""); setData(null); }}><option value="">Choose account</option>{connections.map((c) => <option key={c.id} value={c.id}>{c.clientName || c.name} · {c.name}</option>)}</select></label>
        <label className="grid gap-1.5 text-sm font-semibold">Advertising account<select className={field} value={accountId} onChange={(e) => { setAccountId(e.target.value); setData(null); }}><option value="">Choose ad account</option>{data?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name || a.id} · {a.currency || "currency unknown"}</option>)}</select></label>
      </div>
      {!connections.length && <p className="mt-3 text-sm">Connect Pinterest in <a href="/clients" className="font-semibold underline">Clients</a> to begin.</p>}
      {connections.length > 0 && data?.accounts.length === 0 && <p className="mt-3 text-sm">No Pinterest ad account is shared with this login. Create or request Business Access in Pinterest, then reconnect.</p>}
      <p className="mt-3 text-xs text-[#6B6A66]">Campaign management needs Pinterest&apos;s ads:write permission. Existing connections must reconnect after this upgrade. Pinterest Standard access and a billed ad account are also required for live advertising.</p>
    </div>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">{error} {error.toLowerCase().includes("permission") && <a href="/api/connect/pinterest/start" className="underline">Reconnect Pinterest</a>}</div>}
    {notice && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm font-semibold text-green-800">{notice}</div>}
    {accountId && <>
      <div className="grid gap-3 lg:grid-cols-3">
        <section className={box}>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FFD701] font-bold">1</span>
          <h3 className="mt-3 text-lg font-bold">Campaign</h3>
          <p className="mb-4 text-xs text-[#6B6A66]">Choose the goal and maximum daily spend. Saved as a draft.</p>
          <div className="space-y-3">
            <label className="grid gap-1 text-xs font-semibold">Campaign name<input className={field} value={campaignName} maxLength={100} onChange={(e) => setCampaignName(e.target.value)} placeholder="e.g. January discovery" /></label>
            <label className="grid gap-1 text-xs font-semibold">Goal<select className={field} value={objective} onChange={(e) => setObjective(e.target.value)}><option value="AWARENESS">Awareness</option><option value="CONSIDERATION">Consideration</option><option value="SALES">Sales</option></select></label>
            <label className="grid gap-1 text-xs font-semibold">Daily spend cap ({account?.currency || "account currency"})<input className={field} type="number" min="1" step="0.01" value={dailyBudget} onChange={(e) => setDailyBudget(e.target.value)} placeholder="e.g. 20" /></label>
            <button type="button" disabled={busy || !campaignName.trim() || !(Number(dailyBudget) > 0)} onClick={() => void run("createCampaign", { name: campaignName, objective, dailyBudget: Number(dailyBudget) }, "Campaign draft created. Add an ad group next.")} className="min-h-11 w-full rounded-xl bg-[#0E0E0E] px-4 text-sm font-bold text-white disabled:opacity-40">Create campaign draft</button>
          </div>
        </section>
        <section className={box}>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FFD701] font-bold">2</span>
          <h3 className="mt-3 text-lg font-bold">Ad group</h3>
          <p className="mb-4 text-xs text-[#6B6A66]">Put a budget under a campaign. Review targeting in Pinterest before activation.</p>
          <div className="space-y-3">
            <label className="grid gap-1 text-xs font-semibold">Campaign<select className={field} value={campaignId} onChange={(e) => setCampaignId(e.target.value)}><option value="">Choose campaign</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name || c.id}</option>)}</select></label>
            <label className="grid gap-1 text-xs font-semibold">Ad group name<input className={field} value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="e.g. Lagos design seekers" /></label>
            <label className="grid gap-1 text-xs font-semibold">Daily ad group budget ({account?.currency || "account currency"})<input className={field} type="number" min="1" step="0.01" value={groupBudget} onChange={(e) => setGroupBudget(e.target.value)} /></label>
            <button type="button" disabled={busy || !campaignId || !groupName.trim() || !(Number(groupBudget) > 0)} onClick={() => void run("createGroup", { campaignId, name: groupName, dailyBudget: Number(groupBudget) }, "Ad group draft created. Attach an existing Pin next.")} className="min-h-11 w-full rounded-xl bg-[#0E0E0E] px-4 text-sm font-bold text-white disabled:opacity-40">Create ad group draft</button>
          </div>
        </section>
        <section className={box}>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FFD701] font-bold">3</span>
          <h3 className="mt-3 text-lg font-bold">Promoted Pin</h3>
          <p className="mb-4 text-xs text-[#6B6A66]">Use an existing Pin ID from the connected account. The ad stays in draft.</p>
          <div className="space-y-3">
            <label className="grid gap-1 text-xs font-semibold">Ad group<select className={field} value={groupId} onChange={(e) => setGroupId(e.target.value)}><option value="">Choose ad group</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name || g.id}</option>)}</select></label>
            <label className="grid gap-1 text-xs font-semibold">Ad name<input className={field} value={adName} onChange={(e) => setAdName(e.target.value)} placeholder="e.g. Living room creative A" /></label>
            <label className="grid gap-1 text-xs font-semibold">Pin ID<input className={field} value={pinId} inputMode="numeric" onChange={(e) => setPinId(e.target.value)} placeholder="Numeric Pinterest Pin ID" /></label>
            <label className="grid gap-1 text-xs font-semibold">Destination URL<input className={field} type="url" value={destinationUrl} onChange={(e) => setDestinationUrl(e.target.value)} placeholder="https://..." /></label>
            <button type="button" disabled={busy || !groupId || !adName.trim() || !/^\d+$/.test(pinId)} onClick={() => void run("createAd", { groupId, pinId, name: adName, destinationUrl }, "Promoted Pin draft created. Review the campaign before activating.")} className="min-h-11 w-full rounded-xl bg-[#0E0E0E] px-4 text-sm font-bold text-white disabled:opacity-40">Add promoted Pin draft</button>
          </div>
        </section>
      </div>
      <section className={box}>
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-bold">Campaign desk</h3><p className="text-xs text-[#6B6A66]">Review campaign, ad group and creative before activating spend.</p></div><button type="button" onClick={() => void load()} className="min-h-10 rounded-xl border border-[#DDDAD1] px-3 text-sm font-semibold">Refresh</button></div>
        {data?.hasMore && <p className="mt-3 text-xs text-amber-700">Showing the first 100 items per level. Use Pinterest for older items until pagination is added.</p>}
        {!campaigns.length ? <p className="mt-4 text-sm text-[#6B6A66]">No campaigns found for this account.</p> : <div className="mt-4 space-y-3">{campaigns.map((c) => {
          const childGroups = groups.filter((g) => g.campaign_id === c.id);
          const adCount = ads.filter((a) => childGroups.some((g) => g.id === a.ad_group_id)).length;
          return <article key={c.id} className="rounded-2xl border border-[#E4E1D8] bg-[#FAF9F6] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h4 className="font-bold">{c.name || c.id}</h4><span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold">{c.status || "Unknown"}</span></div><p className="mt-1 text-xs text-[#6B6A66]">{c.objective_type || "Goal unknown"} · {childGroups.length} ad groups · {adCount} ads · cap {money(c.daily_spend_cap, account?.currency)}</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label={`Daily budget for ${c.name || c.id}`} type="number" min="1" step="0.01" value={budgetEdit[c.id] ?? ""} onChange={(e) => setBudgetEdit((v) => ({ ...v, [c.id]: e.target.value }))} placeholder="New daily cap" className="min-h-10 w-32 rounded-xl border border-[#DDDAD1] px-2 text-xs" />
              <button type="button" disabled={busy || !(Number(budgetEdit[c.id]) > 0)} onClick={() => { if (window.confirm(`Change daily cap for ${c.name || c.id} to ${budgetEdit[c.id]} ${account?.currency || ""}?`)) void run("setCampaignBudget", { campaignId: c.id, dailyBudget: Number(budgetEdit[c.id]) }, "Campaign daily cap updated."); }} className="min-h-10 rounded-xl border border-[#DDDAD1] px-3 text-xs font-bold disabled:opacity-40">Save cap</button>
              {c.status !== "ACTIVE" ? <button type="button" disabled={busy || childGroups.length === 0 || adCount === 0 || childGroups.some((g) => g.status !== "ACTIVE") || ads.some((a) => childGroups.some((g) => g.id === a.ad_group_id) && a.status !== "ACTIVE")} onClick={() => { if (window.confirm(`Activate ${c.name || c.id}? This can start paid delivery in Pinterest. Check ad groups, ads, targeting and billing first.`)) void run("setCampaignStatus", { campaignId: c.id, status: "ACTIVE" }, "Campaign activated."); }} className="min-h-10 rounded-xl bg-[#FFD701] px-3 text-xs font-bold disabled:opacity-40">Activate</button> : <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Pause ${c.name || c.id}?`)) void run("setCampaignStatus", { campaignId: c.id, status: "PAUSED" }, "Campaign paused."); }} className="min-h-10 rounded-xl bg-[#0E0E0E] px-3 text-xs font-bold text-white disabled:opacity-40">Pause</button>}
            </div></div>
            {childGroups.length > 0 && <div className="mt-3 border-t border-[#E4E1D8] pt-3 text-xs">{childGroups.map((g) => <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><strong>{g.name || g.id}</strong> · {g.status || "Unknown"} · {ads.filter((a) => a.ad_group_id === g.id).length} Pins</span><button type="button" disabled={busy} onClick={() => { const status = g.status === "ACTIVE" ? "PAUSED" : "ACTIVE"; if (window.confirm(`${status === "ACTIVE" ? "Activate" : "Pause"} ad group ${g.name || g.id}?`)) void run("setEntityStatus", { entityType: "ad_groups", entityId: g.id, status }, `Ad group ${status.toLowerCase()}.`); }} className="rounded-lg border border-[#DDDAD1] bg-white px-3 py-1.5 font-bold disabled:opacity-40">{g.status === "ACTIVE" ? "Pause group" : "Activate group"}</button>{ads.filter((a) => a.ad_group_id === g.id).map((a) => <div key={a.id} className="flex w-full items-center justify-between gap-2 pl-4"><span>↳ {a.name || a.pin_id || a.id} · {a.status || "Unknown"}</span><button type="button" disabled={busy} onClick={() => { const status = a.status === "ACTIVE" ? "PAUSED" : "ACTIVE"; if (window.confirm(`${status === "ACTIVE" ? "Activate" : "Pause"} ad ${a.name || a.id}?`)) void run("setEntityStatus", { entityType: "ads", entityId: a.id, status }, `Ad ${status.toLowerCase()}.`); }} className="rounded-lg border border-[#DDDAD1] bg-white px-3 py-1.5 font-bold disabled:opacity-40">{a.status === "ACTIVE" ? "Pause ad" : "Activate ad"}</button></div>)}</div>)}</div>}
          </article>;
        })}</div>}
        {(selectedCampaign || selectedGroup) && <p className="mt-3 text-xs text-[#6B6A66]">Drafts do not spend. Activate only after the Pin, targeting, billing and budgets are reviewed in Pinterest.</p>}
      </section>
    </>}
  </div>;
}
