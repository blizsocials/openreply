"use client";

/** Client portal links: one private page per client with results, approvals and a weekly email. */

import { useState } from "react";
import { api, Box, Ghost, Msg, useClients, useLoad, when, Yellow } from "@/components/growth/ui";

type Link = { id: string; instagramAccountId: string; clientName: string; token: string; enabled: boolean; weeklyEmailTo: string | null; lastWeeklyAt: string | null };
type Approval = { id: string; status: string; note: string; decidedAt: string | null; post: { caption: string; scheduledAt: string; instagramAccountId: string } | null };

export default function PortalAdmin() {
  const clients = useClients();
  const { data, error, reload } = useLoad<{ links: Link[]; approvals: Approval[] }>("/api/portal/links");
  const prefs = useLoad<Record<string, { portalFeed?: boolean }>>("/api/client-settings");
  const [feedOn, setFeedOn] = useState<Record<string, boolean>>({});
  const showsFeed = (id: string) => feedOn[id] ?? !!prefs.data?.[id]?.portalFeed;
  async function toggleFeed(id: string) {
    const next = !showsFeed(id);
    setFeedOn((f) => ({ ...f, [id]: next }));
    try { await api("/api/client-settings", { clientKey: id, portalFeed: next }, "PUT"); }
    catch { setFeedOn((f) => ({ ...f, [id]: !next })); }
  }
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const base = typeof window === "undefined" ? "" : window.location.origin;
  if (!data) return <Msg error={error} />;
  const byClient = new Map(data.links.map((l) => [l.instagramAccountId, l]));
  return (
    <div className="space-y-4">
      <Box><p className="text-sm font-semibold">Give every client their own private portal</p><p className="mt-1 text-sm text-muted">They see their numbers, approve or comment on scheduled posts, see new contacts and open monthly reports. No login needed: the link is their key, so only share it with the client. Add their email and they get a summary every Monday at 9 AM.</p></Box>
      <div className="grid gap-3">
        {clients.map((c) => {
          const l = byClient.get(c.id);
          const url = l ? `${base}/portal/${l.token}` : "";
          return (
            <Box key={c.id} className="flex flex-wrap items-center gap-2">
              <div className="w-full sm:w-52"><p className="font-semibold">@{c.username}</p><p className="text-xs text-muted">{l ? (l.enabled ? "Portal on" : "Portal switched off") : "No portal yet"}</p></div>
              {l ? (
                <>
                  <code className="min-w-[200px] flex-1 truncate rounded bg-[#F4F2EC] px-2 py-1 text-xs">{url}</code>
                  <Ghost onClick={() => { void navigator.clipboard.writeText(url); setCopied(l.id); }}>{copied === l.id ? "Copied" : "Copy link"}</Ghost>
                  <a href={url} target="_blank" rel="noreferrer" className="text-xs underline">Open</a>
                  <input placeholder="Weekly email to (client@…)" value={emails[l.id] ?? l.weeklyEmailTo ?? ""} onChange={(e) => setEmails({ ...emails, [l.id]: e.target.value })} onBlur={() => emails[l.id] !== undefined && api("/api/portal/links", { id: l.id, weeklyEmailTo: emails[l.id] }, "PATCH").then(reload)} className="h-9 w-56 rounded-lg border border-border px-2 text-sm" />
                  <Ghost onClick={() => api("/api/portal/links", { id: l.id, enabled: !l.enabled }, "PATCH").then(reload)}>{l.enabled ? "Switch off" : "Switch on"}</Ghost>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-2.5 text-xs font-semibold" title="Shows the client their Instagram grid, lets them rearrange it and pick covers">
                    <input type="checkbox" checked={showsFeed(c.id)} onChange={() => void toggleFeed(c.id)} className="h-4 w-4 accent-[#0E0E0E]" />
                    Show their feed
                  </label>
                  <button type="button" className="text-xs text-muted underline" onClick={() => window.confirm("Make a new link? The old one stops working.") && api("/api/portal/links", { id: l.id, rotate: true }, "PATCH").then(reload)}>New link</button>
                </>
              ) : <Yellow onClick={() => api("/api/portal/links", { instagramAccountId: c.id, clientName: c.name ?? c.username }).then(reload)}>Create portal</Yellow>}
            </Box>
          );
        })}
      </div>
      <Box>
        <p className="text-sm font-semibold">What clients decided</p>
        {data.approvals.length === 0 ? <p className="mt-1 text-sm text-muted">No decisions yet.</p> : (
          <div className="-mx-1 overflow-x-auto px-1"><table className="mt-2 w-full min-w-[560px] text-sm"><tbody>{data.approvals.map((a) => (
            <tr key={a.id} className="border-t border-border align-top">
              <td className="py-2 pr-2 text-xs">@{clients.find((c) => c.id === a.post?.instagramAccountId)?.username}</td>
              <td className="py-2 pr-2"><span className="font-semibold" style={{ color: a.status === "APPROVED" ? "#16A34A" : "#EA580C" }}>{a.status === "APPROVED" ? "Approved" : "Changes asked"}</span>{a.note && <p className="text-xs">&quot;{a.note}&quot;</p>}</td>
              <td className="max-w-[320px] truncate py-2 pr-2 text-xs text-muted">{a.post?.caption}</td>
              <td className="whitespace-nowrap py-2 text-xs text-muted">post {when(a.post?.scheduledAt)} · decided {when(a.decidedAt)}</td>
            </tr>
          ))}</tbody></table></div>
        )}
      </Box>
    </div>
  );
}
