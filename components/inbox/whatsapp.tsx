"use client";

/**
 * WhatsApp: chats for every client number, replies, and template broadcasts
 * to contacts who opted in. Straight from Meta's Cloud API, no middleman fees.
 */

import { useEffect, useRef, useState } from "react";
import { api, Box, ClientSelect, Ghost, Stat, useClients, useLoad, when, Yellow } from "@/components/growth/ui";
import { Ico, Lines, Nobody, Places, short, Who } from "@/components/inbox/parts";
import { useLoad as useFresh } from "@/components/flows/ui";

type Num = { id: string; name: string; handle: string | null; clientName: string; instagramAccountId: string | null; externalId: string };
type Found = { businessName: string; wabaId: string; wabaName: string; phoneNumberId: string; display: string; verifiedName: string; quality?: string };
type Thread = { waId: string; name: string; last: string; at: string; unreadIn: boolean; lastInAt: string | null };
type Message = { id: string; direction: string; text: string; at: string; status: string; error: string | null };
type Template = { name: string; language: string; status: string; category: string; body: string; vars: number };
type Broadcast = { id: string; name: string; templateName: string; status: string; total: number; sent: number; failed: number; createdAt: string; sentAt: string | null; audienceTags: string[] };

const TABS = [["chats", "Chats"], ["broadcasts", "Broadcasts"], ["setup", "Numbers"]] as const;
type Tab = (typeof TABS)[number][0];
const NGN_PER_MARKETING = 84;
const DAY = 86_400_000;

export default function WhatsAppInbox() {
  const { data: numbers, error, reload } = useLoad<Num[]>("/api/whatsapp?view=numbers");
  const [tab, setTab] = useState<Tab>("chats");
  const [num, setNum] = useState("");
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const active = num || numbers?.[0]?.id || "", chosen = numbers?.find((n) => n.id === active);
  const chats = useFresh<Thread[]>(active ? `/api/whatsapp?view=threads&connectionId=${active}` : null);
  useEffect(() => { if (numbers && numbers.length === 0) queueMicrotask(() => setTab("setup")); }, [numbers]);
  const again = useRef(chats.reload);
  useEffect(() => { again.current = chats.reload; });
  useEffect(() => { const t = setInterval(() => { setNow(Date.now()); if (!document.hidden) again.current(); }, 20_000); return () => clearInterval(t); }, []);
  const inTime = (t: Thread) => t.unreadIn && now - Date.parse(t.lastInAt ?? t.at) < DAY;
  const list = (chats.data ?? []).filter((t) => `${t.name} ${t.waId} ${t.last}`.toLowerCase().includes(q.trim().toLowerCase()));
  const groups = ([["Answer these", list.filter(inTime)], ["Earlier", list.filter((t) => !inTime(t))]] as const).filter((g) => g[1].length);
  const top = <header>
    <div className="ib-title"><h1>Inbox</h1><Places here="/whatsapp" /></div>
    {numbers && numbers.length > 0 && <div className="ib-pickrow"><span className="fx-pick ib-client"><span>{chosen?.name}{chosen?.handle ? `, ${chosen.handle}` : ""}</span><select aria-label="WhatsApp number" value={active} onChange={(e) => { setNum(e.target.value); setOpen(""); }}>{numbers.map((n) => <option key={n.id} value={n.id}>{n.name}, {n.handle}</option>)}</select></span></div>}
    <div className="fx-seg ib-seg">{TABS.map(([id, t]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setOpen(""); }}>{t}{id === "chats" && (chats.data ?? []).filter(inTime).length > 0 && <em>{(chats.data ?? []).filter(inTime).length}</em>}</button>)}</div>
    {tab === "chats" && <div className="ib-find"><input className="fx-in" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search chats" /></div>}
  </header>;

  return (
    <div className={`fx ib${open ? " ib-open" : ""}${tab === "chats" ? "" : " ib-wide"}`}>
      <aside className="ib-list">{top}
        {tab === "chats" && <div className="ib-rows">
          {(error || chats.error) && <p className="ib-err">{error || chats.error}</p>}
          {(!numbers || chats.loading) && !chats.data && !error && <div role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="ib-wait"><i /><span><i /><i /></span></div>)}</div>}
          {chats.data && !list.length && <p className="fx-g p-6 text-center">{q ? "Nothing matches that" : "No chats yet. They show here within seconds."}</p>}
          {groups.map(([title, l]) => <section key={title}><h2>{title}<span>{l.length}</span></h2>{l.map((t) => <button key={t.waId} type="button" className={`ib-row${inTime(t) ? " new" : " old"}`} aria-current={open === t.waId ? "true" : undefined} onClick={() => setOpen(t.waId)}><Who name={t.name || t.waId} /><span className="min-w-0 flex-1"><span className="a"><b>{t.name || `+${t.waId}`}</b><time>{short(t.at, now)}</time></span><span className="b"><span>{t.unreadIn ? "" : "You: "}{t.last}</span>{inTime(t) && <i />}</span></span></button>)}</section>)}
        </div>}
      </aside>
      {tab === "chats" ? <section className="ib-chat" aria-label="Conversation">{open ? <Chat key={`${active}:${open}`} connectionId={active} waId={open} name={(chats.data ?? []).find((t) => t.waId === open)?.name ?? ""} now={now} onBack={() => setOpen("")} onSent={chats.reload} /> : <Nobody title="Choose a chat" text={groups[0]?.[0] === "Answer these" ? "Start with the ones under “Answer these”." : "Nobody is waiting for an answer."} />}</section>
        : <div className="ib-page fx-old">{numbers && (tab === "setup" || !active ? <Setup numbers={numbers} onDone={reload} /> : <Broadcasts connectionId={active} />)}</div>}
    </div>
  );
}

function Chat({ connectionId, waId, name, now, onBack, onSent }: { connectionId: string; waId: string; name: string; now: number; onBack: () => void; onSent: () => void }) {
  const { data, error, reload } = useFresh<Message[]>(`/api/whatsapp?view=thread&connectionId=${connectionId}&waId=${waId}`);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const again = useRef(reload);
  useEffect(() => { again.current = reload; });
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) again.current(); }, 10_000); return () => clearInterval(t); }, []);
  const lastId = data?.[data.length - 1]?.id ?? "";
  useEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, [lastId]);
  const lastIn = [...(data ?? [])].reverse().find((m) => m.direction === "in");
  const left = lastIn ? (DAY - (now - Date.parse(lastIn.at))) / 3_600_000 : 0;
  const send = async () => {
    if (busy || !text.trim()) return;
    setBusy(true); setErr("");
    try { await api("/api/whatsapp", { action: "send", connectionId, to: waId, text }); setText(""); reload(); onSent(); } catch (e) { setErr(e instanceof Error ? e.message : "Not sent. Try again."); } finally { setBusy(false); }
  };
  return <>
    <header className="ib-head"><button type="button" className="ib-ico ib-back" aria-label="Back to the list" onClick={onBack}><Ico n="back" /></button><Who name={name || waId} size={42} net="whatsapp" /><div className="min-w-0 flex-1"><b className="block truncate">{name || `+${waId}`}</b><span className="fx-s fx-g">+{waId}</span></div><a className="ib-ico" href={`/contacts?q=${waId.slice(-8)}`} aria-label="Open their contact" title="Open their contact"><Ico n="person" /></a></header>
    <div ref={body} className="ib-body">{error && !data ? <p className="ib-err">{error}</p> : !data ? <div className="ib-load" role="status" aria-label="Loading"><i /><i /><i /></div> : <Lines tone="wa" now={now} items={data.map((m) => ({ id: m.id, text: m.text, mine: m.direction === "out", at: m.at, foot: m.direction === "out" ? [m.status.toLowerCase(), m.error].filter(Boolean).join(", ") : "" }))} />}</div>
    {data && left <= 0 ? <div className="ib-shut"><span><Ico n="clock" size={20} /></span><div><b>24 hours have passed</b><p className="fx-s fx-g">Only an approved template can start this chat again. Use Broadcasts.</p></div></div>
      : <div className="ib-write">{err && <p className="ib-err" role="alert">{err}</p>}<div className="ib-box"><textarea rows={2} value={text} disabled={!data} aria-label="Reply on WhatsApp" placeholder={`Reply to ${name || `+${waId}`}`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer:fine)").matches) { e.preventDefault(); void send(); } }} /><div><span className="fx-sp" />{data && <span className={`left${left < 4 ? " hot" : ""}`}>{left < 1 ? "Under an hour left" : `${Math.round(left)}h left`}</span>}<button type="button" className="fx-btn sm ib-send" disabled={busy || !text.trim()} onClick={() => void send()}>{busy ? "Sending" : "Send"}</button></div></div></div>}
  </>;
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
          {numbers.map((n) => <p key={n.id} className="mt-1 text-sm">{n.name}, {n.handle}{n.clientName && <span className="text-muted">, {n.clientName}</span>}</p>)}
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
              <div className="flex-1"><p className="font-semibold">{f.verifiedName}, {f.display}</p><p className="text-xs text-muted">{f.businessName}, {f.wabaName}{f.quality ? `, quality ${f.quality.toLowerCase()}` : ""}</p></div>
              <ClientSelect clients={clients} value={pick[f.phoneNumberId] ?? ""} onChange={(v) => setPick({ ...pick, [f.phoneNumberId]: v })} all="Which client?" />
              {on ? <span className="text-sm text-green-700">Connected</span> : <Yellow onClick={() => api("/api/whatsapp", { action: "connect", ...f, instagramAccountId: pick[f.phoneNumberId] || null, clientName: clients.find((c) => c.id === pick[f.phoneNumberId])?.username ?? f.verifiedName }).then(onDone).catch((e) => setErr(e.message))}>Connect</Yellow>}
            </div>
          );
        })}
      </Box>
    </div>
  );
}
