"use client";

/** Clients: what needs fixing first, then everyone at a glance. Tap a client for the rest. */
import { useEffect, useState } from "react";
import { Dot, Face, LABEL, many, useClientList, type Connection } from "@/components/clients/data";
import { AddPanel, ClientPanel, MINE } from "@/components/clients/panel";
import { api } from "@/components/flows/ui";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";

const NOTICES: Record<string, string> = { connected: "Account connected.", denied: "The connection was cancelled.", no_channel: "That Google account has no YouTube channel.", not_configured: "This platform is not switched on yet.", invalid: "The connection timed out. Please try again.", failed: "The connection failed. Please try again." };

export default function ClientsHome() {
  const d = useClientList();
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<string>("");
  const [note, setNote] = useState("");
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const k = ["youtube", "tiktok", "pinterest", "linkedin", "threads"].map((x) => p.get(x)).find(Boolean), why = p.get("reason"), who = p.get("client");
    queueMicrotask(() => { if (k) setNote(`${NOTICES[k] ?? k}${why ? ` (${why})` : ""}`); if (who) setOpen(who); });
  }, []);
  const broken = d.clients.filter((c) => c.broken.length);
  const shown = d.clients.filter((c) => `${c.username} ${c.name ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()) && (!only || c.spots.some((s) => s.id === only && s.state === "none"))).sort((a, b) => b.broken.length - a.broken.length);
  const chosen = d.clients.find((c) => c.id === open);
  const test = d.links.find((l) => l.clientName === "Review Test Client"), token = test?.url.split("/").pop();

  return (
    <div className="fx pb-10">
      <div className="fx-row fx-wrap mb-5">
        <div className="min-w-0 flex-1"><h1>Clients</h1><p className="fx-g mt-1">{!d.ready ? "Loading" : !d.checked ? `${d.clients.length} clients, checking their accounts` : broken.length ? `${d.clients.length} clients, ${broken.length} ${broken.length === 1 ? "needs" : "need"} you` : `${d.clients.length} clients, all signed in`}</p></div>
        <button type="button" className="fx-btn" onClick={() => setOpen("new")}>Add a client</button>
      </div>
      {note && <p className="fx-card mb-4 p-4" role="status"><b>{note}</b></p>}
      {d.error && <p className="fx-card mb-4 p-4">{d.error}</p>}

      {broken.length > 0 && <section className="fx-dark cl-fix mb-5" aria-label="Needs you">
        {broken.map((c) => <div key={c.id}><Face c={c} size={44} /><span className="min-w-0 flex-1"><b>@{c.username} is signed out</b><span className="fx-s block">{c.broken.map((s) => LABEL[s.id]).join(" and ")} stopped working. Posts and replies are on hold.</span></span><button type="button" className="fx-btn sm" onClick={() => setOpen(c.id)}>Fix it</button></div>)}
      </section>}

      <div className="cl-bar mb-4">
        <input className="fx-in" type="search" aria-label="Find a client" value={q} placeholder="Find a client" onChange={(e) => setQ(e.target.value)} />
        <span className="fx-pick cl-pick"><span>{only ? `Missing ${LABEL[only]}` : "Everyone"}</span><select aria-label="Show" value={only} onChange={(e) => setOnly(e.target.value)}><option value="">Everyone</option>{["youtube", "tiktok", "linkedin", "pinterest", "threads", "telegram", "facebook"].map((p) => <option key={p} value={p}>Missing {LABEL[p]}</option>)}</select></span>
      </div>

      <div className="cl-grid">
        {!d.ready && Array.from({ length: 6 }, (_, i) => <div key={i} className="fx-card h-40 animate-pulse" />)}
        {shown.map((c) => <button key={c.id} type="button" className={`cl-card${c.broken.length ? " out" : ""}`} onClick={() => setOpen(c.id)}>
          <span className="top"><Face c={c} size={52} /><span className="min-w-0 flex-1"><b>{c.name || c.username}</b><span className="fx-s fx-g">@{c.username}</span></span></span>
          <span className="dots">{c.spots.slice(0, 8).map((s) => <Dot key={s.id} s={s} />)}</span>
          <span className="end"><span>{c.broken.length ? "Signed out" : `${c.on} of ${c.spots.length} connected${c.followers ? `, ${many(c.followers)} followers` : ""}`}</span><em>{c.broken.length ? "Fix it" : "Open"}</em></span>
        </button>)}
      </div>
      {d.ready && !shown.length && <p className="fx-card p-6">{d.clients.length ? "No client matches that." : "No clients yet. Press Add a client to bring in the first one."}</p>}

      <div className="cl-two mt-5">
        {d.loose.length > 0 && <section className="fx-card p-5"><h2>Whose are these?</h2><p className="fx-g mt-1">Connected, but not under a client yet.</p>{d.loose.map((x) => <Loose key={x.id} x={x} clients={d.clients} done={() => { setNote("Saved. It now shows under that client."); d.reload(); }} />)}</section>}
        <section className="fx-card p-5"><h2>Connect an account yourself</h2><p className="fx-g mt-1">For accounts you already manage and can sign in to.</p><div className="cl-self mt-3">{MINE.map((p) => <a key={p} href={`/api/connect/${p}/start`}><PlatformIcon id={p} size={19} />{LABEL[p]}</a>)}</div></section>
      </div>
      {test && <section className="fx-card mt-5 p-5"><h2>Review Test Client</h2><p className="fx-g mt-1">This test client holds no real customer data. Connect each platform with the test account. You will see that platform’s own permission screen, and the account then appears on this page.</p><div className="cl-self mt-3"><a href="/api/facebook/connect"><PlatformIcon id="facebook" size={19} />Facebook and Instagram</a>{MINE.map((p) => <a key={p} href={`/api/connect/${p}/start?link=${token}`}><PlatformIcon id={p} size={19} />{LABEL[p]}</a>)}</div></section>}

      {open === "new" && <AddPanel links={d.links} reload={d.reload} close={() => setOpen("")} />}
      {chosen && <ClientPanel key={chosen.id} c={chosen} links={d.links} reload={d.reload} close={() => setOpen("")} />}
    </div>
  );
}

function Loose({ x, clients, done }: { x: Connection; clients: { id: string; username: string }[]; done: () => void }) {
  const [err, setErr] = useState("");
  const give = (id: string) => { setErr(""); api("/api/connections/assign", { method: "PATCH", body: { connectionId: x.id, instagramAccountId: id } }).then(done).catch((e: Error) => setErr(e.message)); };
  return <div className="fx-opt cl-loose"><PlatformIcon id={x.platform as PlatformId} size={22} /><div><b>{x.name || x.handle || LABEL[x.platform]}</b><p className="fx-s fx-g">{err || LABEL[x.platform]}</p></div><select className="fx-in" aria-label={`Who owns ${x.name}`} value="" onChange={(e) => e.target.value && give(e.target.value)}><option value="">Choose client</option>{clients.map((c) => <option key={c.id} value={c.id}>@{c.username}</option>)}</select></div>;
}
