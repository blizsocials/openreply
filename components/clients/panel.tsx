"use client";

/** The side panel (a full sheet on phones): one client, or adding a new one. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Cover, Face, LABEL, many, type Client, type ConnectLink } from "@/components/clients/data";
import { PortalCard, type PortalLink } from "@/components/clients/portal-card";
import { api, useLoad } from "@/components/flows/ui";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";
import { writeClient } from "@/lib/client-selection";

/** Platforms a person can sign in to through a connect link. */
export const MINE: PlatformId[] = ["youtube", "tiktok", "linkedin", "pinterest", "threads", "google_business", "x"];
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

function Sheet({ label, close, children }: { label: string; close: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); before?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div className="cl-veil" onClick={close}><div ref={box} className="cl-sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={(e) => e.stopPropagation()}><button type="button" className="cl-x" aria-label="Close" onClick={close}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M5 5l14 14M19 5L5 19" /></svg></button>{children}</div></div>;
}

function Share({ link, name }: { link: ConnectLink; name: string }) {
  const [copied, setCopied] = useState(false);
  const text = encodeURIComponent(`Hi ${name}, please use this secure link to connect your accounts to Blizsocials, so our team can post and report for you. You sign in yourself, so we never see your password: ${link.url}`);
  return <div className="cl-share"><p className="truncate">{link.url.replace(/^https?:\/\//, "")}</p><div className="flex flex-wrap gap-2"><a className="fx-btn sm" href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a><button type="button" className="fx-btn w sm" onClick={() => { void navigator.clipboard.writeText(link.url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? "Copied" : "Copy"}</button></div><p className="fx-s fx-g">Works until {day(link.expiresAt)}</p></div>;
}

export function ClientPanel({ c, links, reload, close }: { c: Client; links: ConnectLink[]; reload: () => void; close: () => void }) {
  const router = useRouter();
  const portals = useLoad<{ links: PortalLink[] }>("/api/portal/links");
  const [made, setMade] = useState<ConnectLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [bot, setBot] = useState(false);
  const [now] = useState(() => Date.now());
  const link = made ?? links.find((l) => l.instagramAccountId === c.id && Date.parse(l.expiresAt) > now) ?? null;
  const name = c.title;
  const make = async () => { setBusy(true); setErr(""); try { const l = await api<ConnectLink>("/api/connect-links", { body: { clientName: name.slice(0, 80), instagramAccountId: c.id } }); setMade(l); return l; } catch (e) { setErr(e instanceof Error ? e.message : "Could not make the link"); return null; } finally { setBusy(false); } };
  const self = async (p: string) => { const l = link ?? (await make()); if (l) window.location.assign(`/api/connect/${p.replace("_", "-")}/start?link=${l.url.split("/").pop()}`); };
  const go = (to: string) => { writeClient(c.id); router.push(to); };
  const meta = c.broken.some((s) => s.id === "instagram" || s.id === "facebook"), gaps = c.spots.filter((s) => s.state === "none" && MINE.includes(s.id));

  return (
    <Sheet label={name} close={close}>
      <div className="cl-hero"><Cover c={c} /></div>
      <div className="cl-who has"><Face c={c} size={76} /><div className="min-w-0"><h2>{name}</h2><p className="fx-g">@{c.username}{c.followers ? `, ${many(c.followers)} followers` : ""}</p></div></div>
      <div className="cl-go">{([["Results", "/dashboard", "M4 20V10M10 20V4M16 20v-7M21 20H3"], ["Schedule", "/schedule", "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"], ["Inbox", "/inbox", "M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5"], ["Automate", "/campaigns", "M13 3L5 14h6l-1 7 8-11h-6z"]] as const).map(([t, to, d]) => <button key={to} type="button" onClick={() => go(to)}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>{t}</button>)}</div>

      {meta && <div className="cl-warn"><b>Instagram has signed this client out</b><p className="fx-s mt-1">Sign in with the Facebook profile that manages their Page, and tick this client on the permission screen.</p><a className="fx-btn k sm mt-3" href="/api/facebook/connect">Sign in again</a></div>}

      <section><h3>Accounts</h3>
        {c.spots.map((s) => <div key={s.id}>
          <div className="cl-acc"><span className={`cl-tile${s.state === "none" ? " no" : ""}`}><PlatformIcon id={s.id} size={18} color={s.state === "none" ? "#8C8C8C" : undefined} /></span><span className="min-w-0 flex-1"><b>{LABEL[s.id]}</b>{s.who && s.state !== "none" && <span className="fx-s fx-g block truncate">{s.who}</span>}</span>
            {s.state === "ok" ? <span className="ok"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>Connected</span> : s.state === "unknown" ? <span className="fx-g fx-s">Checking</span> : s.id === "telegram" ? <button type="button" className="fx-chip o" aria-expanded={bot} onClick={() => setBot(!bot)}>Add</button> : s.id === "instagram" || s.id === "facebook" ? <a className="fx-chip o" href="/api/facebook/connect">{s.state === "out" ? "Sign in" : "Add"}</a> : <button type="button" className="fx-chip o" disabled={busy} onClick={() => void self(s.id)}>{s.state === "out" ? "Sign in" : "Add"}</button>}</div>
          {s.id === "telegram" && bot && s.state === "none" && <Telegram id={c.id} name={name} done={() => { setBot(false); reload(); }} />}
        </div>)}
        {err && <p className="fx-bad mt-3" role="alert">{err}</p>}
      </section>

      {gaps.length > 0 && <section><h3>Let them connect the rest</h3><p className="fx-g">One link for {gaps.map((g) => LABEL[g.id]).join(", ").replace(/, ([^,]*)$/, " and $1")}. They sign in themselves, so nobody handles a password.</p>{link ? <Share link={link} name={name} /> : <button type="button" className="fx-btn mt-3" disabled={busy} onClick={() => void make()}>{busy ? "Making it…" : "Make their link"}</button>}</section>}

      <section><h3>Their private page</h3>{portals.data ? <PortalCard key={portals.data.links.find((l) => l.instagramAccountId === c.id)?.token ?? "none"} id={c.id} name={name} link={portals.data.links.find((l) => l.instagramAccountId === c.id)} reload={portals.reload} /> : <p className="fx-g">{portals.error || "Loading"}</p>}</section>
    </Sheet>
  );
}

function Telegram({ id, name, done }: { id: string; name: string; done: () => void }) {
  const [token, setToken] = useState(""), [chat, setChat] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const send = async () => { setBusy(true); setErr(""); try { await api("/api/connect/telegram", { body: { token, chat, clientName: name.slice(0, 80), instagramAccountId: id } }); done(); } catch (e) { setErr(e instanceof Error ? e.message : "Could not connect Telegram"); } finally { setBusy(false); } };
  return <div className="cl-tg"><ol><li>In Telegram, open @BotFather, send /newbot and copy the token.</li><li>Make the new bot an admin of the channel or group.</li><li>Paste both here.</li></ol><input className="fx-in" type="password" autoComplete="off" aria-label="Bot token" placeholder="Bot token" value={token} onChange={(e) => setToken(e.target.value)} /><input className="fx-in" aria-label="Channel or group" placeholder="@theirchannel" value={chat} onChange={(e) => setChat(e.target.value)} />{err && <p className="fx-bad">{err}</p>}<button type="button" className="fx-btn k sm" disabled={busy || !token || !chat} onClick={() => void send()}>{busy ? "Checking…" : "Connect Telegram"}</button></div>;
}

export function AddPanel({ links, reload, close }: { links: ConnectLink[]; reload: () => void; close: () => void }) {
  const [name, setName] = useState(""), [made, setMade] = useState<ConnectLink | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [now] = useState(() => Date.now());
  const sent = links.filter((l) => l.clientName !== "Review Test Client" && Date.parse(l.expiresAt) > now);
  const make = async () => { setBusy(true); setErr(""); try { setMade(await api<ConnectLink>("/api/connect-links", { body: { clientName: name.trim(), instagramAccountId: null } })); reload(); } catch (e) { setErr(e instanceof Error ? e.message : "Could not make the link"); } finally { setBusy(false); } };
  return (
    <Sheet label="Add a client" close={close}>
      <div className="cl-who"><h2>Add a client</h2></div>
      <section><h3>Their Instagram and Facebook</h3><p className="fx-g">When they have given Blizsocials access to their Page, sign in with Facebook and tick them.</p><a className="fx-btn mt-3" href="/api/facebook/connect">Continue with Facebook</a></section>
      <section><h3>Their other accounts</h3><p className="fx-g">Send one link. They sign in to YouTube, TikTok, LinkedIn and the rest themselves.</p>
        {made ? <Share link={made} name={made.clientName} /> : <><label className="mt-3 block"><b>Client name</b><input className="fx-in mt-2" value={name} maxLength={80} placeholder="e.g. Schoolhub" onChange={(e) => setName(e.target.value)} /></label>{err && <p className="fx-bad mt-3">{err}</p>}<button type="button" className="fx-btn k mt-3" disabled={busy || !name.trim()} onClick={() => void make()}>{busy ? "Making it…" : "Make their link"}</button></>}</section>
      {sent.length > 0 && <section><h3>Links still open</h3>{sent.filter((l) => l.id !== made?.id).map((l) => <details key={l.id} className="fx-mr" style={{ marginTop: 0 }}><summary>{l.clientName}, until {day(l.expiresAt)}</summary><Share link={l} name={l.clientName} /></details>)}</section>}
    </Sheet>
  );
}
