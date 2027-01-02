"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, useLoad } from "@/components/growth/ui";
import { ago, Btn, field, Icon, Say, Switcher, useFast, Window } from "@/components/studio/kit";
import { gapsIn, gapsInText } from "@/lib/growth/email-ready";
import { renderEmail } from "@/lib/growth/email-render";
import { tagKind, tagName } from "@/lib/growth/people";
import { DesignCanvas, PageCanvas } from "./canvas";
import { at, Frame, Label, share, type Campaign, type Client, type Sender } from "./shared";

type Full = { campaign: Campaign; audience: number; recent: { email: string; status: string; sentAt: string | null; openedAt: string | null; clickedAt: string | null; error: string | null }[] };
const KEEP = ["name", "subject", "preheader", "senderId", "instagramAccountId", "audienceTags", "blocks"] as const;
const say = (e: unknown, or: string) => (e instanceof Error ? e.message : or);

export function Editor({ id, clients, onBack, onTab }: { id: string; clients: Client[]; onBack: () => void; onTab: (t: "links" | "sending") => void }) {
  // Never from the browser's memory: an older copy shown for a moment could be saved over a newer one.
  const { data, error, reload } = useLoad<Full>(`/api/email/campaigns/${id}`);
  const { data: senders } = useFast<Sender[]>("/api/email/senders");
  const [c, setC] = useState<Campaign | null>(null), [people, setPeople] = useState<number | null>(null), [save, setSave] = useState<"saved" | "saving" | "failed">("saved"), [note, setNote] = useState<{ bad?: boolean; text: string } | null>(null);
  const [look, setLook] = useState(false), [go, setGo] = useState(false), [groups, setGroups] = useState(false), [turn, setTurn] = useState(0), [tested, setTested] = useState(false), subject = useRef<HTMLInputElement>(null), [now] = useState(() => Date.now());
  const latest = useRef<Campaign | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), line = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { if (data) queueMicrotask(() => { setC((o) => { const n = o && o.status === data.campaign.status && o.status === "DRAFT" ? o : data.campaign; latest.current = n; return n; }); setPeople((p) => (p === null || data.campaign.status !== "DRAFT" ? data.audience : p)); }); }, [data]);

  /** Saves by itself a moment after the last change, one at a time, so a slow connection never saves an older version last. */
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; } else return line.current.then(() => true);
    const run = line.current.then(async () => { const n = latest.current; if (!n) return true; setSave("saving"); try { const r = await api<{ audience: number }>(`/api/email/campaigns/${id}`, Object.fromEntries(KEEP.map((k) => [k, n[k]])), "PATCH"); setPeople(r.audience); setSave(timer.current ? "saving" : "saved"); return true; } catch (e) { setSave("failed"); setNote({ bad: true, text: `Not saved. ${say(e, "Check the internet.")}` }); return false; } });
    line.current = run; return run;
  }, [id]);
  const set = useCallback((patch: Partial<Campaign>) => { setC((o) => { if (!o) return o; const n = { ...o, ...patch }; latest.current = n; return n; }); setSave("saving"); setTested(false); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 900); }, [flush]);
  useEffect(() => { const leave = (e: BeforeUnloadEvent) => { if (timer.current) e.preventDefault(); }; window.addEventListener("beforeunload", leave); return () => { window.removeEventListener("beforeunload", leave); if (timer.current) void flush(); }; }, [flush]);
  const gaps = useMemo(() => (c ? gapsIn(c) : []), [c]);

  if (!c) return error ? <Say say={{ bad: true, text: error }} /> : <div className="h-[520px] animate-pulse rounded-[20px] bg-white" aria-label="Loading" />;
  const draft = c.status === "DRAFT", mine = senders?.filter((s) => (s.instagramAccountId ?? null) === (c.instagramAccountId ?? null)) ?? [], sender = senders?.find((s) => s.id === c.senderId), one = c.blocks?.length === 1 && c.blocks[0].type === "html";
  const html = look || !draft ? renderEmail({ blocks: c.blocks ?? [], preheader: c.preheader, fromName: sender?.fromName ?? "Your brand", vars: { first_name: "Ada", name: "Ada" }, unsubscribeUrl: "#" }).html : "";
  const next = () => { if (gapsInText(c.subject).length || !c.subject.trim()) { const m = /\[[^[\]\n]{2,90}\]/.exec(c.subject); subject.current?.focus(); if (m) subject.current?.setSelectionRange(m.index, m.index + m[0].length); return; } setTurn((t) => t + 1); };
  const checks = [[!!sender, sender ? `From ${sender.fromName}` : "Choose who it comes from"], [(people ?? 0) > 0, people ? `${people.toLocaleString("en-NG")} ${people === 1 ? "person gets" : "people get"} it` : "Nobody has agreed to emails yet"], [!!c.subject.trim(), c.subject.trim() ? "Subject written" : "Write the subject"], [!gaps.length, gaps.length ? `${gaps.length} ${gaps.length === 1 ? "part" : "parts"} still to fill` : "Every part filled"], [tested, tested ? "Tested" : "Send yourself a test"]] as const;
  const act = async (f: () => Promise<unknown>, text: string) => { try { await f(); setNote({ text }); reload(); } catch (e) { setNote({ bad: true, text: say(e, "That did not work.") }); } };
  const bare = "h-12 w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-[#9A9A9A]";

  return <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2"><button type="button" aria-label="All emails" onClick={() => void flush().then(onBack)} className="-ml-2 flex h-11 w-10 items-center justify-center rounded-xl hover:bg-[#E9E9E9]"><Icon n="back" size={20} /></button>
      <input aria-label="Name, only the team sees it" value={c.name} disabled={!draft} onChange={(e) => set({ name: e.target.value })} className="h-11 min-w-0 flex-1 rounded-lg bg-transparent text-[22px] font-semibold tracking-[-.02em] outline-none focus:bg-white focus:px-3" />
      {draft && <span role="status" className={`text-[13.5px] ${save === "failed" ? "font-semibold text-[#8A1C1C]" : "text-[#666]"}`}>{save === "saved" ? "Saved" : save === "saving" ? "Saving" : "Not saved"}</span>}
      <div className="flex gap-2 max-sm:w-full [&>*]:max-sm:flex-1">{draft ? <><Btn onClick={() => setLook(true)}>Preview</Btn><Btn skin="yellow" onClick={() => void flush().then((done) => done && setGo(true))}>Send</Btn></>
        : ["SENDING", "SCHEDULED"].includes(c.status) ? <Btn skin="black" onClick={() => void act(() => api(`/api/email/campaigns/${id}`, undefined, "DELETE"), "Paused. Nobody else gets it until you carry on.")}>Pause</Btn>
        : c.status === "PAUSED" ? <Btn skin="yellow" onClick={() => void act(() => api(`/api/email/campaigns/${id}/send`, {}), "Carrying on.")}>Carry on sending</Btn> : null}</div></header>
    <Say say={note} onClose={() => setNote(null)} />
    {c.status === "PAUSED" && c.pausedReason && <Say say={{ bad: true, text: c.pausedReason }} />}

    {draft ? <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 overflow-clip rounded-[20px] border border-[#E6E6E6] bg-white">
        <div className="px-4 sm:px-6 [&>*]:border-b [&>*]:border-[#EEE]">
          <label className="flex items-center"><Label>From</Label><select value={c.senderId ?? ""} onChange={(e) => e.target.value === "new" ? void flush().then(() => onTab("sending")) : set({ senderId: e.target.value || null })} className={`${bare} -ml-1 cursor-pointer font-medium`}><option value="">{mine.length ? "Choose an address" : "No address for this client yet"}</option>{mine.map((s) => <option key={s.id} value={s.id}>{s.fromName} ({s.fromEmail})</option>)}<option value="new">Set up an address</option></select></label>
          <div className="flex items-center"><Label>To</Label><select aria-label="Whose list" value={c.instagramAccountId ?? ""} onChange={(e) => { const v = e.target.value || null, s = senders?.filter((x) => (x.instagramAccountId ?? null) === v) ?? []; set({ instagramAccountId: v, senderId: s.length === 1 ? s[0].id : null }); }} className={`${bare} -ml-1 cursor-pointer font-medium`}><option value="">All clients</option>{clients.map((x) => <option key={x.id} value={x.id}>{x.label ?? x.username}</option>)}</select><button type="button" onClick={() => setGroups(true)} className="h-11 shrink-0 pl-3 text-[14px] font-medium underline underline-offset-4">{c.audienceTags.length ? `${c.audienceTags.length} ${c.audienceTags.length === 1 ? "group" : "groups"}` : "All of them"}</button></div>
          <label className="flex items-center"><Label>Subject</Label><input ref={subject} value={c.subject} maxLength={200} onChange={(e) => set({ subject: e.target.value })} placeholder="What makes them open it?" className={`${bare} !text-[16.5px] font-semibold`} /></label>
          <label className="flex items-center"><Label>Then</Label><input value={c.preheader} maxLength={200} onChange={(e) => set({ preheader: e.target.value })} placeholder="The grey line beside the subject in the inbox" className={bare} /></label>
        </div>
        <div className={one ? "p-3 sm:p-5" : ""}>{one ? <DesignCanvas key={id} html={(c.blocks[0] as { html: string }).html} readOnly={false} gapTurn={turn} onChange={(h) => set({ blocks: [{ type: "html", html: h, text: "" }] })} /> : <PageCanvas blocks={c.blocks ?? []} readOnly={false} gapTurn={turn} onChange={(blocks) => set({ blocks })} />}</div>
      </div>
      <aside className="rounded-[20px] border border-[#E6E6E6] bg-white p-5 xl:sticky xl:top-5"><h2 className="text-[17px] font-semibold">Before it goes</h2><ul className="mt-3 grid gap-2.5">{checks.map(([ok, text], i) => <li key={i} className="flex items-start gap-3 text-[14.5px] leading-snug"><span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ${ok ? "bg-[#0E0E0E] text-white" : "border-2 border-[#CFCFCF]"}`}>{ok && <Icon n="check" size={12} w={3} />}</span><span className={ok ? "text-[#555]" : "font-medium"}>{text}{i === 1 && !people && <button type="button" onClick={() => void flush().then(() => onTab("links"))} className="mt-0.5 block font-normal underline underline-offset-4">Share their signup link</button>}</span></li>)}</ul>
        {gaps.length > 0 && <Btn skin="black" className="mt-4 w-full" onClick={next}>Go to the next part</Btn>}
        <p className="mt-4 border-t border-[#EEE] pt-4 text-[13.5px] leading-relaxed text-[#666]">{one ? "Click any words and type. Click a picture to change it, or a button to say where it goes." : "Click anywhere and type."} <b className="font-medium text-[#0E0E0E]">{"{{first_name}}"}</b> becomes each person&apos;s own name.</p></aside>
    </div> : <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="grid gap-5"><dl className="grid grid-cols-2 overflow-hidden rounded-[20px] bg-[#0E0E0E] text-white">{[[c.status === "SCHEDULED" ? "Goes out" : "Sent", c.status === "SCHEDULED" && c.scheduledAt ? at(c.scheduledAt) : c.sent === c.total ? c.sent.toLocaleString("en-NG") : `${c.sent.toLocaleString("en-NG")} of ${c.total.toLocaleString("en-NG")}`], ["Opened", `${share(c.opens, c.sent)}`], ["Clicked", share(c.clicks, c.sent)], ["Unsubscribed", c.unsubscribes.toLocaleString("en-NG")]].map(([l, v], i) => <div key={l} className={`border-white/10 px-5 py-4 ${i % 2 ? "" : "border-r"} ${i < 2 ? "border-b" : ""}`}><dd className="text-[24px] font-semibold leading-tight tracking-[-.02em]">{v}</dd><dt className="mt-1.5 text-[13.5px] text-white/70">{l}</dt></div>)}</dl>
        {c.failed > 0 && <p className="text-[14px] text-[#8A1C1C]">{c.failed} could not be delivered.</p>}
        {data && data.recent.length > 0 && <section><h2 className="mb-2.5 text-[17px] font-semibold">Who did what</h2><ul className="max-h-[460px] overflow-y-auto rounded-[20px] border border-[#E6E6E6] bg-white">{data.recent.map((r) => <li key={r.email} className="flex items-center gap-3 border-b border-[#EEE] px-4 py-3 text-[14.5px] last:border-0"><span className="min-w-0 flex-1 truncate">{r.email}</span><span className={`shrink-0 text-[13.5px] ${r.clickedAt ? "font-semibold" : "text-[#666]"}`} title={r.error ?? undefined}>{r.clickedAt ? "Clicked" : r.openedAt ? "Opened" : r.status === "SENT" ? "Delivered" : r.status === "FAILED" ? "Not delivered" : "Waiting"}{(r.clickedAt ?? r.openedAt ?? r.sentAt) && `, ${ago(r.clickedAt ?? r.openedAt ?? r.sentAt, now)}`}</span></li>)}</ul></section>}
        <p className="text-[13.5px] leading-relaxed text-[#666]">Some phones open emails by themselves, so clicks are the honest number.</p></div>
      <div className="overflow-hidden rounded-[20px] border border-[#E6E6E6] bg-white"><p className="border-b border-[#EEE] px-5 py-3.5 text-[16px] font-semibold">{c.subject}</p><Frame title="The email" html={html} design={one} height="640px" /></div></div>}

    {look && <Preview design={one} html={html} subject={c.subject} from={sender?.fromName ?? "Your brand"} then={c.preheader} onClose={() => setLook(false)} />}
    {groups && <Groups client={c.instagramAccountId} value={c.audienceTags} people={people} onChange={(audienceTags) => set({ audienceTags })} onClose={() => setGroups(false)} />}
    {go && <Send c={c} people={people ?? 0} gaps={gaps} sender={sender} onTested={() => setTested(true)} onClose={() => setGo(false)} onSent={(text) => { setGo(false); setNote({ text }); latest.current = null; setC(null); reload(); }} />}
  </div>;
}

function Preview({ design, html, subject, from, then, onClose }: { design: boolean; html: string; subject: string; from: string; then: string; onClose: () => void }) {
  const [size, setSize] = useState<"phone" | "computer">("phone");
  return <Window wide title="How it arrives" sub="Shown as Ada would see it." onClose={onClose}><Switcher label="Size" value={size} onChange={setSize} items={[["phone", "Phone"], ["computer", "Computer"]] as const} />
    <div className="mx-auto mt-4 overflow-hidden rounded-[20px] border border-[#DDD]" style={{ maxWidth: size === "phone" ? 380 : 760 }}><div className="border-b border-[#EEE] px-4 py-3"><b className="block truncate text-[14.5px] font-semibold">{from}</b><p className="truncate text-[14px]">{subject.replace(/\{\{\s*(first_name|name)\s*\}\}/g, "Ada") || "No subject"}</p><p className="truncate text-[13.5px] text-[#777]">{then}</p></div><Frame key={size} title="Email preview" html={html} design={design} height="56dvh" /></div></Window>;
}

function Groups({ client, value, people, onChange, onClose }: { client: string | null; value: string[]; people: number | null; onChange: (v: string[]) => void; onClose: () => void }) {
  const { data } = useFast<{ tags: { name: string; count: number }[] }>(`/api/contacts?${client ? `client=${client}&` : ""}page=0`);
  const list = [...value.filter((v) => !data?.tags.some((t) => t.name === v)).map((name) => ({ name, count: 0 })), ...(data?.tags ?? [])].filter((t) => tagKind(t.name) !== "system");
  return <Window title="Who gets it?" sub={`${(people ?? 0).toLocaleString("en-NG")} right now. Only people who agreed to emails are ever counted.`} onClose={onClose} foot={<Btn skin="black" onClick={onClose}>Done</Btn>}><div className="flex flex-wrap gap-2 pt-1"><button type="button" aria-pressed={!value.length} onClick={() => onChange([])} className={`h-10 rounded-xl px-4 text-[14px] font-medium ${value.length ? "border border-[#D6D6D6] hover:border-[#0E0E0E]" : "bg-[#0E0E0E] text-white"}`}>All of them</button>{list.map((t) => { const on = value.includes(t.name); return <button key={t.name} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== t.name) : [...value, t.name])} className={`h-10 max-w-full truncate rounded-xl px-4 text-[14px] font-medium ${on ? "bg-[#FFD701]" : "border border-[#D6D6D6] hover:border-[#0E0E0E]"}`}>{tagName(t.name).replace(/^./, (x) => x.toUpperCase())}</button>; })}</div></Window>;
}

function Send({ c, people, gaps, sender, onTested, onClose, onSent }: { c: Campaign; people: number; gaps: string[]; sender?: Sender; onTested: () => void; onClose: () => void; onSent: (t: string) => void }) {
  const [way, setWay] = useState<"test" | "now" | "later">("test"), [to, setTo] = useState(""), [busy, setBusy] = useState(""), [bad, setBad] = useState(""), [got, setGot] = useState<{ to: string; sent: boolean }[] | null>(null), [meant, setMeant] = useState(false);
  const [when, setWhen] = useState(() => { const d = new Date(Date.now() + 86_400_000); d.setHours(9, 0, 0, 0); return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, time: "09:00" }; });
  const stop = [!sender && "Choose who it comes from.", !c.subject.trim() && "Write the subject.", !people && "Nobody on this list has agreed to emails yet."].filter(Boolean) as string[], held = way !== "test" && (stop.length > 0 || (gaps.length > 0 && !meant));
  const test = async () => { setBusy("Sending"); setBad(""); setGot(null); try { const r = await api<{ to: string; sent: boolean }[]>(`/api/email/campaigns/${c.id}/test`, { recipients: to.split(/[\s,;]+/).filter(Boolean) }); setGot(r); if (r.some((x) => x.sent)) onTested(); } catch (e) { setBad(say(e, "The test did not go.")); } finally { setBusy(""); } };
  const real = async () => { const t = way === "later" ? new Date(`${when.day}T${when.time}`) : null; if (t && !(t.getTime() > Date.now())) return setBad("Choose a time that has not passed."); setBusy(t ? "Scheduling" : "Sending"); setBad(""); try { const r = await api<{ total: number }>(`/api/email/campaigns/${c.id}/send`, { ...(t ? { scheduledAt: t.toISOString() } : {}), allowGaps: meant }); onSent(t ? `Scheduled for ${at(t.toISOString())}, to ${r.total.toLocaleString("en-NG")} people.` : `On its way to ${r.total.toLocaleString("en-NG")} people. Big lists go out over a few days, so the emails land in the inbox and not in spam.`); } catch (e) { setBad(say(e, "It did not go.")); setBusy(""); } };
  const count = `${people.toLocaleString("en-NG")} ${people === 1 ? "person" : "people"}`;
  return <Window title={c.subject || "Send"} sub={sender ? `From ${sender.fromName}` : undefined} onClose={onClose} foot={way === "test" ? <Btn skin="yellow" busy={busy} disabled={!to.trim() || !sender} onClick={() => void test()}>Send the test</Btn> : <Btn skin="yellow" busy={busy} disabled={held} onClick={() => void real()}>{way === "now" ? `Send to ${count}` : `Schedule for ${count}`}</Btn>}>
    <Switcher wide label="When" value={way} onChange={(w) => { setWay(w); setBad(""); }} items={[["test", "Test first"], ["now", "Now"], ["later", "Later"]] as const} />
    <div className="mt-5 grid gap-4 text-[14.5px] leading-relaxed">
      {bad && <p role="alert" className="rounded-xl bg-[#FDECEA] px-4 py-3 font-medium text-[#8A1C1C]">{bad}</p>}
      {way === "test" && <><label className="grid gap-1.5 font-medium">Send a copy to<textarea rows={2} value={to} onChange={(e) => setTo(e.target.value)} placeholder="Your email. Up to five, with commas between" className={field} /></label>{!sender && <p className="text-[#8A1C1C]">Choose who it comes from first.</p>}{got && <ul aria-live="polite" className="grid gap-1">{got.map((g) => <li key={g.to} className={g.sent ? "text-[#1F5A2E]" : "text-[#8A1C1C]"}>{g.to}: {g.sent ? "sent. Look in spam too" : "did not go"}</li>)}</ul>}</>}
      {way === "later" && <div className="grid grid-cols-2 gap-3"><label className="grid gap-1.5 font-medium">Day<input type="date" value={when.day} onChange={(e) => setWhen({ ...when, day: e.target.value })} className={field} /></label><label className="grid gap-1.5 font-medium">Time<input type="time" value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} className={field} /></label></div>}
      {way !== "test" && stop.length > 0 && <ul className="grid gap-1 rounded-xl bg-[#FDECEA] px-4 py-3 font-medium text-[#8A1C1C]">{stop.map((s) => <li key={s}>{s}</li>)}</ul>}
      {way !== "test" && gaps.length > 0 && <div className="rounded-xl bg-[#FFF8D6] px-4 py-3"><p className="font-semibold">Still to fill</p><p className="mt-0.5">{gaps.slice(0, 5).join(", ")}{gaps.length > 5 && ` and ${gaps.length - 5} more`}</p><label className="mt-2 flex cursor-pointer items-center gap-2.5"><input type="checkbox" checked={meant} onChange={(e) => setMeant(e.target.checked)} className="h-5 w-5 accent-black" />These are meant to be there</label></div>}
      {way !== "test" && !held && <p className="text-[#555]">Once it goes, it cannot be changed. You can still pause it.</p>}
    </div></Window>;
}
