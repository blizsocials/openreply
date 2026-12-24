"use client";

import Link from "next/link";

/** Monthly results per client. Organic and paid are shown side by side and never added together. */

import { useEffect, useState } from "react";
import { api, Box, Ghost, Msg, Stat, useLoad, Yellow } from "@/components/growth/ui";

type Report = {
  username: string; month: string; text: string; paidNote: string | null;
  organic: { followersStart: number | null; followersEnd: number | null; followersNet: number | null; views: number | null; automatedDms: number; uniqueLinkClicks: number; newContacts: number; mercyReplies: number; mercyHandoffs: number; note: string[] };
  paid: null | { adAccount: string; currency: string; spend: number; reach: number; impressions: number; linkClicks: number; leads: number; messages: number };
};
type Approval = { month: string; summary: string; approved_by: string; approved_at: string };
type Data = { month: string; monthEnded: boolean; approval: Approval | null; reportEmails: string; accounts: { id: string; username: string; adAccountId: string | null }[]; adAccounts: { id: string; name: string; currency: string }[]; report: Report | null };

const n = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString("en-NG"));
const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };

export default function MonthlyReportsPage() {
  const [acct, setAcct] = useState("");
  const [month, setMonth] = useState(lastMonth());
  const { data, error, reload } = useLoad<Data>(`/api/reports/monthly?month=${month}${acct ? `&accountId=${acct}` : ""}`);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (data && !acct && data.accounts[0]) Promise.resolve().then(() => setAcct(data.accounts[0].id));
  }, [data, acct]);

  if (error) return <Msg error={error} />;
  if (!data) return <Msg text="Building the report…" />;
  const a = data.accounts.find((x) => x.id === acct);
  const r = data.report;
  const cur = r?.paid?.currency === "NGN" ? "₦" : r?.paid?.currency ? `${r.paid.currency} ` : "";

  return (
    <div className="space-y-4">
      <Link href="/reports" className="inline-block text-sm font-semibold text-muted hover:text-black">← Back to client reports</Link>
      <Box className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Client<br />
          <select className="mt-1 rounded-xl border border-border px-3 py-2" value={acct} onChange={(e) => setAcct(e.target.value)}>
            {data.accounts.map((x) => <option key={x.id} value={x.id}>@{x.username}</option>)}
          </select>
        </label>
        <label className="text-sm">Month<br />
          <input type="month" className="mt-1 rounded-xl border border-border px-3 py-2" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        {a && (
          <label className="text-sm">This client&apos;s ad account<br />
            <select className="mt-1 rounded-xl border border-border px-3 py-2" value={a.adAccountId ?? ""} onChange={async (e) => { await api("/api/reports/monthly", { accountId: a.id, adAccountId: e.target.value || null }); reload(); }}>
              <option value="">None (no paid section)</option>
              {data.adAccounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        )}
        <label className="text-sm">Friday 12 noon reports go to<br />
          <input key={data.reportEmails} defaultValue={data.reportEmails} placeholder="faith@..., lovettdike@gmail.com" className="mt-1 w-72 rounded-xl border border-border px-3 py-2" onBlur={async (e) => { if (e.target.value !== data.reportEmails) { await api("/api/reports/monthly", { reportEmails: e.target.value }); reload(); } }} />
        </label>
        {r && <Ghost onClick={() => { navigator.clipboard.writeText(r.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy report text"}</Ghost>}
      </Box>

      {r && a && <ApproveBox key={`${a.id}:${month}`} accountId={a.id} month={month} ended={data.monthEnded} approval={data.approval} numbers={{ organic: r.organic, paid: r.paid }} onDone={reload} />}

      {!r ? <Msg text="Choose a client." /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Box className="space-y-3">
            <h2 className="font-semibold">Organic (ads excluded)</h2>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Followers gained" value={r.organic.followersNet == null ? "—" : `${r.organic.followersNet >= 0 ? "+" : ""}${n(r.organic.followersNet)}`} />
              <Stat label="Content views" value={n(r.organic.views)} />
              <Stat label="Automated DMs sent" value={n(r.organic.automatedDms)} />
              <Stat label="People who clicked a link" value={n(r.organic.uniqueLinkClicks)} />
              <Stat label="New contacts" value={n(r.organic.newContacts)} />
              <Stat label="Mercy replies / leads handed over" value={`${n(r.organic.mercyReplies)} / ${n(r.organic.mercyHandoffs)}`} />
            </div>
            {r.organic.note.map((x) => <p key={x} className="text-xs text-muted">{x}</p>)}
          </Box>
          <Box className="space-y-3">
            <h2 className="font-semibold">Paid (Meta Ads, never added to organic)</h2>
            {r.paid ? (
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Spend" value={`${cur}${n(r.paid.spend)}`} />
                <Stat label="Paid reach" value={n(r.paid.reach)} />
                <Stat label="Impressions" value={n(r.paid.impressions)} />
                <Stat label="Link clicks" value={n(r.paid.linkClicks)} />
                <Stat label="Leads" value={n(r.paid.leads)} />
                <Stat label="Messages started" value={n(r.paid.messages)} />
              </div>
            ) : <p className="text-sm text-muted">{r.paidNote}</p>}
          </Box>
        </div>
      )}
    </div>
  );
}

/** Approve-before-send: the client sees this month in their portal only after this is approved. */
function ApproveBox({ accountId, month, ended, approval, numbers, onDone }: { accountId: string; month: string; ended: boolean; approval: Approval | null; numbers: Record<string, unknown>; onDone: () => void }) {
  const [summary, setSummary] = useState(approval?.summary ?? "");
  const [by, setBy] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function write() {
    setBusy("write"); setErr(null);
    try {
      const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: "summary", instagramAccountId: accountId, numbers: { period: month, ...numbers } }) });
      const p = await res.json();
      if (!p.success) throw new Error(p.error ?? "The AI could not write it right now.");
      setSummary(String(p.data.text ?? ""));
    } catch (e) { setErr(e instanceof Error ? e.message : "The AI could not write it right now."); }
    finally { setBusy(""); }
  }
  async function act(action: "approve" | "unapprove") {
    setBusy(action); setErr(null);
    try { await api("/api/reports/monthly", { action, accountId, month, summary, by }); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(""); }
  }
  if (approval) {
    return (
      <Box className="space-y-2 border-[#BFE3C8] bg-[#F3FBF5]">
        <p className="text-sm font-bold text-[#1F7A3A]">Approved and showing in the client&apos;s portal</p>
        <p className="text-xs text-muted">Approved by {approval.approved_by} on {new Date(approval.approved_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}.</p>
        <p className="whitespace-pre-line rounded-xl bg-white p-3 text-sm">{approval.summary}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Ghost disabled={!!busy} onClick={() => void act("unapprove")}>{busy === "unapprove" ? "Taking it back…" : "Take it back from the portal"}</Ghost>
          {err && <span className="text-sm text-red-700">{err}</span>}
        </div>
      </Box>
    );
  }
  return (
    <Box className="space-y-3">
      <div>
        <p className="text-sm font-bold">Approve for the client</p>
        <p className="text-xs text-muted">{ended ? "The client cannot see this month in their portal until it is approved. Check the numbers below, write their summary, then approve." : "This month has not ended yet. You can draft the summary now and approve it once the month is over."}</p>
      </div>
      <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={6} maxLength={4000} placeholder="The summary the client reads at the top of their report, in first person, straight to the numbers." className="w-full rounded-xl border border-border p-3 text-sm leading-relaxed" />
      <div className="flex flex-wrap items-center gap-2">
        <Ghost disabled={!!busy} onClick={() => void write()}>{busy === "write" ? "Writing…" : summary ? "Write it again with AI" : "✦ Write it with AI"}</Ghost>
        <input value={by} onChange={(e) => setBy(e.target.value)} maxLength={80} placeholder="Your name" aria-label="Your name" className="h-10 w-40 rounded-xl border border-border px-3 text-sm" />
        <Yellow disabled={!!busy || !ended} onClick={() => void act("approve")}>{busy === "approve" ? "Approving…" : "Approve and show in their portal"}</Yellow>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </Box>
  );
}
