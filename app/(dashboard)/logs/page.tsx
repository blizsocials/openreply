"use client";

/** Every message an automation sent by itself, or tried to. */

import { useEffect, useState } from "react";
import { Pick } from "@/components/people/shared";
import { ago, Btn, Say } from "@/components/studio/kit";
import { useLoad } from "@/components/growth/ui";
import { plainError } from "@/lib/ops/plain-health";

type Log = { id: string; commenterId: string; commenterName: string | null; commentText: string; status: string; errorMessage: string | null; createdAt: string; automation: { name: string }; instagramAccount: { username: string } };
type Page = { logs: Log[]; pagination: { page: number; total: number; totalPages: number } };
type Account = { id: string; username: string; label?: string };
const SAID: Record<string, [string, string]> = { SENT: ["Sent", "bg-[#E7F5EA] text-[#1F5A2E]"], FAILED: ["Not sent", "bg-[#FDECEA] text-[#8A1C1C]"], PENDING: ["Waiting", "bg-[#FFF3B8] text-[#4A3F00]"], PROCESSING: ["Sending", "bg-[#FFF3B8] text-[#4A3F00]"], SKIPPED_RATE_LIMIT: ["Held back", "bg-[#F1F1F1] text-[#444]"], SKIPPED_PLAN_LIMIT: ["Held back", "bg-[#F1F1F1] text-[#444]"], SKIPPED_DEDUP: ["Already had it", "bg-[#F1F1F1] text-[#444]"], SKIPPED_NO_MATCH: ["No match", "bg-[#F1F1F1] text-[#444]"] };
const WHY: Record<string, string> = { PENDING: "Waiting for them to follow or tap, or for its turn.", SKIPPED_RATE_LIMIT: "Instagram's hourly limit was reached.", SKIPPED_DEDUP: "They got this one before, so it was not sent twice." };

export default function LogsPage() {
  const [status, setStatus] = useState(""), [client, setClient] = useState(""), [page, setPage] = useState(1), [accounts, setAccounts] = useState<Account[]>([]), [now] = useState(() => Date.now());
  const { data, error } = useLoad<Page>(`/api/logs?page=${page}&limit=25${status ? `&status=${status}` : ""}${client ? `&instagramAccountId=${client}` : ""}`);
  useEffect(() => { void fetch("/api/instagram/accounts").then((r) => r.json()).then((p) => setAccounts(p?.data?.instagramAccounts ?? [])).catch(() => undefined); }, []);
  const nameOf = (u: string) => accounts.find((a) => a.username === u)?.label ?? `@${u}`, p = data?.pagination;
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    <header className="flex flex-wrap items-center gap-3"><div className="mr-auto"><h1 className="text-[28px] font-semibold tracking-[-.03em]">Messages sent</h1>{p && <p className="mt-0.5 text-[14.5px] text-[#555]">{p.total.toLocaleString("en-NG")} {status || client ? "like this" : "by automations so far"}</p>}</div><div className="flex gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2"><Pick label="Client" value={client} on={!!client} onChange={(v) => { setClient(v); setPage(1); }}><option value="">Every client</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label || a.username}</option>)}</Pick><Pick label="What happened" value={status} on={!!status} onChange={(v) => { setStatus(v); setPage(1); }}><option value="">Everything</option><option value="SENT">Sent</option><option value="FAILED">Not sent</option><option value="PENDING">Waiting</option><option value="SKIPPED_RATE_LIMIT">Held back</option><option value="SKIPPED_DEDUP">Already had it</option></Pick></div></header>
    {error && <Say say={{ bad: true, text: error }} />}
    {!data && !error && <div className="h-[420px] animate-pulse rounded-[20px] bg-white" aria-label="Loading" />}
    {data && (data.logs.length ? <ul className={`overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white`}>{data.logs.map((l) => { const [say, look] = SAID[l.status] ?? [l.status.toLowerCase().replaceAll("_", " "), "bg-[#F1F1F1] text-[#444]"], why = l.status === "FAILED" ? plainError(l.errorMessage) : WHY[l.status]; return <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 gap-y-1 border-b border-[#EEE] px-4 py-3.5 last:border-0 sm:px-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_110px_120px] md:items-center"><div className="min-w-0"><b className="block truncate text-[15.5px] font-semibold">{l.commenterName ? `@${l.commenterName}` : "Somebody"}</b><p className="truncate text-[14px] text-[#555]">{l.commentText || "Sent a message"}</p>{why && <p className="mt-0.5 text-[13.5px] leading-snug text-[#8A1C1C]">{l.status === "FAILED" ? why : <span className="text-[#666]">{why}</span>}</p>}</div><span className={`h-max w-max justify-self-end rounded-lg px-2.5 py-1 text-[13px] font-medium md:order-3 md:justify-self-start ${look}`}>{say}</span><p className="min-w-0 truncate text-[14px] text-[#555] max-md:col-span-2 md:order-2">{l.automation.name}, {nameOf(l.instagramAccount.username)}<span className="md:hidden">, {ago(l.createdAt, now)}</span></p><time className="text-right text-[13.5px] text-[#666] max-md:hidden md:order-4">{ago(l.createdAt, now)}</time></li>; })}</ul> : <div className="rounded-[20px] border border-[#E6E6E6] bg-white px-6 py-14 text-center"><p className="text-[18px] font-semibold">{status || client ? "Nothing like that" : "No messages yet"}</p><p className="mx-auto mt-1.5 max-w-[44ch] text-[14.5px] leading-relaxed text-[#555]">{status || client ? "Change what you picked above and look again." : "Turn on an automation. When somebody comments the word, the message shows here."}</p></div>)}
    {p && p.totalPages > 1 && <div className="flex items-center gap-3"><Btn disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Btn><span className="text-[14px] text-[#666]">{page} of {p.totalPages}</span><Btn disabled={page >= p.totalPages} onClick={() => setPage(page + 1)}>Older</Btn></div>}
  </div>;
}
