"use client";

/** AI assistant: captions in each client's voice, reply suggestions, report summaries and content ideas from competitors. */

import { useState } from "react";
import { api, Box, ClientSelect, Ghost, Msg, Tabs, useClients, useLoad, Yellow } from "@/components/growth/ui";

const TABS = [["caption", "Caption writer"], ["reply", "Reply helper"], ["ideas", "Content ideas"], ["summary", "Report summary"]] as const;
type Tab = (typeof TABS)[number][0];

export default function AssistantPage() {
  const { data } = useLoad<{ ready: boolean }>("/api/ai");
  const clients = useClients();
  const [tab, setTab] = useState<Tab>("caption");
  const [client, setClient] = useState("");
  const [f, setF] = useState({ brief: "", goal: "engagement", tone: "", keyword: "", message: "", context: "", channel: "Instagram DM", numbers: "" });
  const [out, setOut] = useState<string[] | { title: string; format: string; hook: string; why: string }[] | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  async function run() {
    setBusy(true); setErr(null); setOut(null);
    try {
      const body = { tool: tab, instagramAccountId: client || null, ...f, numbers: tab === "summary" ? f.numbers : undefined };
      const r = await api<{ captions?: string[]; replies?: string[]; ideas?: { title: string; format: string; hook: string; why: string }[]; text?: string }>("/api/ai", body);
      setOut(r.captions ?? r.replies ?? r.ideas ?? r.text ?? null);
    } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }
  const copy = (t: string, i: number) => { void navigator.clipboard.writeText(t); setCopied(i); };
  const area = "w-full rounded-lg border border-border p-2 text-sm";

  if (!data) return <Msg />;
  return (
    <div className="space-y-4">
      {!data.ready && (
        <Box className="border-[#FFD701]">
          <p className="text-sm font-semibold">Switch on the assistant (free)</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>Go to aistudio.google.com/apikey with the Blizsocials Google account and press Create API key. No card is needed.</li>
            <li>In Vercel, open the openreply project, Settings, Environment Variables, and add <code>GEMINI_API_KEY</code> with that key. Redeploy.</li>
          </ol>
          <p className="mt-1 text-xs text-muted">Google may use free-tier prompts to improve its products, so the assistant never sends passwords, payments or private customer details.</p>
        </Box>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Tabs tabs={TABS} value={tab} onChange={(t) => { setTab(t); setOut(null); setErr(null); }} />
        <ClientSelect clients={clients} value={client} onChange={setClient} all="Any client" />
      </div>
      <Box className="space-y-2">
        {tab === "caption" && (
          <>
            <textarea className={area} rows={3} placeholder="What is the post about? e.g. Lumi December promo: 20% off bulk orders till 24 Dec, delivery across Lagos" value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} />
            <div className="grid gap-2 sm:grid-cols-3">
              <select className="h-9 rounded-lg border border-border px-2 text-sm" value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })}>{["engagement", "sales", "DM leads", "followers", "education", "event attendance"].map((g) => <option key={g}>{g}</option>)}</select>
              <input className="h-9 rounded-lg border border-border px-2 text-sm" placeholder="Tone (optional, e.g. playful, premium)" value={f.tone} onChange={(e) => setF({ ...f, tone: e.target.value })} />
              <input className="h-9 rounded-lg border border-border px-2 text-sm" placeholder="Comment keyword for a DM automation (optional)" value={f.keyword} onChange={(e) => setF({ ...f, keyword: e.target.value })} />
            </div>
            <p className="text-xs text-muted">Pick the client above and it learns their voice from their recent scheduled captions.</p>
          </>
        )}
        {tab === "reply" && (
          <>
            <select className="h-9 rounded-lg border border-border px-2 text-sm" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>{["Instagram DM", "Instagram comment", "Facebook comment", "WhatsApp", "Email"].map((c) => <option key={c}>{c}</option>)}</select>
            <textarea className={area} rows={3} placeholder="Paste what the customer wrote" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
            <textarea className={area} rows={2} placeholder="Facts the reply can use (prices, opening hours, delivery areas). Leave empty and it will not invent any." value={f.context} onChange={(e) => setF({ ...f, context: e.target.value })} />
          </>
        )}
        {tab === "ideas" && <textarea className={area} rows={2} placeholder="A line about the client (optional). Ideas come from what is working for the competitors you watch." value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} />}
        {tab === "summary" && <textarea className={area} rows={6} placeholder="Paste the month's numbers (from Client reports: followers, reach, engagement, top posts, DMs, paid results). Keep paid and organic on separate lines." value={f.numbers} onChange={(e) => setF({ ...f, numbers: e.target.value })} />}
        <div className="flex items-center gap-2"><Yellow disabled={busy || !data.ready} onClick={run}>{busy ? "Writing…" : "Write it"}</Yellow>{out && <Ghost onClick={run}>Try again</Ghost>}{err && <span className="text-sm text-red-700">{err}</span>}</div>
      </Box>
      {typeof out === "string" && <Box><p className="whitespace-pre-wrap text-sm">{out}</p><Ghost className="mt-2" onClick={() => copy(out, 0)}>{copied === 0 ? "Copied" : "Copy"}</Ghost></Box>}
      {Array.isArray(out) && out.map((o, i) => (
        <Box key={i}>
          {typeof o === "string" ? <p className="whitespace-pre-wrap text-sm">{o}</p> : <div className="text-sm"><p className="font-semibold">{o.title} <span className="text-xs font-normal text-muted">· {o.format}</span></p><p className="mt-1"><b>Hook:</b> {o.hook}</p><p className="mt-1 text-muted">{o.why}</p></div>}
          <Ghost className="mt-2" onClick={() => copy(typeof o === "string" ? o : `${o.title}\nHook: ${o.hook}`, i)}>{copied === i ? "Copied" : "Copy"}</Ghost>
        </Box>
      ))}
    </div>
  );
}
