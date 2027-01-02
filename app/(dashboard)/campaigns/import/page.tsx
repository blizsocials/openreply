"use client";

/**
 * Add many automations from a file. What was understood shows at once, then
 * each one opens in the builder, filled in, to check and choose its post.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pick } from "@/components/people/shared";
import { Btn, field, Icon, Say } from "@/components/studio/kit";
import { IMPORT_ACCOUNT_KEY, IMPORT_QUEUE_KEY } from "@/lib/import-queue";
import { COLUMNS, readRows, SAMPLE } from "@/lib/import-rows";

type Account = { id: string; username: string; label?: string };

export default function ImportPage() {
  const router = useRouter(), input = useRef<HTMLInputElement>(null);
  const [accounts, setAccounts] = useState<Account[]>([]), [client, setClient] = useState(""), [text, setText] = useState(""), [file, setFile] = useState(""), [over, setOver] = useState(false), [typing, setTyping] = useState(false), [bad, setBad] = useState("");
  useEffect(() => { void fetch("/api/instagram/accounts").then((r) => r.json()).then((p) => setAccounts(p?.data?.instagramAccounts ?? [])).catch(() => setBad("Your clients did not load. Refresh the page.")); }, []);
  const { rows, problem } = useMemo(() => readRows(text), [text]), good = rows.filter((r) => !r.wrong.length), broken = rows.length - good.length;

  async function take(f?: File | null) {
    if (!f) return;
    setBad("");
    if (/\.(xlsx?|numbers|pdf|docx?)$/i.test(f.name)) return setBad("That file type cannot be read. In Excel or Google Sheets, save it as CSV, then choose it here.");
    if (f.size > 1_000_000) return setBad("That file is too big. Keep it under 1 MB.");
    setText(await f.text()); setFile(f.name);
  }
  function example() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([SAMPLE], { type: "text/csv" })); a.download = "automations-example.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function start() {
    if (!client) return setBad("Choose the client first.");
    try { window.localStorage.setItem(IMPORT_QUEUE_KEY, JSON.stringify(good.map((r) => r.row))); window.localStorage.setItem(IMPORT_ACCOUNT_KEY, client); } catch { return setBad("This browser is not letting us keep the list. Leave private browsing and try again."); }
    router.push("/campaigns/new");
  }

  return <div className="grid max-w-[1120px] grid-cols-[minmax(0,1fr)] gap-5">
    <header><Link href="/campaigns/instagram" className="-ml-2 inline-flex h-10 w-max items-center gap-1 rounded-xl pl-1.5 pr-3 text-[14px] font-medium hover:bg-[#EFEFEF]"><Icon n="back" />Instagram numbers</Link><h1 className="mt-3 text-[28px] font-semibold tracking-[-.03em]">Add many from a file</h1><p className="mt-1 max-w-[60ch] text-[14.5px] leading-relaxed text-[#555]">One line for each automation. You check every one and choose its post before it goes on.</p></header>
    {(bad || problem) && <Say say={{ bad: true, text: bad || problem! }} onClose={bad ? () => setBad("") : undefined} />}

    <section className="grid gap-4 rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6">
      <label className="grid gap-1.5 sm:max-w-[340px]"><span className="text-[14px] font-medium">Who is it for?</span><Pick label="Client" value={client} onChange={setClient}><option value="">Choose a client</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label || a.username}</option>)}</Pick></label>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files?.[0]); }} className={`flex flex-wrap items-center gap-3 rounded-2xl border border-dashed px-5 py-5 transition-colors ${over ? "border-[#0E0E0E] bg-[#FFF9D6]" : "border-[#C9C9C9] bg-[#FAFAFA]"}`}><div className="mr-auto min-w-[200px]"><p className="text-[15.5px] font-semibold">{file || "Your CSV file"}</p><p className="text-[14px] text-[#555]">{file ? `${rows.length} ${rows.length === 1 ? "line" : "lines"} read` : "Drop it here or choose it. Excel and Google Sheets can both save one."}</p></div><Btn onClick={() => input.current?.click()} skin={rows.length ? "line" : "black"}>{file ? "Choose another" : "Choose the file"}</Btn></div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[14px]"><button type="button" onClick={example} className="h-10 font-medium underline underline-offset-4">Download an example to fill</button><button type="button" aria-expanded={typing} onClick={() => setTyping(!typing)} className="h-10 font-medium underline underline-offset-4">{typing ? "Hide the text" : "Paste it instead"}</button></div>
      {typing && <textarea value={text} onChange={(e) => { setText(e.target.value); setFile(""); }} rows={8} aria-label="Paste the lines" placeholder={SAMPLE} className={`${field} font-mono !text-[13.5px]`} />}
      <details className="text-[14px]"><summary className="w-max cursor-pointer font-medium">What goes in each column</summary><dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">{COLUMNS.map((c) => <div key={c.key} className="contents"><dt className="font-mono text-[13.5px]">{c.key}</dt><dd className="mb-1 text-[#555] sm:mb-0">{c.name}{c.need ? ", needed" : ""}</dd></div>)}</dl><p className="mt-3 text-[#555]">Write <span className="font-mono">{"{link}"}</span> in the message where the link should be.</p></details>
    </section>

    {rows.length > 0 && <section aria-label="What we read" className="rounded-[20px] border border-[#E6E6E6] bg-white"><div className="flex flex-wrap items-center gap-3 border-b border-[#EEE] px-5 py-4 sm:px-6"><div className="mr-auto"><h2 className="text-[18px] font-semibold">{good.length} ready</h2>{broken > 0 && <p className="text-[14px] text-[#8A1C1C]">{broken} {broken === 1 ? "line needs" : "lines need"} fixing and will be left out</p>}</div><Btn skin="yellow" disabled={!good.length} onClick={start}>Check {good.length === 1 ? "it" : "them"} one by one</Btn></div>
      <ul>{rows.map((r) => <li key={r.line} className="grid gap-1 border-b border-[#EEE] px-5 py-3.5 last:border-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-5 sm:px-6"><div className="min-w-0"><p className="truncate text-[15.5px] font-semibold">{r.row.keywords.join(", ").toUpperCase() || `Line ${r.line}`}</p>{r.row.name && <p className="truncate text-[13.5px] text-[#666]">{r.row.name}</p>}</div><div className="min-w-0"><p className="line-clamp-2 text-[14.5px] text-[#444]">{r.row.dmMessage}</p>{r.row.trackedUrl && <p className="truncate text-[13.5px] text-[#666]">{r.row.trackedUrl}</p>}{r.wrong.length > 0 && <p className="mt-0.5 text-[14px] font-medium text-[#8A1C1C]">Line {r.line}: {r.wrong.join(". ")}.</p>}</div></li>)}</ul></section>}
  </div>;
}
