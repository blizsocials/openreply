"use client";

/** One client's private page: switch it on, share it, and choose what it shows. */
import { useState } from "react";
import { api, Switch, useLoad } from "@/components/flows/ui";

export type PortalLink = { id: string; instagramAccountId: string; token: string; enabled: boolean; weeklyEmailTo: string | null };

export function PortalCard({ id, name, link, reload }: { id: string; name: string; link?: PortalLink; reload: () => void }) {
  const prefs = useLoad<Record<string, { portalFeed?: boolean }>>("/api/client-settings");
  const [feed, setFeed] = useState<boolean | null>(null);
  const [mail, setMail] = useState(link?.weeklyEmailTo ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); setNote(""); try { await fn(); setNote(ok); reload(); } catch (e) { setNote(e instanceof Error ? e.message : "That did not work. Try again."); } finally { setBusy(false); } };
  const patch = (body: object) => api("/api/portal/links", { method: "PATCH", body: { id: link!.id, ...body } });
  if (!link) return <div><p className="fx-g">A private page where they see their results and approve posts. No login needed.</p><button type="button" className="fx-btn k sm mt-3" disabled={busy} onClick={() => run(() => api("/api/portal/links", { body: { instagramAccountId: id, clientName: name } }), "Their page is ready.")}>Make their page</button>{note && <p className="fx-s mt-2" role="status">{note}</p>}</div>;
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/portal/${link.token}`;
  const shows = feed ?? !!prefs.data?.[id]?.portalFeed;
  return (
    <div>
      <div className="fx-opt" style={{ borderTop: 0, paddingTop: 0 }}><div><b>{link.enabled ? "Their page is on" : "Their page is off"}</b><p className="fx-s fx-g">{link.enabled ? "Anyone with the link can open it" : "The link does not open"}</p></div><Switch on={link.enabled} label="Client page" onChange={() => run(() => patch({ enabled: !link.enabled }), "Saved.")} /></div>
      {link.enabled && <>
        <div className="flex flex-wrap gap-2"><button type="button" className="fx-btn k sm" onClick={() => { void navigator.clipboard.writeText(url).then(() => setNote("Link copied.")); }}>Copy the link</button><a className="fx-btn w sm" href={url} target="_blank" rel="noreferrer">See what they see</a></div>
        <div className="fx-opt mt-3"><div><b>Show their feed</b><p className="fx-s fx-g">They can rearrange it and pick covers</p></div><Switch on={shows} label="Show their feed" onChange={() => { const next = !shows; setFeed(next); api("/api/client-settings", { method: "PUT", body: { clientKey: id, portalFeed: next } }).catch(() => setFeed(!next)); }} /></div>
        <label className="block"><b>Monday summary goes to</b><span className="mt-2 flex gap-2"><input className="fx-in" type="email" value={mail} placeholder="client@email.com" onChange={(e) => setMail(e.target.value)} /><button type="button" className="fx-btn w sm" disabled={busy || mail === (link.weeklyEmailTo ?? "")} onClick={() => run(() => patch({ weeklyEmailTo: mail }), mail ? "They get it every Monday at 9." : "Monday email stopped.")}>Save</button></span></label>
        <button type="button" className="fx-s fx-g mt-3 cursor-pointer underline" onClick={() => window.confirm("Make a new link? The old one stops working.") && run(() => patch({ rotate: true }), "New link made. Send it to them again.")}>Replace the link</button>
      </>}
      {note && <p className="fx-s mt-2" role="status">{note}</p>}
    </div>
  );
}
