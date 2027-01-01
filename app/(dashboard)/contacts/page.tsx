"use client";

/**
 * Contacts: one record per person per client, whatever channel they came
 * from (comment automations, lead ads, email, WhatsApp, imports).
 */

import { useEffect, useState } from "react";
import { api, Box, ClientSelect, Ghost, Msg, Stat, useClients, useLoad, when, Yellow } from "@/components/growth/ui";

type Contact = { id: string; name: string; email: string | null; phone: string | null; instagramUsername: string | null; instagramAccountId: string | null; tags: string[]; source: string; emailStatus: string; whatsappOptIn: boolean; notes: string; lastActivityAt: string; createdAt: string };
type List = { rows: Contact[]; total: number; emailable: number; whatsappable: number; tags: { name: string; count: number }[] };
type Activity = { id: string; kind: string; summary: string; at: string };

const SOURCE: Record<string, string> = { comment_automation: "Comment automation", lead_ad: "Lead ad", import: "Import", manual: "Added by team", whatsapp: "WhatsApp", email_signup: "Email signup" };
const ICON: Record<string, string> = { dm_automation: "💬", lead_ad: "📋", email_sent: "✉️", email_open: "👀", email_click: "🔗", email_unsub: "🚫", whatsapp_in: "🟢", whatsapp_out: "📤", import: "📥", created: "➕" };

export default function ContactsPage() {
  const clients = useClients();
  const [client, setClient] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [channel, setChannel] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [panel, setPanel] = useState<"add" | "import" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const qs = new URLSearchParams({ ...(search ? { q: search } : {}), ...(tag ? { tag } : {}), ...(client ? { client } : {}), ...(channel ? { channel } : {}), page: String(page) });
  const { data, error, reload } = useLoad<List>(`/api/contacts?${qs}`);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("q");
    if (fromUrl) void Promise.resolve().then(() => setQ(fromUrl));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { setSearch(q); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  async function sync() {
    setNote("Bringing in everyone your automations have messaged…");
    try {
      const r = await api<{ added: number }>("/api/contacts/sync", {});
      setNote(r.added ? `${r.added} automation conversations added to contacts.` : "Everyone is already in contacts.");
      reload();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Sync failed");
    }
  }

  const clientName = (id: string | null) => (id ? `@${clients.find((c) => c.id === id)?.username ?? "client"}` : "No client");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ClientSelect clients={clients} value={client} onChange={(v) => { setClient(v); setPage(0); }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone or @username" className="h-9 min-w-[240px] flex-1 rounded-lg border border-border bg-white px-3 text-sm" />
        <Ghost onClick={sync}>Sync from automations</Ghost>
        <Ghost onClick={async () => { setNote("Pulling lead form leads from every Page…"); try { const r = await api<{ pages: number; forms: number; added: number }>("/api/leads", {}); setNote(`${r.added} new leads from ${r.forms} lead forms on ${r.pages} Pages. New leads now arrive here instantly.`); reload(); } catch (e) { setNote(e instanceof Error ? e.message : "Lead sync failed"); } }}>Pull lead ad leads</Ghost>
        <Ghost onClick={() => setPanel(panel === "import" ? null : "import")}>Import CSV</Ghost>
        <Yellow onClick={() => setPanel(panel === "add" ? null : "add")}>Add contact</Yellow>
      </div>
      {note && <p className="rounded-xl bg-[#FFFBE3] p-3 text-sm">{note}</p>}
      {panel === "add" && <AddContact clients={clients} defaultClient={client} onDone={() => { setPanel(null); reload(); }} />}
      {panel === "import" && <ImportContacts clients={clients} defaultClient={client} onDone={(n) => { setPanel(null); setNote(`${n} contacts imported.`); reload(); }} />}

      {!data ? <Msg error={error} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat dark label="Contacts" value={data.total.toLocaleString()} />
            <Stat label="Can be emailed" value={data.emailable.toLocaleString()} />
            <Stat label="WhatsApp opted in" value={data.whatsappable.toLocaleString()} />
            <Stat label="Tags" value={data.tags.length} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[["", "Everyone"], ["email", "Email subscribers"], ["whatsapp", "WhatsApp opted in"], ["instagram", "From Instagram"]].map(([id, l]) => (
              <button key={id} type="button" onClick={() => { setChannel(id); setPage(0); }} className="h-7 rounded-full border px-3 text-xs font-semibold" style={channel === id ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { borderColor: "#E6E6E6", background: "#fff" }}>{l}</button>
            ))}
            <span className="mx-1 self-center text-xs text-muted">Tags:</span>
            {data.tags.slice(0, 20).map((t) => (
              <button key={t.name} type="button" onClick={() => { setTag(tag === t.name ? "" : t.name); setPage(0); }} className="h-7 rounded-full px-3 text-xs font-semibold" style={tag === t.name ? { background: "#FFD701" } : { background: "#F5F5F5" }}>{t.name} · {t.count}</button>
            ))}
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-white">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white">
                <tr><th className="px-3 py-2">Person</th><th className="px-3 py-2">Reach them on</th><th className="px-3 py-2">Client</th><th className="px-3 py-2">Tags</th><th className="px-3 py-2">Came from</th><th className="px-3 py-2">Last activity</th></tr>
              </thead>
              <tbody>
                {data.rows.map((c) => (
                  <tr key={c.id} onClick={() => setOpen(c.id)} className="cursor-pointer border-t border-border hover:bg-[#FAFAF7]">
                    <td className="px-3 py-2"><p className="font-semibold">{c.name || c.instagramUsername || c.email || c.phone}</p>{c.instagramUsername && <p className="text-xs text-muted">@{c.instagramUsername}</p>}</td>
                    <td className="px-3 py-2 text-xs">
                      <div className="flex flex-wrap gap-1">
                        {c.instagramUsername && <span className="rounded bg-[#F5F5F5] px-1.5 py-0.5">Instagram</span>}
                        {c.email && <span className="rounded px-1.5 py-0.5" style={{ background: c.emailStatus === "subscribed" ? "#DCFCE7" : "#F5F5F5" }}>{c.emailStatus === "unsubscribed" ? "Email (unsubscribed)" : "Email"}</span>}
                        {c.phone && <span className="rounded px-1.5 py-0.5" style={{ background: c.whatsappOptIn ? "#DCFCE7" : "#F5F5F5" }}>WhatsApp{c.whatsappOptIn ? "" : " (no opt-in)"}</span>}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs">{clientName(c.instagramAccountId)}</td>
                    <td className="max-w-[220px] px-3 py-2 text-xs"><div className="flex flex-wrap gap-1">{c.tags.slice(0, 4).map((t) => <span key={t} className="rounded-full bg-[#FFF8CC] px-2 py-0.5">{t}</span>)}{c.tags.length > 4 && <span className="text-muted">+{c.tags.length - 4}</span>}</div></td>
                    <td className="px-3 py-2 text-xs">{SOURCE[c.source] ?? c.source}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{when(c.lastActivityAt)}</td>
                  </tr>
                ))}
                {data.rows.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted">No contacts yet. Press &quot;Sync from automations&quot; to bring in everyone your comment automations have messaged, or import a spreadsheet.</td></tr>}
              </tbody>
            </table>
          </div>
          {data.total > 50 && (
            <div className="flex items-center justify-end gap-2 text-sm">
              <Ghost disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Ghost>
              <span className="text-muted">{page * 50 + 1} to {Math.min(data.total, (page + 1) * 50)} of {data.total}</span>
              <Ghost disabled={(page + 1) * 50 >= data.total} onClick={() => setPage((p) => p + 1)}>Next</Ghost>
            </div>
          )}
        </>
      )}
      {open && <ContactDrawer id={open} clientName={clientName} onClose={() => { setOpen(null); reload(); }} />}
    </div>
  );
}

function AddContact({ clients, defaultClient, onDone }: { clients: { id: string; username: string; name: string | null }[]; defaultClient: string; onDone: () => void }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", instagramUsername: "", tags: "", instagramAccountId: defaultClient, emailConsent: false, whatsappOptIn: false });
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box className="grid gap-2 sm:grid-cols-3">
      <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="h-9 rounded-lg border border-border px-2 text-sm" />
      <input placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className="h-9 rounded-lg border border-border px-2 text-sm" />
      <input placeholder="Phone / WhatsApp (0803… or +234…)" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className="h-9 rounded-lg border border-border px-2 text-sm" />
      <input placeholder="@instagram" value={f.instagramUsername} onChange={(e) => setF({ ...f, instagramUsername: e.target.value.replace(/^@/, "") })} className="h-9 rounded-lg border border-border px-2 text-sm" />
      <input placeholder="Tags, separated by commas" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} className="h-9 rounded-lg border border-border px-2 text-sm" />
      <ClientSelect clients={clients} value={f.instagramAccountId} onChange={(v) => setF({ ...f, instagramAccountId: v })} all="No client" />
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.emailConsent} onChange={(e) => setF({ ...f, emailConsent: e.target.checked })} /> They agreed to receive emails</label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.whatsappOptIn} onChange={(e) => setF({ ...f, whatsappOptIn: e.target.checked })} /> They agreed to WhatsApp messages</label>
      <div className="flex items-center justify-end gap-2">{err && <span className="text-xs text-red-700">{err}</span>}<Yellow onClick={() => api("/api/contacts", { ...f, tags: f.tags.split(",") }).then(onDone).catch((e) => setErr(e.message))}>Save</Yellow></div>
    </Box>
  );
}

function ImportContacts({ clients, defaultClient, onDone }: { clients: { id: string; username: string; name: string | null }[]; defaultClient: string; onDone: (n: number) => void }) {
  const [client, setClient] = useState(defaultClient);
  const [tags, setTags] = useState("");
  const [consent, setConsent] = useState(false);
  const [consentSource, setConsentSource] = useState("");
  const [wa, setWa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box className="space-y-2 text-sm">
      <p>Columns we read: <code>name</code> (or <code>first_name</code>, <code>last_name</code>), <code>email</code>, <code>phone</code> or <code>whatsapp</code>, <code>instagram</code>, <code>tags</code> (separate several with ;). Existing people are matched by email, phone or Instagram, never duplicated.</p>
      <div className="flex flex-wrap items-center gap-2">
        <ClientSelect clients={clients} value={client} onChange={setClient} all="No client" />
        <input placeholder="Tags for everyone in this file" value={tags} onChange={(e) => setTags(e.target.value)} className="h-9 rounded-lg border border-border px-2" />
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> These people agreed to emails</label>
        {consent && <input placeholder="Where did they agree? e.g. website signup form, event register" value={consentSource} onChange={(e) => setConsentSource(e.target.value)} className="h-9 min-w-[280px] flex-1 rounded-lg border border-border px-2" />}
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} /> These people agreed to WhatsApp</label>
      </div>
      <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setBusy(true); setErr(null);
        try { const r = await api<{ imported: number }>("/api/contacts/import", { csv: await file.text(), instagramAccountId: client, tags: tags.split(","), emailConsent: consent, consentSource, whatsappOptIn: wa }); onDone(r.imported); }
        catch (x) { setErr(x instanceof Error ? x.message : "Import failed"); } finally { setBusy(false); }
      }} />
      {busy && <p className="text-muted">Importing…</p>}
      {err && <p className="text-red-700">{err}</p>}
      <p className="text-xs text-muted">Only tick the consent boxes when people really agreed. Nigeria&apos;s data protection law requires it, and emailing people who never agreed is the fastest way into spam.</p>
    </Box>
  );
}

function ContactDrawer({ id, clientName, onClose }: { id: string; clientName: (id: string | null) => string; onClose: () => void }) {
  const { data, reload } = useLoad<{ contact: Contact; activity: Activity[] }>(`/api/contacts/${id}`);
  const [tagInput, setTagInput] = useState("");
  const [notes, setNotes] = useState<string | null>(null);
  const c = data?.contact;
  const save = (patch: Partial<Contact>) => api(`/api/contacts/${id}`, patch, "PATCH").then(reload);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div className="h-full w-full max-w-md overflow-y-auto bg-white p-5" onClick={(e) => e.stopPropagation()}>
        {!c ? <Msg /> : (
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div><p className="text-lg font-semibold">{c.name || c.instagramUsername || c.email}</p><p className="text-xs text-muted">{clientName(c.instagramAccountId)} · {SOURCE[c.source] ?? c.source} · added {when(c.createdAt)}</p></div>
              <button type="button" onClick={onClose} className="text-xl">×</button>
            </div>
            <div className="grid gap-1 text-sm">
              {c.instagramUsername && <p>Instagram: <a className="underline" href={`https://instagram.com/${c.instagramUsername}`} target="_blank" rel="noreferrer">@{c.instagramUsername}</a></p>}
              <p>Email: {c.email ?? "not known"} {c.email && <span className="text-xs text-muted">({c.emailStatus})</span>}</p>
              <p>Phone: {c.phone ?? "not known"} {c.phone && <a className="ml-1 text-xs underline" href={`https://wa.me/${c.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">open WhatsApp</a>}</p>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={c.whatsappOptIn} onChange={(e) => save({ whatsappOptIn: e.target.checked })} /> Agreed to WhatsApp messages</label>
              {c.email && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={c.emailStatus === "subscribed"} onChange={(e) => save({ emailStatus: e.target.checked ? "subscribed" : "unsubscribed" })} /> Subscribed to emails</label>}
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">Tags</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {c.tags.map((t) => <button key={t} type="button" onClick={() => save({ tags: c.tags.filter((x) => x !== t) })} className="rounded-full bg-[#FFF8CC] px-2 py-0.5 text-xs" title="Remove">{t} ×</button>)}
                <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && tagInput.trim()) { save({ tags: [...c.tags, tagInput.trim()] }); setTagInput(""); } }} placeholder="Add tag, press Enter" className="h-7 rounded border border-border px-2 text-xs" />
              </div>
              <div className="mt-1 flex flex-wrap gap-1">{["hot lead", "warm lead", "cold lead", "customer", "follow up", "VIP"].filter((t) => !c.tags.includes(t)).map((t) => <button key={t} type="button" onClick={() => save({ tags: [...c.tags, t] })} className="rounded-full border border-dashed border-border px-2 py-0.5 text-[11px] text-muted">+ {t}</button>)}</div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">Team notes</p>
              <textarea value={notes ?? c.notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes != null && save({ notes })} rows={3} className="mt-1 w-full rounded-lg border border-border p-2 text-sm" placeholder="What did they ask for? Budget? Best time to call?" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-muted">Everything they have done</p>
              <ol className="mt-2 space-y-2 border-l-2 border-[#F5F5F5] pl-3">
                {data.activity.map((a) => <li key={a.id} className="text-sm"><span className="mr-1">{ICON[a.kind] ?? "•"}</span>{a.summary}<p className="text-[11px] text-muted">{when(a.at)}</p></li>)}
                {data.activity.length === 0 && <li className="text-sm text-muted">Nothing yet.</li>}
              </ol>
            </div>
            <button type="button" className="text-xs text-red-700 underline" onClick={() => { if (window.confirm("Delete this contact and their history? This cannot be undone.")) api(`/api/contacts/${id}`, undefined, "DELETE").then(onClose); }}>Delete contact</button>
          </div>
        )}
      </div>
    </div>
  );
}
