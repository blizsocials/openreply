"use client";

/** What clients decided on their private pages, and who has a page. */
import { useState } from "react";
import { Face, useClientList } from "@/components/clients/data";
import { ClientPanel } from "@/components/clients/panel";
import type { PortalLink } from "@/components/clients/portal-card";
import { useLoad } from "@/components/flows/ui";

type Approval = { id: string; status: string; note: string; decidedAt: string | null; post: { caption: string; scheduledAt: string; instagramAccountId: string } | null };
const at = (d?: string | null) => d ? new Date(d).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" }) : "";

export default function Portals() {
  const d = useClientList();
  const p = useLoad<{ links: PortalLink[]; approvals: Approval[] }>("/api/portal/links");
  const [open, setOpen] = useState("");
  const says = [...(p.data?.approvals ?? [])].sort((a, b) => Number(a.status === "APPROVED") - Number(b.status === "APPROVED"));
  const chosen = d.clients.find((c) => c.id === open);
  return (
    <div className="fx pb-10">
      <h1>What clients said</h1><p className="fx-g mb-5 mt-1">Posts they approved, or want changed, on their private page</p>
      <div className="cl-says">
        <section className="fx-card p-5"><h2>Their answers</h2>{p.error && <p className="mt-2">{p.error}</p>}{p.data && !says.length && <p className="fx-g mt-2">Nobody has answered yet. Send a client their page and their answers land here.</p>}
          {says.map((a) => { const c = d.clients.find((x) => x.id === a.post?.instagramAccountId); return <div key={a.id} className="fx-opt" style={{ alignItems: "flex-start" }}>{c && <Face c={c} size={38} />}<div><b>{c ? `@${c.username}` : "A client"} {a.status === "APPROVED" ? "approved it" : "wants a change"}</b>{a.note && <p className="cl-note">{a.note}</p>}<p className="fx-s fx-g mt-1 line-clamp-2">{a.post?.caption}</p><p className="fx-s fx-g">{a.post ? `Planned for ${at(a.post.scheduledAt)}` : "This post was removed"}{a.decidedAt ? `, answered ${at(a.decidedAt)}` : ""}</p></div><span className={`fx-chip ${a.status === "APPROVED" ? "" : "y"}`}>{a.status === "APPROVED" ? "Approved" : "Change it"}</span></div>; })}</section>
        <section className="fx-card p-5"><h2>Private pages</h2>{d.clients.map((c) => { const l = p.data?.links.find((x) => x.instagramAccountId === c.id); return <button key={c.id} type="button" className="fx-opt w-full cursor-pointer text-left" onClick={() => setOpen(c.id)}><Face c={c} size={38} /><div><b className="block truncate">@{c.username}</b><span className="fx-s fx-g">{!p.data ? "Loading" : !l ? "No page yet" : l.enabled ? "On" : "Off"}</span></div><span className="fx-chip o">{l ? "Open" : "Make it"}</span></button>; })}</section>
      </div>
      {chosen && <ClientPanel key={chosen.id} c={chosen} links={d.links} reload={d.reload} close={() => { setOpen(""); p.reload(); }} />}
    </div>
  );
}
