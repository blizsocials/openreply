"use client";

/**
 * WhatsApp: chats for every client number, replies, and template broadcasts
 * to contacts who opted in. Straight from Meta's Cloud API, no middleman fees.
 */

import { useEffect, useRef, useState } from "react";
import { api, Box, ClientSelect, Ghost, Msg, Stat, Tabs, useClients, useLoad, when, Yellow } from "@/components/growth/ui";

type Num = { id: string; name: string; handle: string | null; clientName: string; instagramAccountId: string | null; externalId: string };
type Found = { businessName: string; wabaId: string; wabaName: string; phoneNumberId: string; display: string; verifiedName: string; quality?: string };
type Thread = { waId: string; name: string; last: string; at: string; unreadIn: boolean; lastInAt: string | null };
type Message = { id: string; direction: string; text: string; at: string; status: string; error: string | null };
type Template = { name: string; language: string; status: string; category: string; body: string; vars: number };
type Broadcast = { id: string; name: string; templateName: string; status: string; total: number; sent: number; failed: number; createdAt: string; sentAt: string | null; audienceTags: string[] };

const TABS = [["chats", "Chats"], ["broadcasts", "Broadcasts"], ["setup", "Numbers and setup"]] as const;
type Tab = (typeof TABS)[number][0];
const NGN_PER_MARKETING = 84;

export default function WhatsAppPage() {
  const { data: numbers, reload } = useLoad<Num[]>("/api/whatsapp?view=numbers");
  const [tab, setTab] = useState<Tab>("chats");
  const [num, setNum] = useState("");
  const active = num || numbers?.[0]?.id || "";
  useEffect(() => {
    if (numbers && numbers.length === 0) void Promise.resolve().then(() => setTab("setup"));
  }, [numbers]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {numbers && numbers.length > 0 && (
          <select value={active} onChange={(e) => setNum(e.target.value)} className="h-9 rounded-lg border border-border bg-white px-3 text-sm font-semibold">
            {numbers.map((n) => <option key={n.id} value={n.id}>{n.name} · {n.handle}{n.clientName ? ` · ${n.clientName}` : ""}</option>)}
          </select>
        )}
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
      </div>
      {!numbers ? <Msg /> : tab === "setup" || !active ? <Setup numbers={numbers} onDone={reload} /> : tab === "chats" ? <Chats connectionId={active} /> : <Broadcasts connectionId={active} />}
    </div>
  );
}

function Chats({ connectionId }: { connectionId: string }) {
  const { data: threads, reload } = useLoad<Thread[]>(`/api/whatsapp?view=threads&connectionId=${connectionId}`);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(reload, 20000);
    return () => clearInterval(t);
  }, [reload]);
  if (!threads) return <Msg />;
  return (
    <div className="grid h-[calc(100dvh-13rem)] min-h-[460px] gap-3 md:grid-cols-[320px_1fr]">
      <div className={`overflow-y-auto rounded-2xl border border-border bg-white ${open ? "hidden md:block" : ""}`}>
        {threads.length === 0 && <p className="p-4 text-sm text-muted">No chats yet. When someone messages this WhatsApp number, it shows here within seconds.</p>}
        {threads.map((t) => (
          <button key={t.waId} type="button" onClick={() => setOpen(t.waId)} className="block w-full border-b border-border p-3 text-left hover:bg-[#FAFAF7]" style={open === t.waId ? { background: "#FFFBE3" } : undefined}>
            <div className="flex justify-between gap-2"><p className="truncate font-semibold">{t.name || `+${t.waId}`}</p><span className="shrink-0 text-[11px] text-muted">{when(t.at)}</span></div>
            <p className="truncate text-xs text-muted">{t.unreadIn ? "● " : "You: "}{t.last}</p>
          </button>
        ))}
      </div>
      {open ? <Thread connectionId={connectionId} waId={open} name={threads.find((t) => t.waId === open)?.name ?? ""} onBack={() => setOpen(null)} onSent={reload} /> : <div className="hidden items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted md:flex">Choose a chat</div>}
    </div>
  );
}

function Thread({ connectionId, waId, name, onBack, onSent }: { connectionId: string; waId: string; name: string; onBack: () => void; onSent: () => void }) {
  const { data, reload } = useLoad<Message[]>(`/api/whatsapp?view=thread&connectionId=${connectionId}&waId=${waId}`);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView();
    const t = setInterval(reload, 10000);
    return () => clearInterval(t);
  }, [data, reload]);
  const lastIn = [...(data ?? [])].reverse().find((m) => m.direction === "in");
  const open = lastIn && now - new Date(lastIn.at).getTime() < 24 * 3600 * 1000;
  return (
    <div className="flex min-h-0 flex-col rounded-2xl border border-border bg-[#EFEAE2]">
      <div className="flex items-center gap-2 rounded-t-2xl bg-white p-3">
        <button type="button" onClick={onBack} className="md:hidden">←</button>
        <div className="flex-1"><p className="font-semibold">{name || `+${waId}`}</p><p className="text-[11px] text-muted">+{waId} · {open ? "Reply window open (24 hours from their last message)" : "Window closed: only a template can start the chat again"}</p></div>
        <a href={`/contacts?q=${waId.slice(-8)}`} className="text-xs underline">Contact</a>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {data?.map((m) => (
          <div key={m.id} className={`max-w-[78%] rounded-xl px-3 py-2 text-sm shadow-sm ${m.direction === "out" ? "ml-auto bg-[#D9FDD3]" : "bg-white"}`}>
            <p className="whitespace-pre-wrap">{m.text}</p>
            <p className="mt-0.5 text-right text-[10px] text-muted">{when(m.at)}{m.direction === "out" ? ` · ${m.status}` : ""}{m.error ? ` · ${m.error}` : ""}</p>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="flex gap-2 rounded-b-2xl bg-white p-2">
        <textarea value={text} disabled={!open} onChange={(e) => setText(e.target.value)} rows={2} placeholder={open ? "Type a reply" : "The 24-hour window has closed. Send a template from Broadcasts."} className="flex-1 rounded-lg border border-border p-2 text-sm" />
        <Yellow disabled={!open || !text.trim()} onClick={() => api("/api/whatsapp", { action: "send", connectionId, to: waId, text }).then(() => { setText(""); setErr(null); reload(); onSent(); }).catch((e) => setErr(e.message))}>Send</Yellow>
      </div>
      {err && <p className="bg-red-50 p-2 text-xs text-red-700">{err}</p>}
    </div>
  );
}

function Broadcasts({ connectionId }: { connectionId: string }) {
  const { data: list, reload } = useLoad<Broadcast[]>("/api/whatsapp?view=broadcasts");
  const { data: templates, error: tErr } = useLoad<Template[]>(`/api/whatsapp?view=templates&connectionId=${connectionId}`);
  const { data: tagData } = useLoad<{ tags: { name: string; count: number }[]; whatsappable: number }>("/api/contacts?page=0");
  const [tpl, setTpl] = useState("");
  const [vars, setVars] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const t = templates?.find((x) => `${x.name}|${x.language}` === tpl);
  const approved = templates?.filter((x) => x.status === "APPROVED") ?? [];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat dark label="Opted in to WhatsApp" value={tagData?.whatsappable ?? "…"} />
        <Stat label="Approved templates" value={approved.length} />
        <Stat label="Broadcasts sent" value={list?.filter((b) => b.status === "SENT").length ?? 0} />
        <Stat label="Cost per marketing message" value={`≈ ₦${NGN_PER_MARKETING}`} />
      </div>
      <Box className="space-y-2">
        <p className="text-sm font-semibold">New broadcast</p>
        <p className="text-xs text-muted">WhatsApp only allows broadcasts with templates Meta has approved, and only to people who agreed to hear from you. Create templates in WhatsApp Manager (business.facebook.com, WhatsApp Manager, Message templates). Approval usually takes minutes.</p>
        {tErr && <p className="text-xs text-red-700">{tErr}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Broadcast name (e.g. December promo)" className="h-9 rounded-lg border border-border px-2 text-sm" />
          <select value={tpl} onChange={(e) => { setTpl(e.target.value); const x = templates?.find((y) => `${y.name}|${y.language}` === e.target.value); setVars(Array(x?.vars ?? 0).fill("")); }} className="h-9 rounded-lg border border-border px-2 text-sm">
            <option value="">Choose an approved template…</option>
            {approved.map((x) => <option key={`${x.name}|${x.language}`} value={`${x.name}|${x.language}`}>{x.name} ({x.language}, {x.category.toLowerCase()})</option>)}
          </select>
        </div>
        {t && (
          <div className="rounded-xl bg-[#D9FDD3] p-3 text-sm">
            <p className="whitespace-pre-wrap">{t.body.replace(/\{\{(\d+)\}\}/g, (_, i) => vars[Number(i) - 1] || `{{${i}}}`)}</p>
          </div>
        )}
        {vars.map((v, i) => <input key={i} value={v} onChange={(e) => setVars(vars.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Value for {{${i + 1}}} (use {{first_name}} for each person's name)`} className="h-9 w-full rounded-lg border border-border px-2 text-sm" />)}
        <div className="flex flex-wrap gap-1"><span className="self-center text-xs text-muted">Send to opted-in contacts tagged:</span>{tagData?.tags.map((x) => <button key={x.name} type="button" onClick={() => setTags(tags.includes(x.name) ? tags.filter((y) => y !== x.name) : [...tags, x.name])} className="rounded-full px-2.5 py-1 text-xs" style={{ background: tags.includes(x.name) ? "#FFD701" : "#F4F2EC" }}>{x.name}</button>)}<span className="self-center text-xs text-muted">{tags.length ? "" : "(none picked: everyone opted in)"}</span></div>
        <div className="flex items-center gap-2">
          <Yellow disabled={!t} onClick={async () => {
            try {
              const b = await api<Broadcast>("/api/whatsapp", { action: "broadcast", connectionId, name, templateName: t!.name, language: t!.language, variables: vars, audienceTags: tags });
              const s = await api<{ total: number }>("/api/whatsapp", { action: "start", id: b.id });
              setNote(`Sending to ${s.total} people, 40 a minute. Estimated Meta charge: about ₦${(s.total * NGN_PER_MARKETING).toLocaleString()} if it is a marketing template.`);
              reload();
            } catch (e) { setNote(e instanceof Error ? e.message : "Failed"); }
          }}>Send broadcast</Yellow>
          {note && <span className="text-sm">{note}</span>}
        </div>
      </Box>
      <div className="overflow-x-auto rounded-2xl border border-border bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-[#0E0E0E] text-left text-[11px] uppercase text-white"><tr><th className="px-3 py-2">Broadcast</th><th className="px-3 py-2">Template</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Sent</th><th className="px-3 py-2 text-right">Failed</th><th className="px-3 py-2">When</th><th /></tr></thead>
          <tbody>
            {list?.map((b) => (
              <tr key={b.id} className="border-t border-border">
                <td className="px-3 py-2 font-medium">{b.name}</td><td className="px-3 py-2 text-xs">{b.templateName}</td><td className="px-3 py-2 text-xs">{b.status.toLowerCase()}</td>
                <td className="px-3 py-2 text-right">{b.sent} of {b.total}</td><td className="px-3 py-2 text-right">{b.failed}</td><td className="px-3 py-2 text-xs text-muted">{when(b.sentAt ?? b.createdAt)}</td>
                <td className="px-3 py-2">{b.status === "SENDING" && <button type="button" className="text-xs underline" onClick={() => api("/api/whatsapp", { action: "pause", id: b.id }).then(reload)}>Pause</button>}{b.status === "PAUSED" && <button type="button" className="text-xs underline" onClick={() => api("/api/whatsapp", { action: "start", id: b.id }).then(reload)}>Resume</button>}</td>
              </tr>
            ))}
            {!list?.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted">No broadcasts yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Setup({ numbers, onDone }: { numbers: Num[]; onDone: () => void }) {
  const clients = useClients();
  const [found, setFound] = useState<Found[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Record<string, string>>({});
  return (
    <div className="space-y-3">
      <Box>
        <p className="text-sm font-semibold">How WhatsApp works here, and what it costs</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Uses Meta&apos;s own WhatsApp Cloud API, so there is no monthly platform fee like ManyChat, Wati or Interakt.</li>
          <li>Replying to customers within 24 hours of their message: first 1,000 a month per number are free.</li>
          <li>Broadcasts use approved templates. Meta bills about ₦84 per marketing message to a Nigerian number, paid with a card in WhatsApp Manager. Utility messages (order updates) are much cheaper.</li>
          <li>Each client needs a WhatsApp Business account in their Business Manager, with a number that is not already on the WhatsApp app (or moved from it).</li>
        </ul>
      </Box>
      {numbers.length > 0 && (
        <Box>
          <p className="text-sm font-semibold">Connected numbers</p>
          {numbers.map((n) => <p key={n.id} className="mt-1 text-sm">{n.name} · {n.handle} {n.clientName && <span className="text-muted">· {n.clientName}</span>}</p>)}
        </Box>
      )}
      <Box className="space-y-2">
        <p className="text-sm font-semibold">Connect a WhatsApp number</p>
        <p className="text-xs text-muted">We look through the businesses your Facebook login manages and list every WhatsApp number. If none show, reconnect Facebook (Ads, Connect Facebook) and tick the WhatsApp accounts on the permission screen.</p>
        <Ghost disabled={busy} onClick={async () => { setBusy(true); setErr(null); try { setFound(await api<Found[]>("/api/whatsapp?view=discover")); } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }}>{busy ? "Looking…" : "Find my WhatsApp numbers"}</Ghost>
        {err && <p className="text-sm text-red-700">{err}</p>}
        {found?.length === 0 && <p className="text-sm text-muted">No WhatsApp numbers found yet. Add one in Business Manager, WhatsApp accounts, then try again.</p>}
        {found?.map((f) => {
          const on = numbers.some((n) => n.externalId === f.phoneNumberId);
          return (
            <div key={f.phoneNumberId} className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-2">
              <div className="flex-1"><p className="font-semibold">{f.verifiedName} · {f.display}</p><p className="text-xs text-muted">{f.businessName} · {f.wabaName}{f.quality ? ` · quality ${f.quality.toLowerCase()}` : ""}</p></div>
              <ClientSelect clients={clients} value={pick[f.phoneNumberId] ?? ""} onChange={(v) => setPick({ ...pick, [f.phoneNumberId]: v })} all="Which client?" />
              {on ? <span className="text-sm text-green-700">Connected</span> : <Yellow onClick={() => api("/api/whatsapp", { action: "connect", ...f, instagramAccountId: pick[f.phoneNumberId] || null, clientName: clients.find((c) => c.id === pick[f.phoneNumberId])?.username ?? f.verifiedName }).then(onDone).catch((e) => setErr(e.message))}>Connect</Yellow>}
            </div>
          );
        })}
      </Box>
    </div>
  );
}
