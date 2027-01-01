"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Back, Comment, Logo, useLoad, type Net } from "@/components/flows/ui";

type Item = { id: number; flowId: string; flowName: string; platform: Net; kind: string; person: string; said: string; draft: string; error: string; at: string };
const INBOX: Partial<Record<Net, string>> = { whatsapp: "/whatsapp", telegram: "/social-inbox", facebook: "/inbox", instagram: "/inbox" };
const ago = (iso: string, now: number) => { const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000)); return m < 60 ? `${m} minute${m === 1 ? "" : "s"} ago` : m < 1440 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };

export default function Conversations() {
  const router = useRouter();
  const [url, setUrl] = useState("/api/flows/desk");
  const { data, error, loading, reload } = useLoad<Item[]>(url);
  const [now] = useState(() => Date.now());
  const [gone, setGone] = useState<number[]>([]);
  const list = (data ?? []).filter((i) => !gone.includes(i.id));
  return (
    <div className="fx mx-auto max-w-[calc(1100px*var(--k))] pb-10">
      <div className="fx-row fx-wrap mb-2"><Back onClick={() => router.push("/campaigns")} /><h1>Waiting for a person</h1><span className="fx-sp" /><button type="button" className="fx-btn w sm" disabled={loading} onClick={() => (url.includes("refresh") ? reload() : setUrl("/api/flows/desk?refresh=1"))}>{loading ? "Checking…" : "Check for new ones"}</button></div>
      <p className="fx-g mb-6">LinkedIn replies to send, and people who asked for the team.</p>
      {error && <p className="fx-note bad mb-4">{error}</p>}
      {!loading && !list.length && !error && <div className="fx-card p-10 text-center"><h2>Nobody is waiting</h2><p className="fx-g mt-2">When somebody asks for a person, they show up here.</p></div>}
      <div className="grid gap-4">{list.map((i) => <Card key={i.id} i={i} now={now} done={() => setGone((g) => [...g, i.id])} />)}</div>
    </div>
  );
}

function Card({ i, now, done }: { i: Item; now: number; done: () => void }) {
  const [text, setText] = useState(i.draft);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(i.error);
  const go = async (action: "send" | "dismiss") => { setBusy(true); setErr(""); try { await api("/api/flows/desk", { body: { id: i.id, action, text } }); done(); } catch (e) { setErr((e as Error).message); setBusy(false); } };
  return (
    <article className="fx-card p-5 sm:p-7">
      <div className="fx-row fx-s fx-g mb-4"><Logo id={i.platform} size={21} /><Link className="fx-link" href={`/campaigns/flow?id=${i.flowId}`}>{i.flowName}</Link><span className="fx-sp" />{ago(i.at, now)}</div>
      <Comment who={i.person || "Someone"}>{i.said}</Comment>
      {i.kind === "desk" ? <><textarea className="fx-in mt-4" rows={3} maxLength={1250} value={text} aria-label={`Reply to ${i.person}`} onChange={(e) => setText(e.target.value)} /><div className="fx-row fx-wrap mt-3"><button type="button" className="fx-btn" disabled={busy || !text.trim()} onClick={() => go("send")}>{busy ? "Sending…" : "Send reply"}</button><button type="button" className="fx-btn t" disabled={busy} onClick={() => go("dismiss")}>Leave this one</button></div></>
        : <>{i.draft && <p className="fx-note mt-4 whitespace-pre-wrap">{i.draft}</p>}<div className="fx-row fx-wrap mt-4">{INBOX[i.platform] && <Link className="fx-btn" href={INBOX[i.platform]!}>Reply to {i.person || "them"}</Link>}<button type="button" className="fx-btn w" disabled={busy} onClick={() => go("dismiss")}>Done</button></div></>}
      {err && <p className="fx-note bad mt-3">{err}</p>}
    </article>
  );
}
