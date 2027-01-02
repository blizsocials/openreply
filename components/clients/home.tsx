"use client";

/** Clients: what needs fixing first, then everyone at a glance. Tap a client for the rest. */
import { useEffect, useState } from "react";
import { ClientsTop } from "@/components/clients/top";
import { Cover, Dot, Face, LABEL, many, useClientList, type Connection } from "@/components/clients/data";
import { AddPanel, ClientPanel, MINE } from "@/components/clients/panel";
import { api } from "@/components/flows/ui";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";

const NOTICES: Record<string, string> = { connected: "Account connected.", denied: "The connection was cancelled.", full: "Both free TikTok places are in use. Another account has a monthly cost, so ask Diana first.", no_locations: "That Google account has no business profile.", no_channel: "That Google account has no YouTube channel.", not_configured: "This platform is not switched on yet.", invalid: "The connection timed out. Please try again.", failed: "The connection failed. Please try again." };

export default function ClientsHome() {
  const d = useClientList();
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<string>("");
  const [note, setNote] = useState("");
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const k = ["youtube", "tiktok", "pinterest", "linkedin", "threads", "google_business", "x"].map((x) => p.get(x)).find(Boolean), why = p.get("reason"), who = p.get("client");
    queueMicrotask(() => { if (k) setNote(`${NOTICES[k] ?? k}${why ? ` (${why})` : ""}`); if (who) setOpen(who); });
  }, []);
  const broken = d.clients.filter((c) => c.broken.length);
  const shown = d.clients.filter((c) => `${c.username} ${c.name ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()) && (!only || c.spots.some((s) => s.id === only && s.state === "none"))).sort((a, b) => b.broken.length - a.broken.length);
  const chosen = d.clients.find((c) => c.id === open);
  const test = d.links.find((l) => l.clientName === "Review Test Client"), token = test?.url.split("/").pop();

  return (
    <div className="fx pb-10">
      <ClientsTop here="clients" about={!d.ready ? "Loading" : !d.checked ? `${d.clients.length} clients, checking their accounts` : broken.length ? `${d.clients.length} clients, ${broken.length} ${broken.length === 1 ? "needs" : "need"} you` : `${d.clients.length} clients, all signed in`} />
      {note && <p className="fx-card mb-4 p-4" role="status"><b>{note}</b></p>}
      {d.error && <p className="fx-card mb-4 p-4">{d.error}</p>}

      <div className="cl-bar mb-4">
        <input className="fx-in" type="search" aria-label="Find a client" value={q} placeholder="Find a client" onChange={(e) => setQ(e.target.value)} />
        <span className="fx-pick cl-pick"><span>{only ? `Missing ${LABEL[only]}` : "Everyone"}</span><select aria-label="Show" value={only} onChange={(e) => setOnly(e.target.value)}><option value="">Everyone</option>{["youtube", "tiktok", "linkedin", "pinterest", "threads", "google_business", "telegram", "facebook"].map((p) => <option key={p} value={p}>Missing {LABEL[p]}</option>)}</select></span>
        <span className="flex-1" /><button type="button" className="fx-btn fx-desk" onClick={() => setOpen("new")}><Plus />Add a client</button><button type="button" className="fx-btn fx-fab" onClick={() => setOpen("new")}><Plus />Add a client</button>
      </div>

      <div className="cl-grid">
        {!d.ready && Array.from({ length: 6 }, (_, i) => <div key={i} className="fx-card h-64 animate-pulse" />)}
        {shown.map((c) => { const bad = c.broken.length > 0, have = c.spots.filter((s) => s.state === "ok" || s.state === "out"), left = c.spots.filter((s) => s.state === "none").length; return (
          <button key={c.id} type="button" className={`cl-card${bad ? " out" : ""}`} onClick={() => setOpen(c.id)}>
            <Cover c={c} />
            <span className="body">
              <Face c={c} size={60} />
              <span className="names"><b>{c.title}</b><span>@{c.username}</span></span>
              {c.followers !== null && <span className="num"><b>{many(c.followers)}</b><span>followers</span></span>}
            </span>
            <span className="foot"><span className="has">{d.checked ? have.map((s) => <Dot key={s.id} s={s} size={15} />) : <span className="fx-s fx-g">Checking</span>}{d.checked && left > 0 && <span className="plus" title={`${left} more to connect`}>+{left}</span>}</span>{bad ? <span className="more">Sign in again</span> : <svg className="go" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>}</span>
          </button>); })}
        {d.ready && !q && !only && <button type="button" className="cl-new" onClick={() => setOpen("new")}><span><Plus /></span>Add a client</button>}
      </div>
      {d.ready && !shown.length && <p className="fx-card p-6">{d.clients.length ? "No client matches that." : "No clients yet. Press Add a client to bring in the first one."}</p>}

      <div className="cl-two mt-5">
        {d.loose.length > 0 && <section className="fx-card p-5"><h2>Whose are these?</h2><p className="fx-g mt-1">Connected, but not under a client yet.</p>{d.loose.map((x) => <Loose key={x.id} x={x} clients={d.clients} done={() => { setNote("Saved. It now shows under that client."); d.reload(); }} />)}</section>}
        <section className="fx-card p-5"><h2>Connect an account yourself</h2><p className="fx-g mt-1">For accounts you already manage and can sign in to.</p><div className="cl-self mt-3">{MINE.map((p) => <a key={p} href={`/api/connect/${p.replace("_", "-")}/start`}><PlatformIcon id={p} size={19} />{LABEL[p]}</a>)}</div></section>
      </div>
      {test && <section className="fx-card mt-5 p-5"><h2>Review Test Client</h2><p className="fx-g mt-1">This test client holds no real customer data. Connect each platform with the test account. You will see that platform’s own permission screen, and the account then appears on this page.</p><div className="cl-self mt-3"><a href="/api/facebook/connect"><PlatformIcon id="facebook" size={19} />Facebook and Instagram</a>{MINE.map((p) => <a key={p} href={`/api/connect/${p.replace("_", "-")}/start?link=${token}`}><PlatformIcon id={p} size={19} />{LABEL[p]}</a>)}</div></section>}

      {open === "new" && <AddPanel links={d.links} reload={d.reload} close={() => setOpen("")} />}
      {chosen && <ClientPanel key={chosen.id} c={chosen} links={d.links} reload={d.reload} close={() => setOpen("")} />}
    </div>
  );
}

const Plus = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>;

function Loose({ x, clients, done }: { x: Connection; clients: { id: string; title: string }[]; done: () => void }) {
  const [err, setErr] = useState("");
  const give = (id: string) => { setErr(""); api("/api/connections/assign", { method: "PATCH", body: { connectionId: x.id, instagramAccountId: id } }).then(done).catch((e: Error) => setErr(e.message)); };
  return <div className="fx-opt cl-loose"><span className="cl-tile"><PlatformIcon id={x.platform as PlatformId} size={18} /></span><div><b>{x.name || x.handle || LABEL[x.platform]}</b><p className="fx-s fx-g">{err || LABEL[x.platform]}</p></div><select className="fx-in" aria-label={`Who owns ${x.name}`} value="" onChange={(e) => e.target.value && give(e.target.value)}><option value="">Choose client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div>;
}
