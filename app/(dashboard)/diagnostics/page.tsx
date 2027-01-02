"use client";

/** Is everything working, and if not, what do I do? */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ago, Btn, Icon, Say } from "@/components/studio/kit";
import { checksFrom, troublesFrom, type Check, type Trouble } from "@/lib/ops/plain-health";

const get = (u: string) => fetch(u, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
type Seen = { checks: Check[]; troubles: Trouble[]; at: number };

async function look(): Promise<Seen> {
  const [h, d, c, a, m] = await Promise.all([get("/api/health"), get("/api/admin/diagnostics"), get("/api/clients/health"), get("/api/instagram/accounts"), get("/api/mercy")]);
  if (!h && !d) throw new Error("Nothing answered. Check your internet, then press Check again.");
  const label = new Map(((a?.data?.instagramAccounts ?? []) as { id: string; label?: string; username: string }[]).map((x) => [x.id, x.label || x.username]));
  const out = ((c?.data?.clients ?? []) as { id: string; instagram: string }[]).filter((x) => x.instagram === "out").map((x) => label.get(x.id) ?? "A client");
  return { checks: checksFrom(h ?? {}, m?.data?.pulse ?? null, out, ((m?.data?.agents ?? []) as { enabled: boolean }[]).some((x) => x.enabled)), troubles: troublesFrom(d?.data ?? {}), at: Date.now() };
}

export default function DiagnosticsPage() {
  const [seen, setSeen] = useState<Seen | null>(null), [busy, setBusy] = useState(false), [bad, setBad] = useState(""), [many, setMany] = useState(8);
  const check = useCallback(() => { setBusy(true); setBad(""); return look().then(setSeen).catch((e) => setBad(e instanceof Error ? e.message : "That did not work.")).finally(() => setBusy(false)); }, []);
  useEffect(() => { void look().then(setSeen).catch((e) => setBad(e instanceof Error ? e.message : "That did not work.")); const t = setInterval(() => void look().then(setSeen).catch(() => undefined), 60_000); return () => clearInterval(t); }, []);
  if (!seen) return bad ? <Say say={{ bad: true, text: bad }} /> : <div className="grid gap-5" aria-label="Loading"><div className="h-[120px] animate-pulse rounded-[22px] bg-[#E9E9E9]" /><div className="h-[360px] animate-pulse rounded-[20px] bg-white" /></div>;
  const wrong = seen.checks.filter((c) => !c.good), rows = [...wrong, ...seen.checks.filter((c) => c.good)];
  return <div className="mx-auto grid w-full max-w-[980px] grid-cols-[minmax(0,1fr)] gap-6">
    {bad && <Say say={{ bad: true, text: bad }} onClose={() => setBad("")} />}
    <section className="overflow-hidden rounded-[22px] bg-[#0E0E0E] text-white"><div className="flex flex-wrap items-center gap-4 p-5 sm:p-7"><div className="mr-auto min-w-0"><h1 className="text-balance text-[28px] font-semibold leading-tight tracking-[-.03em] sm:text-[34px]">{!wrong.length ? "Everything is working" : wrong.length === 1 ? "One thing needs you" : `${wrong.length} things need you`}</h1><p className="mt-1.5 text-[14.5px] text-white/70">Checked {ago(new Date(seen.at).toISOString(), seen.at)}. It checks itself every minute.</p></div><Btn skin="yellow" busy={busy && "Checking"} onClick={() => void check()}>Check again</Btn></div>
      <ul className="grid gap-px border-t border-white/15 bg-white/15 sm:grid-cols-2">{rows.map((c) => <li key={c.id} className="flex items-start gap-3.5 bg-[#0E0E0E] px-5 py-4 last:odd:sm:col-span-2 sm:px-7"><span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${c.good ? "bg-[#FFD701] text-[#0E0E0E]" : "bg-[#E5483F] text-white"}`}><Icon n={c.good ? "check" : "close"} size={13} w={2.8} /></span><span className="min-w-0"><b className="block text-[15.5px] font-semibold leading-6">{c.title}{!c.good && <span className="sr-only"> (not working)</span>}</b><span className="text-[14px] leading-relaxed text-white/70">{c.tell}</span>{c.go && <Link href={c.go.href} className="mt-1 block w-max text-[14px] font-medium text-[#FFD701] underline underline-offset-4">{c.go.label}</Link>}</span></li>)}</ul></section>
    <section><h2 className="mb-2.5 text-[18px] font-semibold tracking-[-.01em]">What went wrong lately</h2>{seen.troubles.length ? <ul className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white">{seen.troubles.slice(0, many).map((t) => <li key={t.key} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-[#EEE] px-5 py-3.5 last:border-0"><p className="min-w-0 flex-1 basis-[260px] text-[15px] leading-relaxed">{t.text}{t.times > 1 && <span className="ml-2 whitespace-nowrap rounded-md bg-[#F1F1F1] px-1.5 py-0.5 text-[13px] font-medium text-[#555]">{t.times} times</span>}</p><span className="text-[13.5px] text-[#666]">{ago(t.at, seen.at)}</span>{t.go && <Link href={t.go.href} className="text-[14px] font-medium underline underline-offset-4">{t.go.label}</Link>}</li>)}</ul> : <p className="rounded-[20px] border border-[#E6E6E6] bg-white px-5 py-10 text-center text-[15px] text-[#555]">Nothing. A quiet week.</p>}{seen.troubles.length > many && <Btn className="mt-3" onClick={() => setMany(99)}>Show all {seen.troubles.length}</Btn>}</section>
  </div>;
}
