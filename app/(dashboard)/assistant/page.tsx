"use client";

/** AI assistant: ask about any client and it answers from today's real numbers. The four writing helpers sit beside it. */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Btn, copyText, field, Icon, Say, send, Spin, Switcher } from "@/components/studio/kit";
import { Who, useWho } from "@/components/studio/who";

type Answer = { text: string; points: string[]; links: { label: string; href: string }[]; next: string[] };
type Turn = { me: true; text: string } | ({ me: false } & Answer);
const KEY = "bliz.ask";
const ASKS = [["Who needs me most today?", "Across every client"], ["Which clients will run out of posts this week?", "From Schedule"], ["Whose reach is going down, and why?", "Last 30 days against the 30 before"], ["What should I tell each client this week?", "A short message for each"], ["Write a Valentine's post for the client it suits best", "Ready to use"], ["What is working across all our clients?", "From real results"]];
const TOOLS = [["caption", "Captions"], ["reply", "Replies"], ["ideas", "From competitors"], ["summary", "Report words"]] as const;

export default function Page() {
  const [mode, setMode] = useState<"ask" | "write">("ask");
  return <div className="mx-auto grid max-w-[860px] gap-5"><div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto text-[26px] font-semibold leading-tight tracking-[-.02em]">{mode === "ask" ? "Ask about your clients" : "Write something quickly"}</h1><Switcher label="Assistant" items={[["ask", "Ask"], ["write", "Write"]] as const} value={mode} onChange={setMode} /></div>{mode === "ask" ? <Chat /> : <Helpers />}</div>;
}

function Chat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  const [copied, setCopied] = useState(-1);
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { queueMicrotask(() => { try { const k = JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]") as Turn[]; if (k.length) setTurns(k); } catch { /* start fresh */ } }); }, []);
  useEffect(() => { if (turns.length) end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [turns, busy]);
  const keep = (t: Turn[]) => { setTurns(t); try { window.sessionStorage.setItem(KEY, JSON.stringify(t.slice(-20))); } catch { /* not remembered */ } };
  async function ask(q: string) {
    if (!q.trim() || busy) return;
    const now: Turn[] = [...turns, { me: true, text: q.trim() }];
    keep(now); setText(""); setBusy(true); setBad("");
    try { const a = await send<Answer>("/api/ai", { tool: "ask", question: q, history: turns.map((t) => ({ me: t.me, text: t.text })) }); keep([...now, { me: false, ...a }]); } catch (e) { setBad(e instanceof Error ? e.message : "No answer. Try again."); } finally { setBusy(false); box.current?.focus(); }
  }
  return <>
    {!turns.length ? <ul className="grid gap-2.5 sm:grid-cols-2">{ASKS.map(([q, s]) => <li key={q}><button type="button" disabled={busy} onClick={() => void ask(q)} className="flex h-full w-full flex-col rounded-2xl border border-[#E6E6E6] bg-white p-4 text-left hover:border-[#0E0E0E]"><b className="text-[15.5px] font-semibold leading-snug">{q}</b><span className="mt-1 text-[13.5px] text-[#666]">{s}</span></button></li>)}</ul>
      : <ol className="grid gap-6" aria-live="polite">{turns.map((t, i) => t.me ? <li key={i} className="ml-auto max-w-[85%] rounded-[18px] rounded-br-md bg-[#0E0E0E] px-4 py-3 text-[15px] leading-relaxed text-white">{t.text}</li> : <li key={i} className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6"><p className="whitespace-pre-line text-[15.5px] leading-[1.65]">{t.text}</p>{t.points.length > 0 && <ul className="mt-4 divide-y divide-[#EEE] border-t border-[#EEE]">{t.points.map((p) => <li key={p} className="py-2.5 text-[15px] leading-relaxed">{p}</li>)}</ul>}
        <div className="mt-4 flex flex-wrap items-center gap-2">{t.links.map((l) => <Link key={l.href} href={l.href} className="inline-flex h-10 items-center rounded-xl bg-[#FFD701] px-3.5 text-[13.5px] font-semibold">{l.label}</Link>)}<Btn size="sm" onClick={() => void copyText([t.text, ...t.points.map((p) => `• ${p}`)].join("\n")).then(() => { setCopied(i); setTimeout(() => setCopied(-1), 1500); })}><Icon n={copied === i ? "check" : "copy"} size={15} />{copied === i ? "Copied" : "Copy"}</Btn></div>
        {i === turns.length - 1 && !busy && t.next.length > 0 && <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EEE] pt-4">{t.next.map((n) => <button key={n} type="button" onClick={() => void ask(n)} className="min-h-10 rounded-xl border border-[#D6D6D6] px-3.5 py-2 text-left text-[13.5px] font-medium hover:border-[#0E0E0E]">{n}</button>)}</div>}</li>)}</ol>}
    {busy && <p role="status" className="flex items-center gap-2.5 text-[14.5px] text-[#555]"><Spin />Looking at every client&apos;s numbers</p>}
    {bad && <Say say={{ bad: true, text: bad }} />}
    <form className="sticky bottom-0 z-10 -mb-2 bg-gradient-to-t from-[#F6F6F6] from-70% to-transparent pb-2 pt-5 max-lg:bottom-[68px]" onSubmit={(e) => { e.preventDefault(); void ask(text); }}><div className="flex items-end gap-2 rounded-[18px] border border-[#CFCFCF] bg-white p-2 focus-within:border-[#0E0E0E]"><textarea ref={box} rows={1} value={text} onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`; }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer:fine)").matches) { e.preventDefault(); void ask(text); } }} aria-label="Your question" placeholder="Ask anything about a client" className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15.5px] leading-relaxed !outline-none" /><button type="submit" aria-label="Ask" disabled={!text.trim() || busy} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0E0E0E] text-white disabled:opacity-25"><Icon n="up" w={2} /></button></div></form>
    <div ref={end} />{turns.length > 0 && <button type="button" onClick={() => keep([])} className="w-fit text-[13.5px] text-[#666] underline underline-offset-4">Start a new conversation</button>}
  </>;
}

function Helpers() {
  const who = useWho(), id = who.me?.id ?? null;
  const [tab, setTab] = useState<(typeof TOOLS)[number][0]>("caption");
  const [f, setF] = useState({ brief: "", goal: "engagement", tone: "", keyword: "", message: "", context: "", channel: "Instagram DM", numbers: "" });
  const [out, setOut] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  async function run() { setBusy(true); setSay(null); setOut([]); try { const r = await send<{ captions?: string[]; replies?: string[]; ideas?: { title: string; format: string; hook: string; why: string }[]; text?: string }>("/api/ai", { tool: tab, instagramAccountId: id, ...f }); setOut(r.captions ?? r.replies ?? r.ideas?.map((x) => `${x.title}${x.format ? ` (${x.format})` : ""}\n\n${x.hook}\n\n${x.why}`) ?? (r.text ? [r.text] : [])); } catch (e) { setSay({ bad: true, text: e instanceof Error ? e.message : "That did not work." }); } finally { setBusy(false); } }
  const area = (k: "brief" | "message" | "context" | "numbers", label: string, ph: string, rows = 3) => <label className="block text-[14.5px] font-semibold">{label}<textarea rows={rows} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={ph} className={`${field} mt-2 font-normal`} /></label>;
  return <><div className="flex flex-wrap items-center gap-3"><Who {...who} /><Switcher label="What to write" items={TOOLS} value={tab} onChange={(t) => { setTab(t); setOut([]); }} /></div>
    <section className="grid gap-4 rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-6">
      {tab === "caption" && <>{area("brief", "What is the post about?", "20% off bulk orders until the 24th, delivery across Lagos")}<div className="grid gap-3 sm:grid-cols-3"><select aria-label="Goal" value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} className={`${field} h-11 !py-0`}>{["engagement", "sales", "DM leads", "followers", "education", "event attendance"].map((g) => <option key={g}>{g}</option>)}</select><input aria-label="Tone" placeholder="Tone, if different" value={f.tone} onChange={(e) => setF({ ...f, tone: e.target.value })} className={`${field} h-11 !py-0`} /><input aria-label="Comment keyword" placeholder="Comment keyword" value={f.keyword} onChange={(e) => setF({ ...f, keyword: e.target.value })} className={`${field} h-11 !py-0`} /></div></>}
      {tab === "reply" && <>{area("message", "What did they write?", "Paste it here")}{area("context", "Facts the reply may use", "Prices, opening hours, where you deliver", 2)}<select aria-label="Where" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })} className={`${field} h-11 !py-0`}>{["Instagram DM", "Instagram comment", "Facebook comment", "WhatsApp", "Email"].map((c) => <option key={c}>{c}</option>)}</select></>}
      {tab === "ideas" && area("brief", "Anything to keep in mind?", "Ideas come from what is working for the competitors you watch for this client", 2)}
      {tab === "summary" && area("numbers", "The month's numbers", "Followers, reach, top posts, DMs. Keep paid and organic on separate lines.", 6)}
      {say && <Say say={say} />}<div><Btn skin="yellow" busy={busy && "Writing"} onClick={() => void run()}>Write it</Btn></div></section>
    {out.map((o) => <article key={o} className="rounded-[20px] border border-[#E6E6E6] bg-white p-5"><p className="whitespace-pre-wrap text-[15px] leading-relaxed">{o}</p><Btn size="sm" className="mt-4" onClick={() => void copyText(o).then(() => setSay({ text: "Copied." }))}><Icon n="copy" size={15} />Copy</Btn></article>)}</>;
}
