"use client";

/**
 * WhatsApp: chats for every client number, replies, and template broadcasts
 * to contacts who opted in. Straight from Meta's Cloud API, no middleman fees.
 */

import { useEffect, useRef, useState } from "react";
import { api, Box, ClientSelect, Ghost, Stat, useClients, useLoad, when, Yellow } from "@/components/growth/ui";
import { Ico, Lines, Nobody, Places, short, Who } from "@/components/inbox/parts";
import { useLoad as useFresh } from "@/components/flows/ui";
import { About, Lead, type Known } from "@/components/inbox/side";
import { HEATS, rank, firstName, LABELS, savedLead, type Msg, type Thread as Shared } from "@/components/inbox/types";
import { Actions, Composer, NextUp, Tags, useWork } from "@/components/inbox/work";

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

type Filter = "all" | "priority" | "follow" | "mine" | `label:${string}`;
const SHOW: Record<string, string> = { all: "All", mine: "Mine", priority: "Priority", follow: "Follow up" };

export default function WhatsAppInbox() {
  const { data: numbers, error, reload } = useLoad<Num[]>("/api/whatsapp?view=numbers");
  const [tab, setTab] = useState<Tab>("chats");
  const [num, setNum] = useState("");
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const work = useWork(setToast);
  const active = num || numbers?.[0]?.id || "", chosen = numbers?.find((n) => n.id === active);
  const chats = useFresh<Thread[]>(active ? `/api/whatsapp?view=threads&connectionId=${active}` : null);
  useEffect(() => { if (numbers && numbers.length === 0) queueMicrotask(() => setTab("setup")); }, [numbers]);
  const again = useRef<() => void>(() => undefined);
  useEffect(() => { again.current = () => { chats.reload(); void work.refresh(); }; });
  useEffect(() => { const t = setInterval(() => { setNow(Date.now()); if (!document.hidden) again.current(); }, 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4500); return () => clearTimeout(t); }, [toast]);

  const keyOf = (t: Thread) => `wa:${active}:${t.waId}`, nameOf = (t: Thread) => t.name || `+${t.waId}`, lastIn = (t: Thread) => t.lastInAt ?? t.at;
  const inTime = (t: Thread) => !!t.lastInAt && now - Date.parse(t.lastInAt) < DAY;
  const back = (t: Thread) => work.back(keyOf(t), now);
  const toAnswer = (t: Thread) => t.unreadIn && inTime(t) && !work.done(keyOf(t), t.at) && !work.snoozed(keyOf(t), now);
  const need = (t: Thread) => back(t) || toAnswer(t), star = (t: Thread) => rank(work.states[keyOf(t)], (DAY - (now - Date.parse(lastIn(t)))) / 3_600_000);
  const shows = (t: Thread) => { const s = work.states[keyOf(t)]; return filter === "all" || (filter === "priority" ? !!s?.priority : filter === "follow" ? !!s?.followUp : filter === "mine" ? !!work.me && s?.assigneeId === work.me : !!s?.labels?.includes(filter.slice(6))); };
  const list = (chats.data ?? []).filter((t) => shows(t) && `${t.name} ${t.waId} ${t.last}`.toLowerCase().includes(q.trim().toLowerCase()));
  // Whoever runs out of time first comes first, after anyone marked Priority.
  const first = list.filter(need).sort((a, b) => star(a) - star(b) || lastIn(a).localeCompare(lastIn(b)));
  const later = list.filter((t) => !need(t) && work.snoozed(keyOf(t), now)), rest = list.filter((t) => !need(t) && !work.snoozed(keyOf(t), now));
  const groups = ([["Answer these", first], ["Coming back later", later], ["Earlier", rest]] as const).filter((g) => g[1].length);
  // Two quiet days usually means messages are not arriving, not that nobody wrote.
  const newest = (chats.data ?? []).reduce((m, t) => Math.max(m, Date.parse(t.at)), 0), quiet = newest && now - newest > 2 * DAY ? newest : 0;
  const order = groups.flatMap((g) => g[1]), waiting = (chats.data ?? []).filter(need).length;
  const current = (chats.data ?? []).find((t) => t.waId === open), next = first.find((t) => t.waId !== open);

  const moveOn = (say: string) => { setToast(say); setOpen(next?.waId ?? ""); };
  const finish = () => { if (!current) return; void work.save(keyOf(current), { doneAt: new Date().toISOString(), remindAt: null }); moveOn("Done. It comes back if they write again."); };
  const remind = (iso: string, when: string) => { if (!current) return; void work.save(keyOf(current), { remindAt: iso, doneAt: null }); moveOn(`It comes back ${when}.`); };
  const finder = useRef<HTMLInputElement>(null), keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => { keys.current = (e) => {
    if (e.key === "Escape") { (document.activeElement as HTMLElement | null)?.blur(); return; }
    if (tab !== "chats" || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    const k = e.key.toLowerCase(), i = order.findIndex((t) => t.waId === open);
    if (k === "j" && order[i + 1]) setOpen(order[i + 1].waId); else if (k === "k" && i > 0) setOpen(order[i - 1].waId); else if (k === "e") finish(); else if (k === "r" && current) { e.preventDefault(); (document.querySelector(".ib-box textarea") as HTMLElement | null)?.focus(); } else if (k === "/") { e.preventDefault(); finder.current?.focus(); }
  }; });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);

  const top = <header>
    <div className="ib-title"><h1>Inbox</h1><Places here="/whatsapp" /></div>
    {numbers && numbers.length > 0 && <div className="ib-pickrow"><span className="fx-pick ib-client"><span>{chosen?.name}{chosen?.handle ? `, ${chosen.handle}` : ""}</span><select aria-label="WhatsApp number" value={active} onChange={(e) => { setNum(e.target.value); setOpen(""); }}>{numbers.map((n) => <option key={n.id} value={n.id}>{n.name}, {n.handle}</option>)}</select></span></div>}
    <div className="fx-seg ib-seg">{TABS.map(([id, t]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setOpen(""); }}>{t}{id === "chats" && waiting > 0 && <em>{waiting}</em>}</button>)}</div>
    {tab === "chats" && <div className="ib-find"><input ref={finder} className="fx-in" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search chats" />
      <span className={`fx-pick ib-show${filter === "all" ? "" : " on"}`}><span>{SHOW[filter] ?? filter.slice(6)}</span><select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}><option value="all">All</option><option value="mine">Given to me</option><option value="priority">Priority</option><option value="follow">Follow up</option><optgroup label="Leads">{HEATS.map(([h]) => <option key={h} value={`label:${h}`}>{h}</option>)}</optgroup>{LABELS.map((l) => <option key={l} value={`label:${l}`}>{l}</option>)}</select></span></div>}
  </header>;

  return (
    <div className={`fx ib${open ? " ib-open" : ""}${tab === "chats" ? "" : " ib-wide"}`}>
      <aside className="ib-list">{top}
        {tab === "chats" && <div className="ib-rows">
          {(error || chats.error) && <p className="ib-err">{error || chats.error}</p>}
          {(!numbers || chats.loading) && !chats.data && !error && <div role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="ib-wait"><i /><span><i /><i /></span></div>)}</div>}
          {chats.data && !list.length && <p className="fx-g p-6 text-center">{q || filter !== "all" ? "Nothing matches that" : "No messages from this number have reached this page yet. Keep answering them where you do now."}</p>}
          {!!quiet && <p className="ib-quiet"><Ico n="clock" size={16} /><span>Nothing new has reached this page since {new Date(quiet).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" })}. Check the phone too.</span></p>}
          {groups.map(([title, l]) => <section key={title}><h2>{title}<span>{l.length}</span></h2>{l.map((t) => { const s = work.states[keyOf(t)], draft = drafts[keyOf(t)]?.trim(), left = (DAY - (now - Date.parse(lastIn(t)))) / 3_600_000; return <button key={t.waId} type="button" className={`ib-row${toAnswer(t) ? " new" : ""}${need(t) ? "" : " old"}`} aria-current={open === t.waId ? "true" : undefined} onClick={() => setOpen(t.waId)}><Who name={nameOf(t)} /><span className="min-w-0 flex-1"><span className="a"><b>{nameOf(t)}</b><time>{short(t.at, now)}</time></span><span className="b"><span>{draft ? <><em>Draft</em> {draft}</> : <>{t.unreadIn ? "" : "You: "}{t.last}</>}</span>{toAnswer(t) && <i />}</span><Tags st={s} left={toAnswer(t) && left < 6 ? left : null} snoozed={work.snoozed(keyOf(t), now)} team={work.team} /></span></button>; })}</section>)}
        </div>}
      </aside>
      {tab === "chats" ? <section className="ib-chat" aria-label="Conversation">{current ? <Chat key={keyOf(current)} t={current} k={keyOf(current)} connectionId={active} num={chosen} now={now} work={work} draft={drafts[keyOf(current)] ?? ""} setDraft={(v) => setDrafts((d) => ({ ...d, [keyOf(current)]: typeof v === "function" ? v(d[keyOf(current)] ?? "") : v }))} next={next} nextName={next ? nameOf(next) : ""} goNext={() => setOpen(next?.waId ?? "")} say={setToast} onDone={finish} onRemind={remind} onBack={() => setOpen("")} onSent={chats.reload} /> : <Nobody title={chats.data && !chats.data.length ? "Nothing here yet" : "Choose a chat"} text={chats.data && !chats.data.length ? "This does not mean nobody wrote. Meta only sends WhatsApp messages here once our app is published." : first.length ? "Start at the top. Those people run out of time first." : quiet ? "New messages may not be reaching this page." : "Nobody is waiting for an answer."} />}{toast && <p className="ib-toast" role="status">{toast}</p>}</section>
        : <div className="ib-page fx-old">{numbers && (tab === "setup" || !active ? <Setup numbers={numbers} onDone={reload} /> : <Broadcasts connectionId={active} />)}</div>}
    </div>
  );
}

function Chat({ t, k, connectionId, num, now, work, draft, setDraft, next, nextName, goNext, say, onDone, onRemind, onBack, onSent }: {
  t: Thread; k: string; connectionId: string; num?: Num; now: number; work: ReturnType<typeof useWork>; draft: string; setDraft: (v: string | ((was: string) => string)) => void;
  next?: Thread; nextName: string; goNext: () => void; say: (t: string) => void; onDone: () => void; onRemind: (iso: string, when: string) => void; onBack: () => void; onSent: () => void;
}) {
  const { data, error, reload } = useFresh<Message[]>(`/api/whatsapp?view=thread&connectionId=${connectionId}&waId=${t.waId}`);
  const [panel, setPanel] = useState<"" | "about" | "lead">("");
  const [known, setKnown] = useState<Known | null>(null);
  const [sent, setSent] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const again = useRef(reload);
  useEffect(() => { again.current = reload; });
  useEffect(() => { const i = setInterval(() => { if (!document.hidden) again.current(); }, 10_000); return () => clearInterval(i); }, []);
  useEffect(() => { let on = true; fetch(`/api/inbox/lead?${new URLSearchParams({ key: k, client: "", platform: "wa", kind: "dm" })}`).then((r) => r.json()).then((p) => { if (on && p.success) setKnown(p.data); }).catch(() => undefined); return () => { on = false; }; }, [k]);
  const lastId = data?.[data.length - 1]?.id ?? "";
  useEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, [lastId]);

  const name = t.name || `+${t.waId}`, client = num?.instagramAccountId ?? "", clientName = num?.clientName || num?.name || "";
  const thread: Shared = { key: k, account: client, platform: "wa", kind: "dm", id: t.waId, name, contactId: t.waId, time: t.at, preview: t.last, fromMe: !t.unreadIn };
  const messages: Msg[] = (data ?? []).map((m) => ({ id: m.id, text: m.text, fromMe: m.direction === "out", createdTime: m.at }));
  const lastIn = [...(data ?? [])].reverse().find((m) => m.direction === "in");
  const left = lastIn ? (DAY - (now - Date.parse(lastIn.at))) / 3_600_000 : 0;
  const st = work.states[k], isLead = !!known?.contact?.tags.includes("lead");
  const send = async (text: string) => {
    try { await api("/api/whatsapp", { action: "send", connectionId, to: t.waId, text }); } catch (e) { return e instanceof Error ? e.message : "Not sent. Try again."; }
    setDraft((d) => (d.trim() === text ? "" : d)); setSent(true); reload(); onSent();
    if (st?.remindAt) void work.save(k, { remindAt: null });
  };
  return <>
    <header className="ib-head"><button type="button" className="ib-ico ib-back" aria-label="Back to the list" onClick={onBack}><Ico n="back" /></button>
      <button type="button" className="ib-name" onClick={() => setPanel("about")} aria-label={`About ${name}`}><Who name={name} size={42} net="whatsapp" /><span className="min-w-0"><b className="block truncate">{name}</b><span className="fx-s fx-g block truncate">{t.name ? `+${t.waId}` : `WhatsApp, ${clientName}`}</span></span></button>
      <Actions st={st} team={work.team} me={work.me} isLead={isLead} now={now} stops={left > 0 ? `WhatsApp stops free replies in ${left < 1 ? "under an hour" : `${Math.round(left)} hours`}` : ""} save={(p) => void work.save(k, p)} onLead={() => setPanel(isLead ? "about" : "lead")} onDone={onDone} onRemind={onRemind} /></header>
    <div ref={body} className="ib-body">{error && !data ? <p className="ib-err">{error}</p> : !data ? <div className="ib-load" role="status" aria-label="Loading"><i /><i /><i /></div> : <Lines tone="wa" now={now} items={data.map((m) => ({ id: m.id, text: m.text, mine: m.direction === "out", at: m.at, foot: m.direction === "out" ? [m.status.toLowerCase(), m.error].filter(Boolean).join(", ") : "" }))} />}</div>
    {next && (sent || (data && left <= 0)) && !draft.trim() && <NextUp name={nextName} preview={next.last} onClick={goNext} />}
    {data && left <= 0 ? <div className="ib-shut"><span><Ico n="clock" size={20} /></span><div><b>24 hours have passed</b><p className="fx-s fx-g">Only an approved template can start this chat again. Use Broadcasts, or call them.</p></div><a className="fx-btn w sm" href={`tel:+${t.waId}`}>Call</a></div>
      : <Composer draft={draft} setDraft={setDraft} where="WhatsApp" to={name} person={firstName(thread, known?.contact)} left={data ? left : null} client={client} clientName={clientName} saved={work.saved} setSaved={work.setSaved} ai={{ account: client || null, channel: "WhatsApp", kind: "dm", last: lastIn?.text ?? t.last, history: messages.map((m) => ({ fromMe: m.fromMe, text: m.text })) }} onSend={send} />}
    {panel && <><div className="ib-shade" onClick={() => setPanel("")} /><aside className="ib-info" aria-label={panel === "lead" ? "Save as a lead" : `About ${name}`} onKeyDown={(e) => e.key === "Escape" && setPanel("")}>
      <button type="button" className="ib-ico x" aria-label="Close" onClick={() => setPanel("")}><Ico n="x" /></button>
      {panel === "lead" ? <Lead key={`${known ? "k" : ""}${data ? "m" : ""}`} t={thread} st={st} messages={messages} known={known} close={() => setPanel(isLead ? "about" : "")} onSaved={(c, labels, board) => { setKnown((x) => ({ contact: c, activity: x?.activity ?? [] })); work.local(k, { labels, leadId: c.id }); setPanel("about"); say(savedLead(board)); }} />
        : <About t={thread} st={st} known={known} client={clientName} now={now} team={work.team} me={work.me} onLead={() => setPanel("lead")} save={(p) => void work.save(k, p)} />}
    </aside></>}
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
        <div className="flex flex-wrap gap-1"><span className="self-center text-xs text-muted">Send to opted-in contacts tagged:</span>{tagData?.tags.map((x) => <button key={x.name} type="button" onClick={() => setTags(tags.includes(x.name) ? tags.filter((y) => y !== x.name) : [...tags, x.name])} className="rounded-full px-2.5 py-1 text-xs" style={{ background: tags.includes(x.name) ? "#FFD701" : "#F5F5F5" }}>{x.name}</button>)}<span className="self-center text-xs text-muted">{tags.length ? "" : "(none picked: everyone opted in)"}</span></div>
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
