"use client";

/**
 * Ads, Rules: limits per ad account. When a live ad set breaks one, a pause is
 * suggested here (and in Alerts and by email). Nothing pauses until a person
 * presses Pause it.
 */

import { useState } from "react";
import { api, useLoad } from "@/components/growth/ui";

type Rule = { id: string; kind: "cost_per_result" | "spend_no_results"; threshold: number; window_days: number; min_spend: number; enabled: boolean };
type Proposal = { id: string; adset_id: string; adset_name: string; reason: string; spend: number; results: number; status: string; note: string; created_at: string; decided_at: string | null };

const KIND: Record<Rule["kind"], string> = {
  cost_per_result: "Cost per result is above",
  spend_no_results: "Spend with no results reaches",
};
const STATUS: Record<string, { label: string; style: string }> = {
  paused: { label: "Paused", style: "bg-[#0E0E0E] text-white" },
  kept: { label: "Kept running", style: "bg-[#F1EFE8] text-[#444]" },
  failed: { label: "Pause failed", style: "bg-[#FDECEA] text-[#B42318]" },
  expired: { label: "Expired", style: "bg-[#F1EFE8] text-[#777]" },
};

export default function AdRules({ account, currency }: { account: string; currency?: string }) {
  const { data, error, reload } = useLoad<{ rules: Rule[]; proposals: Proposal[] }>(account ? `/api/ads/rules?account=${account}` : null);
  const [kind, setKind] = useState<Rule["kind"]>("cost_per_result");
  const [threshold, setThreshold] = useState("");
  const [days, setDays] = useState("3");
  const [minSpend, setMinSpend] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const cur = currency === "NGN" || !currency ? "₦" : `${currency} `;
  const money = (v: number) => `${cur}${Math.round(v).toLocaleString("en-NG")}`;

  async function send(body: Record<string, unknown>, label: string, done?: string) {
    setBusy(label); setMsg(null);
    try { const r = await api<{ status?: string; note?: string }>("/api/ads/rules", body); if (r?.status === "failed") setMsg(`Meta did not accept the pause: ${r.note}`); else if (done) setMsg(done); reload(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(""); }
  }

  if (!account) return <p className="text-sm text-muted">Choose an ad account.</p>;
  if (error) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!data) return <p className="p-6 text-sm text-muted">Loading the rules…</p>;
  const waiting = data.proposals.filter((p) => p.status === "waiting");
  const history = data.proposals.filter((p) => p.status !== "waiting");

  return (
    <div className="space-y-4">
      <section className="panel p-5">
        <h2 className="text-lg font-semibold" style={{ fontFamily: "var(--font-display)" }}>Waiting for your yes</h2>
        <p className="mt-1 text-sm text-muted">Live ad sets that broke one of your rules. The numbers are from the rule&apos;s time window. Nothing is paused until you press Pause it.</p>
        {waiting.length === 0 ? <p className="mt-3 text-sm">Nothing to decide right now.</p> : (
          <div className="mt-3 space-y-2">
            {waiting.map((p) => (
              <div key={p.id} className="rounded-xl border border-[#F3C9A6] bg-[#FFF8F1] p-3">
                <p className="font-semibold">{p.adset_name || p.adset_id}</p>
                <p className="mt-0.5 text-sm text-[#444]">{p.reason}</p>
                <p className="mt-1 text-xs text-muted">Suggested {new Date(p.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}. Check the ad set in Manage first if you are unsure.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" disabled={!!busy} onClick={() => void send({ action: "answer", id: p.id, answer: "pause" }, `pause:${p.id}`, "Paused. You can switch it back on in Manage.")} className="min-h-[44px] rounded-xl bg-[#0E0E0E] px-4 text-sm font-bold text-white disabled:opacity-60">{busy === `pause:${p.id}` ? "Pausing…" : "Pause it"}</button>
                  <button type="button" disabled={!!busy} onClick={() => void send({ action: "answer", id: p.id, answer: "keep" }, `keep:${p.id}`, "Kept running. This rule will not suggest it again for 3 days.")} className="min-h-[44px] rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-60">Keep it running</button>
                </div>
              </div>
            ))}
          </div>
        )}
        {msg && <p className="mt-3 rounded-xl bg-[#FFFBE0] p-3 text-sm">{msg}</p>}
      </section>

      <section className="panel p-5">
        <h2 className="text-lg font-semibold" style={{ fontFamily: "var(--font-display)" }}>Rules for this ad account</h2>
        <p className="mt-1 text-sm text-muted">Checked every hour against live ad sets. A result is a purchase, lead or new message conversation.</p>
        <div className="mt-3 space-y-2">
          {data.rules.length === 0 && <p className="text-sm">No rules yet. A good first rule: pause suggestions when an ad set spends twice your target cost per result with no results.</p>}
          {data.rules.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-sm">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${r.enabled ? "bg-[#E7F5EA] text-[#1F7A3A]" : "bg-[#F1EFE8] text-[#777]"}`}>{r.enabled ? "On" : "Off"}</span>
              <span className="grow">{KIND[r.kind]} <b>{money(r.threshold)}</b> {r.window_days === 1 ? "today" : `over ${r.window_days} days`}{r.min_spend ? `, once it has spent ${money(r.min_spend)}` : ""}</span>
              <button type="button" disabled={!!busy} onClick={() => void send({ action: "toggle", id: r.id }, `t:${r.id}`)} className="text-[13px] font-semibold underline">{r.enabled ? "Switch off" : "Switch on"}</button>
              {removing === r.id ? (
                <span className="flex items-center gap-2"><span className="text-[13px]">Remove this rule and its history?</span><button type="button" onClick={() => { setRemoving(null); void send({ action: "remove", id: r.id }, `r:${r.id}`); }} className="text-[13px] font-bold text-red-700 underline">Remove</button><button type="button" onClick={() => setRemoving(null)} className="text-[13px] underline">Cancel</button></span>
              ) : (
                <button type="button" onClick={() => setRemoving(r.id)} className="text-[13px] font-semibold text-red-700 underline">Remove</button>
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-3 rounded-xl bg-[#F7F6F1] p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-[13px] font-semibold">Suggest a pause when
            <select value={kind} onChange={(e) => setKind(e.target.value as Rule["kind"])} className="mt-1 h-11 w-full rounded-xl border border-border bg-white px-2 text-sm font-normal">
              <option value="cost_per_result">Cost per result is above</option>
              <option value="spend_no_results">Spend with no results reaches</option>
            </select>
          </label>
          <label className="text-[13px] font-semibold">Limit ({cur.trim()})
            <input inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="e.g. 5000" className="mt-1 h-11 w-full rounded-xl border border-border bg-white px-3 text-sm font-normal" />
          </label>
          <label className="text-[13px] font-semibold">Look back
            <select value={days} onChange={(e) => setDays(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-border bg-white px-2 text-sm font-normal">
              <option value="1">Today</option><option value="3">3 days</option><option value="7">7 days</option><option value="14">14 days</option>
            </select>
          </label>
          <label className="text-[13px] font-semibold">Only after it has spent (optional)
            <input inputMode="decimal" value={minSpend} onChange={(e) => setMinSpend(e.target.value)} placeholder="e.g. 10000" className="mt-1 h-11 w-full rounded-xl border border-border bg-white px-3 text-sm font-normal" />
          </label>
          <div className="sm:col-span-2 lg:col-span-4">
            <button type="button" disabled={!!busy} onClick={() => void send({ action: "add", account, kind, threshold: Number(threshold.replace(/[^0-9.]/g, "")), windowDays: Number(days), minSpend: Number(minSpend.replace(/[^0-9.]/g, "")) || 0 }, "add", "Rule added. It is checked every hour.")} className="min-h-[44px] rounded-xl bg-[#FFD701] px-4 text-sm font-bold disabled:opacity-60">{busy === "add" ? "Adding…" : "Add rule"}</button>
          </div>
        </div>
      </section>

      {history.length > 0 && (
        <section className="panel p-5">
          <h2 className="text-base font-semibold">Last 14 days</h2>
          <div className="mt-2 divide-y divide-border text-sm">
            {history.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[p.status]?.style ?? ""}`}>{STATUS[p.status]?.label ?? p.status}</span>
                <span className="grow">{p.adset_name || p.adset_id}</span>
                <span className="text-xs text-muted">{p.decided_at ? new Date(p.decided_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}</span>
                {p.note && <span className="w-full text-xs text-red-700">{p.note}</span>}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
