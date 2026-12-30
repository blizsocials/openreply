"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { telegramKeywordMatches } from "@/lib/automation/telegram-keywords";

type Connection = { id: string; clientName: string; name: string | null; handle: string | null };
type Rule = { id: string; connectionId: string; name: string; keyword: string; replyText: string; active: boolean; sent: number; failed: number };
type Delivery = { status: string; error: string; createdAt: string; completedAt: string | null };

export default function TelegramAutomationStudio({ connections }: { connections: Connection[] }) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [bot, setBot] = useState("");
  const [name, setName] = useState("");
  const [keyword, setKeyword] = useState("");
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [pendingActivation, setPendingActivation] = useState<Rule | null>(null);
  const [sample, setSample] = useState("");
  const [inspectedRule, setInspectedRule] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null);
  const [auditError, setAuditError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/telegram-automations", { cache: "no-store" });
      const payload = await response.json();
      if (!payload.success) throw new Error(payload.error || "Could not load Telegram workflows");
      setRules(payload.data);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load workflows"); }
    finally { setLoaded(true); }
  }, []);
  useEffect(() => { queueMicrotask(() => { void refresh(); }); }, [refresh]);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/telegram-automations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ connectionId: bot, name, keyword, replyText }) });
      const payload = await response.json();
      if (!payload.success) throw new Error(payload.error || "Could not save workflow");
      setName(""); setKeyword(""); setReplyText("");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save workflow"); }
    finally { setBusy(false); }
  }
  async function toggle(rule: Rule) {
    if (!rule.active && pendingActivation?.id !== rule.id) { setPendingActivation(rule); return; }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/telegram-automations", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: rule.id, active: !rule.active }) });
      const payload = await response.json();
      if (!payload.success) throw new Error(payload.error || "Could not update workflow");
      setPendingActivation(null);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update workflow"); }
    finally { setBusy(false); }
  }
  async function inspect(rule: Rule) {
    if (inspectedRule === rule.id) { setInspectedRule(null); return; }
    setInspectedRule(rule.id); setDeliveries(null); setAuditError("");
    try {
      const response = await fetch(`/api/telegram-automations?ruleId=${encodeURIComponent(rule.id)}`, { cache: "no-store" });
      const payload = await response.json();
      if (!payload.success) throw new Error(payload.error || "Could not load delivery history");
      setDeliveries(payload.data);
    } catch (e) { setAuditError(e instanceof Error ? e.message : "Could not load delivery history"); }
  }

  return <section className="space-y-5 rounded-[24px] border border-[#E8E5DE] bg-white p-6 sm:p-8" aria-label="Telegram keyword automation">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#8B7A00]">Telegram / Private chat</p><h3 className="mt-1 text-xl font-bold">Keyword reply studio</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-[#666]">Create a reply, check its wording, then activate it. It only answers new private messages that contain the keyword. Group and channel messages are never auto-replied to.</p></div><Link href="/inbox" className="text-sm font-semibold underline underline-offset-4">Review inbox ↗</Link></div>
    {connections.length === 0 ? <div className="rounded-xl bg-[#F7F6F2] p-5 text-sm">Connect a Telegram bot to create a workflow. <Link href="/clients" className="font-bold underline">Manage connections</Link></div> : <div className="grid gap-4 rounded-2xl bg-[#F7F6F2] p-5 md:grid-cols-2">
      <label className="space-y-2 text-sm font-semibold">Client bot<select value={bot} onChange={(e) => setBot(e.target.value)} className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3 text-sm"><option value="">Choose a bot</option>{connections.map((c) => <option key={c.id} value={c.id}>{c.clientName || c.name || c.handle || c.id}</option>)}</select></label>
      <label className="space-y-2 text-sm font-semibold">Workflow name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Example: Pricing enquiry" className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3 text-sm" /></label>
      <label className="space-y-2 text-sm font-semibold">When the message contains<input value={keyword} onChange={(e) => setKeyword(e.target.value)} maxLength={80} placeholder="Example: price" className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3 text-sm" /></label>
      <label className="space-y-2 text-sm font-semibold md:col-span-2">Reply to send<textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} maxLength={4096} rows={4} placeholder="Write the exact message the client will receive" className="block w-full rounded-xl border border-[#D8D5CC] bg-white p-3 text-sm" /></label>
      <div className="space-y-3 rounded-2xl border border-[#D8D5CC] bg-white p-4 md:col-span-2" aria-label="Test keyword before saving">
        <div><p className="text-sm font-bold">Test the trigger before saving</p><p className="mt-1 text-xs leading-5 text-[#666]">Type a sample private message. This checks the same whole-word matching rule used by the Telegram worker. It does not send a message.</p></div>
        <label className="block text-xs font-semibold">Sample incoming message<input value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Example: What is the price?" className="mt-2 block min-h-11 w-full rounded-xl border border-[#D8D5CC] px-3 text-sm" /></label>
        {sample.trim() && keyword.trim() && <div role="status" className={`rounded-xl p-3 text-sm ${telegramKeywordMatches(sample, keyword) ? "bg-[#E7F5EA] text-[#195C2E]" : "bg-[#FFF3E2] text-[#815000]"}`}><strong>{telegramKeywordMatches(sample, keyword) ? "Matches — the reply would be sent" : "No match — the rule would stay silent"}</strong>{telegramKeywordMatches(sample, keyword) && replyText.trim() && <p className="mt-2 whitespace-pre-wrap border-t border-current/20 pt-2">{replyText}</p>}</div>}
      </div>
      <div className="md:col-span-2"><button type="button" disabled={busy || !bot || !name.trim() || keyword.trim().length < 2 || !replyText.trim()} onClick={() => void save()} className="min-h-11 rounded-xl bg-[#10130F] px-5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-45">Save as inactive draft</button></div>
    </div>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {pendingActivation && <div role="alertdialog" aria-label="Activate Telegram workflow" className="rounded-2xl border border-[#D9C540] bg-[#FFF9D8] p-5"><p className="font-bold">Activate “{pendingActivation.name}”?</p><p className="mt-2 text-sm leading-6">New private messages containing “{pendingActivation.keyword}” will receive this reply automatically. Check the wording above before you continue.</p><div className="mt-4 flex gap-2"><button type="button" disabled={busy} onClick={() => void toggle(pendingActivation)} className="min-h-10 rounded-xl bg-[#10130F] px-4 text-sm font-bold text-white">Activate workflow</button><button type="button" onClick={() => setPendingActivation(null)} className="min-h-10 rounded-xl border border-[#C9C2A0] px-4 text-sm font-semibold">Keep inactive</button></div></div>}
    <div><h4 className="text-sm font-bold">Saved workflows</h4>{!loaded ? <p className="mt-3 text-sm text-[#777]">Loading workflows…</p> : rules.length === 0 ? <p className="mt-3 text-sm text-[#777]">No Telegram workflow has been saved yet.</p> : <div className="mt-3 grid gap-3">{rules.map((rule) => <div key={rule.id} className="flex flex-col gap-4 rounded-2xl border border-[#E8E5DE] p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex items-center gap-2"><p className="font-semibold">{rule.name}</p><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${rule.active ? "bg-green-100 text-green-800" : "bg-[#F1EFE7] text-[#665]"}`}>{rule.active ? "Active" : "Inactive"}</span></div><p className="mt-1 text-xs text-[#666]">{connections.find((c) => c.id === rule.connectionId)?.clientName || "Telegram bot"} · Contains “{rule.keyword}”</p><p className="mt-2 max-w-xl whitespace-pre-wrap text-sm text-[#444]">{rule.replyText}</p><p className="mt-2 text-xs text-[#666]">{rule.sent} sent · {rule.failed} failed</p></div><button type="button" disabled={busy} onClick={() => void toggle(rule)} className={`min-h-10 shrink-0 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${rule.active ? "border border-[#D8D5CC] bg-white" : "bg-[#FFD701]"}`}>{rule.active ? "Pause" : "Activate"}</button><button type="button" onClick={() => void inspect(rule)} className="min-h-10 shrink-0 rounded-xl border border-[#D8D5CC] bg-white px-4 text-sm font-semibold">{inspectedRule === rule.id ? "Hide delivery history" : "Delivery history"}</button></div>)}</div>}</div>
    {inspectedRule && <section aria-label="Telegram delivery history" className="rounded-2xl border border-[#E8E5DE] p-5">
      <h4 className="font-bold">Recent delivery history</h4>
      <p className="mt-1 text-xs text-[#666]">Latest 20 attempts for this rule. Contact identifiers are hidden here; open the inbox to review the conversation.</p>
      {auditError ? <p role="alert" className="mt-3 text-sm text-red-700">{auditError}</p> : deliveries === null ? <p className="mt-3 text-sm text-[#666]">Loading attempts…</p> : deliveries.length === 0 ? <p className="mt-3 text-sm text-[#666]">No delivery attempts recorded yet. A saved draft does not send replies.</p> : <div className="mt-3 space-y-2">{deliveries.map((delivery, i) => <div key={`${delivery.createdAt}-${i}`} className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-[#F7F6F2] p-3 text-sm"><div><strong className={delivery.status === "failed" ? "text-red-700" : "text-[#195C2E]"}>{delivery.status === "sent" ? "Sent" : delivery.status === "failed" ? "Failed" : "Processing"}</strong>{delivery.error && <p className="mt-1 text-xs text-red-700">{delivery.error}</p>}</div><time className="text-xs text-[#666]">{new Date(delivery.completedAt || delivery.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time></div>)}</div>}
    </section>}
  </section>;
}

