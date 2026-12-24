"use client";

/**
 * Email: Mailchimp-style campaigns on free or cheapest sending (Brevo free,
 * Gmail, Zoho, Amazon SES or Resend), with opens, clicks and unsubscribes.
 */

import { useEffect, useMemo, useState } from "react";
import { EMAIL_TEMPLATES } from "@/lib/growth/email-templates";
import { api, Box, ClientSelect, Ghost, Msg, Stat, Tabs, useClients, useLoad, when, Yellow } from "@/components/growth/ui";
import { type Block, renderEmail } from "@/lib/growth/email-render";

type Campaign = { id: string; name: string; subject: string; preheader: string; status: string; instagramAccountId: string | null; senderId: string | null; audienceTags: string[]; blocks: Block[]; total: number; sent: number; failed: number; opens: number; clicks: number; unsubscribes: number; scheduledAt: string | null; sentAt: string | null; createdAt: string };
type Sender = { id: string; label: string; fromName: string; fromEmail: string; provider: string; dailyLimit: number; sentToday: number; sentDay: string };
const TABS = [["campaigns", "Campaigns"], ["templates", "Templates"], ["senders", "Sending setup"], ["forms", "Signup forms"]] as const;
type Tab = (typeof TABS)[number][0];

const STATUS: Record<string, [string, string]> = { DRAFT: ["Draft", "#A1A1AA"], SCHEDULED: ["Scheduled", "#2B4C9B"], SENDING: ["Sending", "#CA8A04"], SENT: ["Sent", "#16A34A"], PAUSED: ["Paused", "#EA580C"], FAILED: ["Failed", "#DC2626"] };
const rate = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "n/a");

export default function EmailPage() {
  const [tab, setTab] = useState<Tab>("campaigns");
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get("tab");
    if (t && TABS.some(([id]) => id === t)) void Promise.resolve().then(() => setTab(t as Tab));
    const id = q.get("id");
    if (id) void Promise.resolve().then(() => setEditing(id));
  }, []);
  return (
    <div className="space-y-4">
      {!editing && <Tabs tabs={TABS} value={tab} onChange={setTab} />}
      {editing ? <Editor id={editing} onBack={() => setEditing(null)} /> : tab === "campaigns" ? <Campaigns onOpen={setEditing} /> : tab === "templates" ? <Templates onOpen={setEditing} /> : tab === "senders" ? <Senders /> : <Forms />}
    </div>
  );
}

const DESIGNS: { id: string; name: string; kind: string; subject: string; preheader: string }[] = [
  { id: "lookbook", name: "Lookbook", kind: "Lifestyle", subject: "The [season] edit is here, {{first_name}}", preheader: "New pieces made for slow mornings." },
  { id: "ritual", name: "Beauty ritual", kind: "Lifestyle", subject: "Your evening ritual, {{first_name}}", preheader: "Three slow steps and a little gift inside." },
  { id: "table", name: "Restaurant table", kind: "Lifestyle", subject: "Pull up a chair this weekend", preheader: "What's on the table from Friday to Sunday." },
  { id: "bento", name: "Magazine bento", kind: "Newsletter", subject: "[Brand] issue [12]: [three big ideas]", preheader: "The stories, numbers and tips that matter this month." },
  { id: "letter", name: "Founder's letter", kind: "Newsletter", subject: "A note from [Name]", preheader: "Something I learned this month." },
  { id: "digest", name: "The weekly digest", kind: "Newsletter", subject: "The Weekly: four things worth knowing", preheader: "Five minutes, four things worth knowing." },
  { id: "newsletter", name: "Editorial newsletter", kind: "Newsletter", subject: "The [month] letter from [Brand]", preheader: "What we learned, what we launched, one thing to use." },
  { id: "sale", name: "Bold sale", kind: "Promotion", subject: "{{first_name}}, [20% off] ends [Sunday]", preheader: "Your code is inside." },
  { id: "invitation", name: "Gala invitation", kind: "Event", subject: "You are invited: [Event name]", preheader: "Reserve your seat. Spaces are limited." },
  { id: "launch", name: "Product launch", kind: "Promotion", subject: "Meet [Product name]", preheader: "[One line on what it does for them]." },
  { id: "welcome", name: "Warm welcome", kind: "Welcome", subject: "Welcome in, {{first_name}}", preheader: "Here is what to expect, and the first step." },
  { id: "greetings", name: "Season's greetings", kind: "Seasonal", subject: "[Season's greetings] from [Brand]", preheader: "A little gift to say thank you." },
];

function Templates({ onOpen }: { onOpen: (id: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [kind, setKind] = useState("All");
  const kinds = ["All", ...Array.from(new Set(DESIGNS.map((d) => d.kind))), "Ready-written"];
  async function start(id: string, name: string, subject: string, preheader: string, blocks: () => Promise<Block[]>) {
    setBusy(id); setErr(null);
    try {
      const b = await blocks();
      const c = await api<Campaign>("/api/email/campaigns", {});
      await api(`/api/email/campaigns/${c.id}`, { name, subject, preheader, senderId: c.senderId, instagramAccountId: c.instagramAccountId, audienceTags: c.audienceTags, blocks: b }, "PATCH");
      onOpen(c.id);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not start from this template."); } finally { setBusy(null); }
  }
  const design = (d: (typeof DESIGNS)[number]) => start(d.id, d.name, d.subject, d.preheader, async () => {
    const html = await fetch(`/email-designs/${d.id}.html`).then((r) => r.text());
    const r = await fetch("/api/email/template", { method: "POST", body: html }).then((x) => x.json());
    if (!r.success) throw new Error(r.error || "Could not load the design.");
    return [r.data as Block];
  });
  return (
    <div className="space-y-4">
      <div><p className="text-lg font-bold">Email templates</p><p className="text-sm text-muted">Pick a design, then change the words in [square brackets] and swap in the client&apos;s own photos. Each one opens as a new draft, so the template stays untouched. You can still upload your own HTML inside any draft.</p></div>
      <div className="flex gap-2 overflow-x-auto pb-1">{kinds.map((k) => <button key={k} type="button" onClick={() => setKind(k)} className={"shrink-0 rounded-full border px-4 py-2 text-sm font-semibold " + (kind === k ? "border-black bg-black text-white" : "border-border bg-white")}>{k}</button>)}</div>
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{err}</p>}
      {kind !== "Ready-written" && <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {DESIGNS.filter((d) => kind === "All" || d.kind === kind).map((d) => (
          <div key={d.id} className="overflow-hidden rounded-2xl border border-border bg-white">
            <div className="aspect-[4/5] overflow-hidden bg-[#F4F2EC]"><img src={`/email-designs/${d.id}.jpg`} alt={`${d.name} email design`} loading="lazy" className="h-full w-full object-cover object-top" /></div>
            <div className="space-y-2 p-3">
              <div><p className="text-sm font-bold">{d.name}</p><p className="text-xs text-muted">{d.kind}</p></div>
              <div className="flex gap-2"><a href={`/email-designs/${d.id}.html`} target="_blank" rel="noopener" className="flex-1 rounded-lg border border-border px-2 py-2 text-center text-xs font-semibold">Preview</a><button type="button" disabled={!!busy} onClick={() => void design(d)} className="flex-[1.4] rounded-lg bg-[#FFD701] px-2 py-2 text-xs font-bold text-black">{busy === d.id ? "Opening…" : "Use this"}</button></div>
            </div>
          </div>
        ))}
      </div>}
      {(kind === "All" || kind === "Ready-written") && <div className="space-y-2">
        <p className="text-sm font-semibold">Ready-written emails <span className="font-normal text-muted">(simple layout, words already written)</span></p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{EMAIL_TEMPLATES.map((t) => <button key={t.id} type="button" disabled={!!busy} onClick={() => void start(t.id, t.name, t.subject, t.preheader, async () => t.blocks.map((b) => ({ ...b })))} className="rounded-xl border border-border bg-white p-4 text-left hover:border-black"><b className="block text-sm">{busy === t.id ? "Opening…" : t.name}</b><span className="text-xs text-muted">{t.use}</span></button>)}</div>
      </div>}
    </div>
  );
}

function Campaigns({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error, reload } = useLoad<Campaign[]>("/api/email/campaigns");
  const clients = useClients();
  if (!data) return <Msg error={error} />;
  const sent = data.filter((c) => c.sent > 0);
  const tot = sent.reduce((a, c) => ({ sent: a.sent + c.sent, opens: a.opens + c.opens, clicks: a.clicks + c.clicks, unsub: a.unsub + c.unsubscribes }), { sent: 0, opens: 0, clicks: 0, unsub: 0 });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat dark label="Emails sent" value={tot.sent.toLocaleString()} />
        <Stat label="Open rate" value={rate(tot.opens, tot.sent)} />
        <Stat label="Click rate" value={rate(tot.clicks, tot.sent)} />
        <Stat label="Unsubscribe rate" value={rate(tot.unsub, tot.sent)} />
      </div>
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold">Campaigns</p>
        <div className="flex-1" />
        <a href="?tab=templates" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold">Start from a template</a>
        <Yellow onClick={() => api<Campaign>("/api/email/campaigns", {}).then((c) => onOpen(c.id))}>New email</Yellow>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border bg-white">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase tracking-wide text-white">
            <tr><th className="px-3 py-2">Email</th><th className="px-3 py-2">Client</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Sent</th><th className="px-3 py-2 text-right">Opened</th><th className="px-3 py-2 text-right">Clicked</th><th className="px-3 py-2 text-right">Unsubscribed</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody>
            {data.map((c) => {
              const [l, col] = STATUS[c.status] ?? [c.status, "#A1A1AA"];
              return (
                <tr key={c.id} className="border-t border-border">
                  <td className="px-3 py-2"><button type="button" onClick={() => onOpen(c.id)} className="text-left font-semibold hover:underline">{c.name}</button><p className="text-xs text-muted">{c.subject || "No subject yet"}</p></td>
                  <td className="px-3 py-2 text-xs">{c.instagramAccountId ? `@${clients.find((x) => x.id === c.instagramAccountId)?.username ?? ""}` : "All"}</td>
                  <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5 text-xs"><span className="h-2 w-2 rounded-full" style={{ background: col }} />{l}{c.status === "SCHEDULED" && c.scheduledAt ? ` · ${when(c.scheduledAt)}` : ""}{c.status === "SENDING" ? ` · ${c.sent} of ${c.total}` : ""}</span></td>
                  <td className="px-3 py-2 text-right">{c.sent.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right">{rate(c.opens, c.sent)}</td>
                  <td className="px-3 py-2 text-right">{rate(c.clicks, c.sent)}</td>
                  <td className="px-3 py-2 text-right">{c.unsubscribes}</td>
                  <td className="px-3 py-2 text-right"><button type="button" className="text-xs underline" onClick={() => api<Campaign>("/api/email/campaigns", { duplicateOf: c.id }).then((n) => onOpen(n.id))}>Duplicate</button></td>
                </tr>
              );
            })}
            {data.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-muted">No emails yet. Set up a sender first (Sending setup), then press New email.</td></tr>}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={reload} className="text-xs underline">Refresh</button>
    </div>
  );
}

const BLANK: Record<Exclude<Block["type"], "html">, Block> = { heading: { type: "heading", text: "New heading" }, text: { type: "text", text: "Write here." }, image: { type: "image", url: "https://", alt: "" }, button: { type: "button", label: "Click here", url: "https://" }, divider: { type: "divider" }, spacer: { type: "spacer" } };

function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, reload } = useLoad<{ campaign: Campaign; audience: number; recent: { email: string; status: string; sentAt: string | null; openedAt: string | null; clickedAt: string | null; error: string | null }[] }>(`/api/email/campaigns/${id}`);
  const { data: senders } = useLoad<Sender[]>("/api/email/senders");
  const { data: tagData } = useLoad<{ tags: { name: string; count: number }[] }>("/api/contacts?page=0");
  const clients = useClients();
  const [c, setC] = useState<Campaign | null>(null);
  const [saved, setSaved] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [testResults, setTestResults] = useState<{ to: string; sent: boolean }[] | null>(null);
  const [schedule, setSchedule] = useState("");

  useEffect(() => {
    if (data?.campaign) void Promise.resolve().then(() => setC((cur) => cur ?? data.campaign));
  }, [data]);
  const draft = c?.status === "DRAFT";
  const sender = senders?.find((s) => s.id === c?.senderId);
  const preview = useMemo(() => (c ? renderEmail({ blocks: c.blocks ?? [], preheader: c.preheader, fromName: sender?.fromName ?? "Your brand", vars: { first_name: "Ada", name: "Ada" }, unsubscribeUrl: "#" }).html : ""), [c, sender]);

  if (!c || !data) return <Msg />;
  const set = (patch: Partial<Campaign>) => { setC({ ...c, ...patch }); setSaved(false); };
  const setBlock = (i: number, patch: Partial<Block>) => set({ blocks: c.blocks.map((b, j) => (j === i ? ({ ...b, ...patch } as Block) : b)) });
  const move = (i: number, d: number) => { const b = [...c.blocks]; const [x] = b.splice(i, 1); b.splice(Math.max(0, Math.min(b.length, i + d)), 0, x); set({ blocks: b }); };
  const save = async () => { await api(`/api/email/campaigns/${id}`, { name: c.name, subject: c.subject, preheader: c.preheader, senderId: c.senderId, instagramAccountId: c.instagramAccountId, audienceTags: c.audienceTags, blocks: c.blocks }, "PATCH"); setSaved(true); reload(); };

  async function send(at?: string) {
    try {
      await save();
      const msg = at ? `Schedule this email for ${new Date(at).toLocaleString("en-NG")}?` : `Send "${c!.subject}" now to ${data!.audience} people?`;
      if (!window.confirm(msg)) return;
      const r = await api<{ total: number }>(`/api/email/campaigns/${id}/send`, at ? { scheduledAt: new Date(at).toISOString() } : {});
      setNote(at ? `Scheduled for ${r.total} people.` : `Sending to ${r.total} people. It goes out in small batches and keeps to your sender's daily limit (${sender?.dailyLimit ?? 300} a day), carrying on tomorrow if needed.`);
      setC(null); reload();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not send");
    }
  }

  async function sendTest() {
    const recipients = testTo.split(/[\s,;]+/).filter(Boolean);
    setTesting(true);
    setTestResults(null);
    setNote(null);
    try {
      await save();
      setTestResults(await api<{ to: string; sent: boolean }[]>(`/api/email/campaigns/${id}/test`, { recipients }));
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not send the test copies.");
    } finally {
      setTesting(false);
    }
  }

  async function importDesign(file: File) {
    if (!/\.html?$/i.test(file.name) || file.size > 250_000) {
      setNote("Choose an .html or .htm file under 250 KB.");
      return;
    }
    if (!window.confirm("Replace the content of this draft with the uploaded HTML design?")) return;
    setImporting(true);
    try {
      const response = await fetch("/api/email/template", { method: "POST", body: await file.text() });
      const result = await response.json();
      if (!result.success) throw new Error(result.error || "Could not import the email HTML.");
      set({ blocks: [result.data] });
      setNote("HTML design loaded. Review the preview, then send a test copy.");
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not import the email HTML.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Ghost onClick={onBack}>← All emails</Ghost>
        <input value={c.name} disabled={!draft} onChange={(e) => set({ name: e.target.value })} className="h-9 min-w-[220px] flex-1 rounded-lg border border-border px-3 text-sm font-semibold" />
        {draft && <Ghost onClick={save} disabled={saved}>{saved ? "Saved" : "Save"}</Ghost>}
        {!draft && <span className="text-sm font-semibold">{STATUS[c.status]?.[0] ?? c.status}</span>}
        {(c.status === "SENDING" || c.status === "SCHEDULED") && <Ghost onClick={() => api(`/api/email/campaigns/${id}`, undefined, "DELETE").then(() => { setC(null); reload(); })}>Pause</Ghost>}
        {c.status === "PAUSED" && <Yellow onClick={() => api(`/api/email/campaigns/${id}/send`, {}).then(() => { setC(null); reload(); })}>Resume</Yellow>}
      </div>
      {note && <p className="rounded-xl bg-[#FFFBE3] p-3 text-sm">{note}</p>}

      {!draft && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat dark label="Sent" value={`${c.sent} of ${c.total}`} /><Stat label="Opened" value={`${c.opens} · ${rate(c.opens, c.sent)}`} /><Stat label="Clicked" value={`${c.clicks} · ${rate(c.clicks, c.sent)}`} /><Stat label="Unsubscribed" value={c.unsubscribes} /><Stat label="Failed" value={c.failed} />
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[1fr_420px]">
        <div className="space-y-3">
          <Box className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-semibold">From<select disabled={!draft} value={c.senderId ?? ""} onChange={(e) => set({ senderId: e.target.value || null })} className="mt-1 h-9 w-full rounded-lg border border-border px-2 text-sm font-normal"><option value="">Choose a sender…</option>{senders?.map((s) => <option key={s.id} value={s.id}>{s.fromName} &lt;{s.fromEmail}&gt;</option>)}</select></label>
            <label className="text-xs font-semibold">Client list<ClientSelect clients={clients} value={c.instagramAccountId ?? ""} onChange={(v) => set({ instagramAccountId: v || null })} all="All contacts" /></label>
            <label className="text-xs font-semibold sm:col-span-2">Subject line<input disabled={!draft} value={c.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="e.g. {{first_name}}, your December offer is here" className="mt-1 h-9 w-full rounded-lg border border-border px-2 text-sm font-normal" /></label>
            <label className="text-xs font-semibold sm:col-span-2">Preview text (shows next to the subject in the inbox)<input disabled={!draft} value={c.preheader} onChange={(e) => set({ preheader: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-border px-2 text-sm font-normal" /></label>
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold">Who gets it: subscribed contacts{c.audienceTags.length ? " with any of these tags" : ""} <span className="font-normal text-muted">({data.audience} people right now{saved ? "" : ", save to update"})</span></p>
              <div className="mt-1 flex flex-wrap gap-1">{tagData?.tags.map((t) => { const on = c.audienceTags.includes(t.name); return <button key={t.name} type="button" disabled={!draft} onClick={() => set({ audienceTags: on ? c.audienceTags.filter((x) => x !== t.name) : [...c.audienceTags, t.name] })} className="rounded-full px-2.5 py-1 text-xs" style={{ background: on ? "#FFD701" : "#F4F2EC" }}>{t.name}</button>; })}{!tagData?.tags.length && <span className="text-xs text-muted">No tags yet. Everyone subscribed in the client list gets it.</span>}</div>
            </div>
          </Box>

          <Box className="space-y-2">
            <p className="text-sm font-semibold">Content</p>
            {draft && <div className="rounded-xl border border-border bg-[#FFF8D6] p-3">
              <p className="text-xs font-semibold">Start from a ready-made email</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">{EMAIL_TEMPLATES.map((t) => <button key={t.id} type="button" className="rounded-lg border border-border bg-white p-3 text-left text-xs hover:border-black" onClick={() => { if (c.blocks.length && !window.confirm(`Replace this draft with the "${t.name}" template?`)) return; set({ subject: t.subject, preheader: t.preheader, blocks: t.blocks.map((b) => ({ ...b })) }); setNote(`"${t.name}" loaded. Change every part in [square brackets], then send yourself a test.`); }}><b className="block text-sm">{t.name}</b><span className="text-muted">{t.use}</span></button>)}</div>
            </div>}
            {draft && <label className="grid gap-1 rounded-xl border border-border bg-[#F4F2EC] p-3 text-xs font-semibold">Upload an HTML design
              <input className="w-full font-normal" type="file" accept=".html,.htm,text/html" disabled={importing} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void importDesign(file); }} />
              <span className="font-normal text-muted">Use an email template with inline styles and HTTPS image links. The upload replaces this draft’s content.</span>
            </label>}
            <p className="text-xs text-muted">Use {"{{first_name}}"} to greet people by name, **double stars** for bold and [text](https://link) for links.</p>
            {c.blocks.map((b, i) => (
              <div key={i} className="rounded-xl border border-border p-2">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase text-muted">{b.type}<span className="flex-1" />{draft && <><button type="button" onClick={() => move(i, -1)}>↑</button><button type="button" onClick={() => move(i, 1)}>↓</button><button type="button" onClick={() => set({ blocks: c.blocks.filter((_, j) => j !== i) })} className="text-red-700">Remove</button></>}</div>
                {(b.type === "heading" || b.type === "text") && <textarea disabled={!draft} value={b.text} rows={b.type === "text" ? 4 : 1} onChange={(e) => setBlock(i, { text: e.target.value })} className="w-full rounded border border-border p-2 text-sm" />}
                {b.type === "button" && <div className="flex gap-2"><input disabled={!draft} value={b.label} onChange={(e) => setBlock(i, { label: e.target.value })} className="h-8 flex-1 rounded border border-border px-2 text-sm" /><input disabled={!draft} value={b.url} onChange={(e) => setBlock(i, { url: e.target.value })} className="h-8 flex-1 rounded border border-border px-2 text-sm" /></div>}
                {b.type === "image" && <div className="grid gap-1"><input disabled={!draft} value={b.url} onChange={(e) => setBlock(i, { url: e.target.value })} placeholder="Image link (https://…)" className="h-8 rounded border border-border px-2 text-sm" /><input disabled={!draft} value={b.link ?? ""} onChange={(e) => setBlock(i, { link: e.target.value })} placeholder="Opens this link when tapped (optional)" className="h-8 rounded border border-border px-2 text-sm" /></div>}
                {b.type === "html" && <p className="text-xs text-muted">Imported design. Review it in the email preview or upload a replacement.</p>}
              </div>
            ))}
            {draft && <div className="flex flex-wrap gap-1">{(Object.keys(BLANK) as (keyof typeof BLANK)[]).map((t) => <Ghost key={t} className="h-8 text-xs" onClick={() => set({ blocks: [...c.blocks, { ...BLANK[t] }] })}>+ {t}</Ghost>)}</div>}
          </Box>

          {draft && (
            <>
              <Box className="space-y-2">
                <p className="text-sm font-semibold">Send test copies</p>
                <label className="grid gap-1 text-xs font-semibold">Tester email addresses
                  <textarea value={testTo} onChange={(e) => setTestTo(e.target.value)} rows={2} placeholder="name@example.com, another@example.com" className="w-full rounded-lg border border-border px-2 py-2 text-sm font-normal" />
                </label>
                <p className="text-xs text-muted">Add up to five addresses, separated by commas or new lines. Test copies only go to these addresses.</p>
                <Ghost onClick={sendTest} disabled={!testTo.trim() || testing}>{testing ? "Sending tests…" : "Send test copies"}</Ghost>
                {testResults && <ul aria-live="polite" className="space-y-1 break-all text-xs">{testResults.map(({ to, sent }) => <li key={to}>{to} · {sent ? "Accepted by sender" : "Could not send"}</li>)}</ul>}
              </Box>
              <Box className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-semibold">Schedule time<input type="datetime-local" value={schedule} onChange={(e) => setSchedule(e.target.value)} className="min-h-9 min-w-0 rounded-lg border border-border px-2 text-sm font-normal" /></label>
                <Ghost disabled={!schedule} onClick={() => send(schedule)}>Schedule</Ghost>
                <Yellow onClick={() => send()}>Send now</Yellow>
              </Box>
            </>
          )}

          {!draft && data.recent.length > 0 && (
            <Box>
              <p className="text-sm font-semibold">Who engaged</p>
              <table className="mt-2 w-full text-sm"><tbody>{data.recent.map((r) => <tr key={r.email} className="border-t border-border"><td className="py-1.5">{r.email}</td><td className="text-xs">{r.clickedAt ? "🔗 Clicked" : r.openedAt ? "👀 Opened" : r.status === "SENT" ? "Delivered" : r.status === "FAILED" ? `Failed: ${r.error ?? ""}` : r.status.toLowerCase()}</td><td className="text-right text-xs text-muted">{when(r.clickedAt ?? r.openedAt ?? r.sentAt)}</td></tr>)}</tbody></table>
            </Box>
          )}
        </div>
        <div className="lg:sticky lg:top-4 lg:self-start">
          <p className="mb-1 text-xs font-semibold text-muted">Live preview</p>
          <iframe title="Email preview" sandbox="" srcDoc={preview} className="h-[640px] w-full rounded-2xl border border-border bg-white" />
          <p className="mt-1 text-[11px] text-muted">Opens are a guide only: Apple Mail opens some emails automatically. Clicks are the honest number.</p>
        </div>
      </div>
    </div>
  );
}

const PRESETS = [
  ["brevo", "Brevo (free: 300 a day)", "Create a free account at brevo.com, verify your domain under Senders, then copy the SMTP login and key from SMTP and API."],
  ["gmail", "Gmail / Google Workspace (free: about 500 a day)", "Use an app password from myaccount.google.com/apppasswords. Best for small lists only."],
  ["zoho", "Zoho Mail (free plan)", "Use your Zoho address and an app-specific password."],
  ["mailjet", "Mailjet (free: 200 a day)", "Create a free account at mailjet.com, verify your domain, then use the API key as username and the secret key as password."],
  ["ses", "Amazon SES (cheapest at scale: $0.10 per 1,000)", "Create SMTP credentials in the SES console. Needs an AWS account and production access."],
  ["resend", "Resend (free: 100 a day)", "Paste an API key from resend.com/api-keys."],
  ["custom", "Other SMTP server", "Any provider's SMTP host, port, username and password."],
] as const;

const POOL_TIP = "Tip: add several free senders that use the same from address (for example a Brevo, a Mailjet and a Resend account all sending as hello@yourdomain.com). When one reaches its daily limit, the next carries on, so a big list still goes out today.";

function Senders() {
  const { data, error, reload } = useLoad<Sender[]>("/api/email/senders");
  const clients = useClients();
  const [f, setF] = useState({ preset: "brevo", host: "", port: "", username: "", password: "", fromName: "", fromEmail: "", replyTo: "", label: "", dailyLimit: "", instagramAccountId: "", test: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const preset = PRESETS.find((p) => p[0] === f.preset)!;
  const [day] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 10));
  const inp = "h-9 rounded-lg border border-border px-2 text-sm";
  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-border bg-[#FFF8D6] p-3 text-xs">{POOL_TIP}</p>
      <Box>
        <p className="text-sm font-semibold">Cheapest way to send</p>
        <p className="mt-1 text-sm text-muted">Start every client on a free Brevo account: 300 emails a day each, and the tool spreads bigger lists over several days by itself. When a client grows past that, switch them to Amazon SES at about ₦160 per 1,000 emails. Each client sends from their own domain, so their reputation stays theirs.</p>
      </Box>
      {data && data.length > 0 && (() => {
        // Senders sharing a from address work as one pool: when one reaches its
        // daily limit the next carries on, and the rest goes out the next day.
        const pools = new Map<string, number>();
        for (const s of data) pools.set(s.fromEmail.toLowerCase(), (pools.get(s.fromEmail.toLowerCase()) ?? 0) + s.dailyLimit);
        const days = (n: number, per: number) => { const d = Math.ceil(n / Math.max(1, per)); return d <= 1 ? "today" : `${d} days`; };
        return (
          <Box className="space-y-1">
            <p className="text-sm font-semibold">Daily sending capacity</p>
            {[...pools].map(([from, per]) => (
              <p key={from} className="text-sm">{from}: <b>{per.toLocaleString("en-NG")} emails a day</b> across its senders. A list of 1,000 finishes {days(1000, per)}; 10,000 takes {days(10000, per)}. Add more free senders with this same from address to go faster.</p>
            ))}
          </Box>
        );
      })()}
      {!data ? <Msg error={error} /> : data.map((s) => (
        <Box key={s.id} className="flex flex-wrap items-center gap-3">
          <div className="flex-1"><p className="font-semibold">{s.fromName} &lt;{s.fromEmail}&gt;</p><p className="text-xs text-muted">{s.label} · {s.provider === "resend" ? "Resend" : "SMTP"} · {s.sentDay === day ? s.sentToday : 0} of {s.dailyLimit} sent today</p></div>
          <button type="button" className="text-xs underline" onClick={async () => { const to = window.prompt("Send a test email to which address?"); if (!to) return; const r = await fetch("/api/email/senders", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, test: to }) }).then((x) => x.json()).catch(() => null); window.alert(r?.success ? `Test sent to ${to}. Check that inbox (and spam).` : (r?.error ?? "The test could not be sent.")); }}>Send test</button>
          <button type="button" className="text-xs text-red-700 underline" onClick={() => window.confirm("Remove this sender?") && api(`/api/email/senders?id=${s.id}`, undefined, "DELETE").then(reload)}>Remove</button>
        </Box>
      ))}
      <Box className="space-y-2">
        <p className="text-sm font-semibold">Add a sender</p>
        <select value={f.preset} onChange={(e) => setF({ ...f, preset: e.target.value })} className={inp}>{PRESETS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
        <p className="text-xs text-muted">{preset[2]}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(f.preset === "custom" || f.preset === "ses") && <input className={inp} placeholder={f.preset === "ses" ? "SES SMTP host (e.g. email-smtp.eu-west-1.amazonaws.com)" : "SMTP host"} value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} />}
          {f.preset === "custom" && <input className={inp} placeholder="Port (587 or 465)" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} />}
          {f.preset !== "resend" && <input className={inp} placeholder="SMTP username / login" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />}
          <input className={inp} type="password" autoComplete="new-password" placeholder={f.preset === "resend" ? "Resend API key" : "SMTP password or key"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <input className={inp} placeholder="From name (e.g. Lumi Business)" value={f.fromName} onChange={(e) => setF({ ...f, fromName: e.target.value })} />
          <input className={inp} placeholder="From email (on a verified domain)" value={f.fromEmail} onChange={(e) => setF({ ...f, fromEmail: e.target.value })} />
          <input className={inp} placeholder="Reply-to (optional)" value={f.replyTo} onChange={(e) => setF({ ...f, replyTo: e.target.value })} />
          <input className={inp} placeholder="Daily limit (leave empty for the plan's limit)" value={f.dailyLimit} onChange={(e) => setF({ ...f, dailyLimit: e.target.value })} />
          <ClientSelect clients={clients} value={f.instagramAccountId} onChange={(v) => setF({ ...f, instagramAccountId: v })} all="For any client" />
          <input className={inp} placeholder="Send a test to (your email)" value={f.test} onChange={(e) => setF({ ...f, test: e.target.value })} />
        </div>
        <div className="flex items-center gap-2">
          <Yellow disabled={busy} onClick={async () => { setBusy(true); setMsg(null); try { await api("/api/email/senders", f); setMsg("Sender saved."); setF({ ...f, password: "", username: "" }); reload(); } catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }}>{busy ? "Checking…" : "Save sender"}</Yellow>
          {msg && <span className="text-sm">{msg}</span>}
        </div>
        <p className="text-xs text-muted">Passwords and keys are stored encrypted and never shown again. Before the first campaign, add the SPF and DKIM records your provider gives you to the client&apos;s domain, so emails land in the inbox, not spam.</p>
      </Box>
    </div>
  );
}

function Forms() {
  const clients = useClients();
  const [copied, setCopied] = useState<string | null>(null);
  const base = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <div className="space-y-3">
      <Box><p className="text-sm font-semibold">Grow every client&apos;s list for free</p><p className="mt-1 text-sm text-muted">Each client has a signup page. Put it in their bio, stories, comment-to-DM links and WhatsApp status. Everyone who joins becomes a contact with email consent (and WhatsApp consent if they tick it). Add <code>?tag=december-promo</code> to the link to tag people by campaign.</p></Box>
      {clients.map((c) => {
        const url = `${base}/join/${c.id}`;
        return (
          <Box key={c.id} className="flex flex-wrap items-center gap-2">
            <p className="w-48 font-semibold">@{c.username}</p>
            <code className="flex-1 truncate rounded bg-[#F4F2EC] px-2 py-1 text-xs">{url}</code>
            <Ghost onClick={() => { void navigator.clipboard.writeText(url); setCopied(c.id); }}>{copied === c.id ? "Copied" : "Copy link"}</Ghost>
            <a href={url} target="_blank" rel="noreferrer" className="text-xs underline">Open</a>
          </Box>
        );
      })}
    </div>
  );
}
