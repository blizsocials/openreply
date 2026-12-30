"use client";

import { useCallback, useEffect, useState } from "react";
import { matchKeywords } from "@/lib/utils/keyword-matcher";

type Page = { accountId: string; pageId: string; name: string };
type Rule = { id: string; accountId: string; pageId: string; postId: string | null; name: string; kind: "comment" | "message"; keyword: string; replyText: string; active: boolean; sent: number; failed: number; processing: number };
type PagePost = { id: string; label: string; createdAt: string | null; permalink: string | null };
type Delivery = { status: string; error: string; createdAt: string; completedAt: string | null };
type WebhookStatus = { ready: boolean; callbackMatches: boolean; feed: boolean; messages: boolean; leadgen: boolean; active: boolean; sendingEnabled: boolean };

export default function FacebookAutomationStudio({ selectedClient, onPagesLoaded }: { selectedClient: string; onPagesLoaded: (ids: string[]) => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [accountId, setAccountId] = useState("");
  const [kind, setKind] = useState<"comment" | "message">("comment");
  const [name, setName] = useState("");
  const [keyword, setKeyword] = useState("");
  const [replyText, setReplyText] = useState("");
  const [postScope, setPostScope] = useState("");
  const [posts, setPosts] = useState<PagePost[]>([]);
  const [postError, setPostError] = useState("");
  const [sample, setSample] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<Rule | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [history, setHistory] = useState<Delivery[] | null>(null);
  const [webhookStatus, setWebhookStatus] = useState<WebhookStatus | null>(null);
  const [webhookError, setWebhookError] = useState("");
  const [checkingWebhook, setCheckingWebhook] = useState(false);

  async function checkWebhook() {
    setCheckingWebhook(true); setWebhookError("");
    try {
      const response = await fetch("/api/facebook-automations?readiness=1", { cache: "no-store" });
      const body = await response.json();
      if (!body.success) throw new Error(body.error || "Could not check the Meta webhook");
      setWebhookStatus(body.data);
    } catch (cause) { setWebhookError(cause instanceof Error ? cause.message : "Could not check the Meta webhook"); }
    finally { setCheckingWebhook(false); }
  }

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/facebook-automations", { cache: "no-store" });
      const body = await response.json();
      if (!body.success) throw new Error(body.error || "Could not load Facebook workflows");
      setPages(body.data.pages); setRules(body.data.rules); onPagesLoaded(body.data.pages.map((page: Page) => page.accountId)); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load Facebook workflows"); }
    finally { setLoaded(true); }
  }, [onPagesLoaded]);
  useEffect(() => { queueMicrotask(() => { void refresh(); }); }, [refresh]);

  useEffect(() => {
    if (!accountId || kind !== "comment") return;
    let live = true;
    fetch(`/api/facebook-automations?accountId=${encodeURIComponent(accountId)}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((body) => {
        if (!live) return;
        if (!body.success) throw new Error(body.error || "Could not load Page posts");
        setPosts(body.data.posts); setPostError("");
      })
      .catch((cause) => { if (live) setPostError(cause instanceof Error ? cause.message : "Could not load Page posts"); });
    return () => { live = false; };
  }, [accountId, kind]);

  async function save() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/facebook-automations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId, kind, postScope, name, keyword, replyText }) });
      const body = await response.json();
      if (!body.success) throw new Error(body.error || "Could not save workflow");
      setName(""); setKeyword(""); setReplyText(""); setSample(""); setPostScope("");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save workflow"); }
    finally { setBusy(false); }
  }
  async function toggle(rule: Rule) {
    if (!rule.active && confirm?.id !== rule.id) { setConfirm(rule); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/facebook-automations", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: rule.id, active: !rule.active }) });
      const body = await response.json();
      if (!body.success) throw new Error(body.error || "Could not update workflow");
      setConfirm(null); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update workflow"); }
    finally { setBusy(false); }
  }
  async function inspect(rule: Rule) {
    if (historyId === rule.id) { setHistoryId(null); return; }
    setHistoryId(rule.id); setHistory(null);
    try {
      const response = await fetch(`/api/facebook-automations?ruleId=${encodeURIComponent(rule.id)}`, { cache: "no-store" });
      const body = await response.json();
      if (!body.success) throw new Error(body.error || "Could not load delivery history");
      setHistory(body.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load delivery history"); }
  }

  const matched = sample.trim() && keyword.trim() ? matchKeywords(sample, [keyword]).matched : null;
  const visiblePages = selectedClient === "all" ? pages : pages.filter((page) => page.accountId === selectedClient);
  const visibleRules = selectedClient === "all" ? rules : rules.filter((rule) => rule.accountId === selectedClient);
  return <section aria-label="Facebook Page keyword automation" className="space-y-5 rounded-[24px] border border-[#E8E5DE] bg-white p-6 sm:p-8">
    <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#8B7A00]">Facebook / Page</p><h3 className="mt-1 text-xl font-bold">Keyword reply studio</h3><p className="mt-2 max-w-3xl text-sm leading-6 text-[#666]">A matching Page comment gets one private Messenger reply. A matching incoming Messenger message gets one chat reply. Each rule belongs to one Page, saves inactive, and starts only after Page webhook access is confirmed.</p></div>
    <div className="rounded-2xl border border-[#E5E1D6] bg-[#FAF9F5] p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#807000]">Before activation</p><h4 className="mt-1 font-bold">Check the Meta app Page webhook</h4><p className="mt-1 max-w-2xl text-sm leading-6 text-[#666]">Prepare and preview rules here. Automatic replies stay held until the Page webhook (including Academy leads), app publication, required permissions and a Blizsocials delivery test pass.</p></div><button type="button" disabled={checkingWebhook} onClick={() => void checkWebhook()} className="min-h-10 rounded-xl border border-[#D8D5CC] bg-white px-4 text-sm font-semibold disabled:opacity-50">{checkingWebhook ? "Checking…" : "Check webhook"}</button></div>{webhookError && <p role="alert" className="mt-3 text-sm text-red-700">{webhookError}</p>}{webhookStatus && <div role="status" className="mt-4 grid gap-2 text-xs sm:grid-cols-3 xl:grid-cols-6">{[["Callback URL", webhookStatus.callbackMatches], ["Page feed", webhookStatus.feed], ["Messenger messages", webhookStatus.messages], ["Academy lead forms", webhookStatus.leadgen], ["Subscription active", webhookStatus.active], ["Sending enabled", webhookStatus.sendingEnabled]].map(([label, ok]) => <span key={String(label)} className={`rounded-lg px-3 py-2 font-semibold ${ok ? "bg-[#E7F5EA] text-[#195C2E]" : "bg-[#FFF0E8] text-[#913F24]"}`}>{ok ? "✓" : "Held"} · {label}</span>)}</div>}</div>
    {!loaded ? <p className="text-sm text-[#666]">Loading connected Pages…</p> : visiblePages.length === 0 ? <p className="rounded-xl bg-[#FFF4D8] p-4 text-sm">No Page linked through Meta is available for this client. Use Add or refresh clients, then return here.</p> : <div className="grid gap-4 rounded-2xl bg-[#F7F6F2] p-5 md:grid-cols-2">
      <label className="space-y-2 text-sm font-semibold">Facebook Page<select value={visiblePages.some((page) => page.accountId === accountId) ? accountId : ""} onChange={(e) => { setAccountId(e.target.value); setPostScope(""); setPosts([]); setPostError(""); }} className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3"><option value="">Choose a Page</option>{visiblePages.map((page) => <option key={page.accountId} value={page.accountId}>{page.name} · Page {page.pageId}</option>)}</select></label>
      <label className="space-y-2 text-sm font-semibold">Trigger<select value={kind} onChange={(e) => setKind(e.target.value as "comment" | "message")} className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3"><option value="comment">Page comment → private reply</option><option value="message">Messenger message → chat reply</option></select></label>
      {kind === "comment" && <label className="space-y-2 text-sm font-semibold md:col-span-2">Which Page post?<select value={postScope} onChange={(e) => setPostScope(e.target.value)} className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3"><option value="">Choose the post scope</option><option value="all">All posts on this Page</option>{posts.map((post) => <option key={post.id} value={post.id}>{post.label}{post.createdAt ? ` · ${new Date(post.createdAt).toLocaleDateString("en-GB")}` : ""}</option>)}</select><span className="block text-xs font-normal text-[#666]">All posts means a matching comment on any Page post can receive a private reply. Choose one post for a campaign test.</span>{postError && <span className="block text-xs font-normal text-red-700">{postError}</span>}</label>}
      <label className="space-y-2 text-sm font-semibold">Workflow name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Example: Price enquiries" className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3" /></label>
      <label className="space-y-2 text-sm font-semibold">Keyword or phrase<input value={keyword} onChange={(e) => setKeyword(e.target.value)} maxLength={80} placeholder="Example: price" className="block min-h-11 w-full rounded-xl border border-[#D8D5CC] bg-white px-3" /></label>
      <label className="space-y-2 text-sm font-semibold md:col-span-2">Private reply text<textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} maxLength={2000} rows={3} placeholder="Write exactly what the person will receive" className="block w-full rounded-xl border border-[#D8D5CC] bg-white p-3" /></label>
      <div className="space-y-3 rounded-xl border border-[#D8D5CC] bg-white p-4 md:col-span-2"><p className="text-sm font-bold">Test the keyword without sending</p><label className="block text-xs font-semibold">Sample incoming {kind === "comment" ? "comment" : "message"}<input value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Type a sample from a visitor" className="mt-2 block min-h-11 w-full rounded-xl border border-[#D8D5CC] px-3 text-sm" /></label>{matched !== null && <div role="status" className={`rounded-xl p-3 text-sm ${matched ? "bg-[#E7F5EA] text-[#195C2E]" : "bg-[#FFF3E2] text-[#815000]"}`}><strong>{matched ? "Matches — this reply would be sent" : "No match — no reply would be sent"}</strong>{matched && replyText.trim() && <p className="mt-2 whitespace-pre-wrap border-t border-current/20 pt-2">{replyText}</p>}</div>}<p className="text-xs text-[#666]">This text test does not verify Meta permissions or delivery. Use a separate test account after activation.</p></div>
      <button type="button" disabled={busy || !visiblePages.some((page) => page.accountId === accountId) || (kind === "comment" && !postScope) || !name.trim() || keyword.trim().length < 2 || !replyText.trim()} onClick={() => void save()} className="min-h-11 rounded-xl bg-[#10130F] px-5 text-sm font-bold text-white disabled:opacity-45">Save inactive draft</button>
    </div>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {confirm && <div role="alertdialog" aria-label="Activate Facebook workflow" className="rounded-2xl border border-[#D9C540] bg-[#FFF9D8] p-5"><p className="font-bold">Activate “{confirm.name}”?</p><p className="mt-2 text-sm">New matching {confirm.kind === "comment" ? confirm.postId ? "comments on the chosen Page post" : "comments on any post on this Page" : "Messenger messages"} will receive the saved reply automatically. Use the Blizsocials Page for the first controlled test.</p><div className="mt-4 flex gap-2"><button type="button" disabled={busy} onClick={() => void toggle(confirm)} className="min-h-10 rounded-xl bg-[#10130F] px-4 text-sm font-bold text-white">Activate rule</button><button type="button" onClick={() => setConfirm(null)} className="min-h-10 rounded-xl border border-[#C9C2A0] px-4 text-sm font-semibold">Keep inactive</button></div></div>}
    <div><h4 className="font-bold">Saved Page workflows</h4>{!loaded ? <p className="mt-2 text-sm text-[#666]">Loading…</p> : visibleRules.length === 0 ? <p className="mt-2 text-sm text-[#666]">No Facebook workflow saved for this client yet.</p> : <div className="mt-3 grid gap-3">{visibleRules.map((rule) => <div key={rule.id} className="rounded-2xl border border-[#E8E5DE] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold">{rule.name} <span className="ml-2 text-xs text-[#666]">{rule.active ? "Active" : "Inactive"}</span></p><p className="mt-1 text-xs text-[#666]">{pages.find((p) => p.accountId === rule.accountId)?.name || "Facebook Page"} · {rule.kind === "comment" ? "Comment to private reply" : "Messenger reply"} · {rule.kind === "comment" ? rule.postId ? "One selected post" : "All Page posts" : "Incoming chats"} · “{rule.keyword}”</p><p className="mt-2 whitespace-pre-wrap text-sm">{rule.replyText}</p><p className="mt-2 text-xs text-[#666]">{rule.sent} sent · {rule.failed} failed · {rule.processing} unconfirmed</p></div><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void toggle(rule)} className="min-h-10 rounded-xl bg-[#FFD701] px-4 text-sm font-bold disabled:opacity-45">{rule.active ? "Pause" : "Activate"}</button><button type="button" onClick={() => void inspect(rule)} className="min-h-10 rounded-xl border border-[#D8D5CC] px-4 text-sm font-semibold">{historyId === rule.id ? "Hide history" : "Delivery history"}</button></div></div>{historyId === rule.id && <div className="mt-4 border-t border-[#E8E5DE] pt-3 text-sm">{history === null ? "Loading delivery history…" : history.length === 0 ? "No delivery attempts yet." : history.map((d, i) => <p key={`${d.createdAt}-${i}`} className="py-1">{d.status} · {new Date(d.completedAt || d.createdAt).toLocaleString("en-GB")}{d.error ? ` · ${d.error}` : ""}</p>)}</div>}</div>)}</div>}</div>
  </section>;
}
