"use client";

/* eslint-disable @next/next/no-img-element */
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Ask, AskCheck, Avatar, Back, Check, Choice, Comment, Field, keepMode, Logo, Message, ModeSwitch, NAMES, Opt, Phone, savedMode, Threads, useLoad, Words, type Line, type Mode } from "@/components/flows/ui";
import PostGrid from "@/components/flows/post-grid";
import { fill, type Decision, type Session } from "@/lib/flows/decide";
import { atHour, DESK, hasGaps, NEW, playable, PUBLIC_ONLY, run, sampleSays, verdict } from "@/lib/flows/preview";
import { blank, STARTERS } from "@/lib/flows/starters";
import { type Flow, type FlowButton, type FlowConfig, type FlowPlatform } from "@/lib/flows/types";
import { readClient } from "@/lib/client-selection";

type Target = { platform: FlowPlatform; connectionId: string; clientId: string | null; name: string; handle: string; avatar: string | null };
type Info = { flows: Flow[]; targets: Target[]; gates: Record<FlowPlatform, { open: boolean; why: string }>; canApprove: boolean };
type Trig = FlowConfig["trigger"];

const TONES = { warm: ["Warm", "Friendly and short"], expert: ["Expert", "Explains a little"], straight: ["Straight", "Answer, then a question"] } as const;
const DRAFT = { warm: "Thank you {first_name}, that means a lot. What made you think of it?", expert: "Good point, {first_name}. In our experience it depends on where the business is today. What does yours look like right now?", straight: "Yes, {first_name}. Tell us what you need and we will point you to the right person." };
const TEAM = ["Loveth", "Faith", "Mercy"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hourName = (h: number) => (h === 0 || h === 24 ? "midnight" : h === 12 ? "noon" : h < 12 ? `${h}am` : `${h - 12}pm`);
const THING: Record<FlowPlatform, string> = { facebook: "post", whatsapp: "post", telegram: "post", youtube: "video", linkedin: "post", threads: "thread", tiktok: "video", x: "post" };
const THEN: Record<FlowButton["then"], string> = { reply: "Send a reply", ask: "Ask questions, then tell the team", link: "Open a link", file: "Send a file", person: "Bring in a person" };
const newId = () => `b${Math.random().toString(36).slice(2, 9)}`;

export default function FlowBuilder({ platform: startPlatform, id, starter, goal, moment }: { platform?: string; id?: string; starter?: string; goal?: string; moment?: string }) {
  const info = useLoad<Info>("/api/flows");
  if (info.error) return <div className="fx p-8"><p className="fx-note bad">{info.error} <button className="fx-link" onClick={info.reload}>Try again</button></p></div>;
  if (!info.data) return <div className="fx grid h-full min-h-[60vh] place-items-center"><p className="fx-g" role="status">Opening the builder…</p></div>;
  const found = id ? info.data.flows.find((f) => f.id === id) : undefined;
  if (id && !found) return <div className="fx p-8"><p className="fx-note bad">That automation no longer exists. <Link className="fx-link" href="/campaigns">Back to automations</Link></p></div>;
  const ready = STARTERS.find((s) => s.id === starter && s.config);
  const platform = (found?.platform ?? ready?.platform ?? startPlatform ?? "whatsapp") as FlowPlatform;
  const here = info.data.targets.filter((t) => t.platform === platform);
  const client = readClient();
  const first = here.find((t) => t.clientId && t.clientId === client) ?? (here.length === 1 ? here[0] : undefined);
  return <Studio key={found?.id ?? platform} info={info.data} targets={here} platform={platform} flow={found}
    first={{ name: found?.name ?? ready?.name ?? { whatsapp: "First hello", telegram: "Welcome message", linkedin: "Reply desk", x: "Mentions desk" }[platform as string] ?? "New automation", connectionId: found?.connectionId ?? first?.connectionId ?? "", config: found?.config ?? ready?.config ?? blank(platform, goal, moment), mode: found?.mode ?? savedMode() }} />;
}

function Studio({ info, targets, platform: p, flow, first }: { info: Info; targets: Target[]; platform: FlowPlatform; flow?: Flow; first: { name: string; connectionId: string; config: FlowConfig; mode: Mode } }) {
  const router = useRouter();
  const [c, setC] = useState(first.config);
  const [name, setName] = useState(first.name);
  const [conn, setConn] = useState(first.connectionId);
  const [mode, setMode] = useState<Mode>(first.mode);
  const [status, setStatus] = useState(flow?.status ?? "draft");
  const [savedId, setSavedId] = useState(flow?.id);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(flow?.note && flow.status === "draft" ? { ok: false, text: `Sent back: ${flow.note}` } : null);
  const [asking, setAsking] = useState(false);
  const [sel, setSel] = useState("trigger");
  const [open, setOpen] = useState(false);
  const [played, setPlayed] = useState<{ for: FlowConfig; lines: Line[]; session: Session; last: Decision; n: number } | null>(null);
  const [say, setSay] = useState("");
  const [night, setNight] = useState(c.trigger.when === "after_hours");
  const count = useRef(0);

  const gate = info.gates[p];
  const target = targets.find((t) => t.connectionId === conn);
  const who = target?.name ?? "Your client";
  const publicOnly = PUBLIC_ONLY.includes(p), desk = DESK.includes(p), chat = !publicOnly && !desk;
  const thing = THING[p];

  const edit = (fn: (d: FlowConfig) => void) => { setC((x) => { const d = structuredClone(x); fn(d); return d; }); setDirty(true); setNote(null); };
  const trig = (t: Partial<Trig>) => edit((d) => { Object.assign(d.trigger, t); });
  const btn = (id: string, x: Partial<FlowButton>) => edit((d) => { const b = d.message.buttons.find((y) => y.id === id); if (b) Object.assign(b, x); });
  const pick = (s: string) => { setSel(s); setOpen(true); };

  // The phone plays the real rules. Until somebody types, it plays a typical customer.
  const pc = useMemo(() => playable(c), [c]);
  const at = atHour(pc, night || pc.trigger.when === "after_hours");
  const demo = useMemo(() => {
    const text = sampleSays(pc), r = run(p, pc, { text, at });
    const lines: Line[] = [];
    if (chat && pc.trigger.kind !== "comment" && text) lines.push({ from: "them", text });
    let s = r.session;
    if (r.decision.type === "act") {
      lines.push(...r.decision.messages.map((out): Line => ({ from: "us", out })));
      const b = pc.message.buttons.find((x) => x.label.trim());
      if (b && chat) {
        const two = run(p, pc, { kind: "message", text: b.label, buttonId: b.id, at }, s);
        lines.push({ from: "them", text: b.label });
        if (two.decision.type === "act") lines.push(...two.decision.messages.map((out): Line => ({ from: "us", out })));
        s = two.session;
      }
    }
    return { lines, session: s, decision: r.decision };
  }, [pc, p, chat, at]);
  const live = played?.for === c ? played : null;
  const lines = live?.lines ?? demo.lines;

  function play(text: string, buttonId?: string) {
    const t = text.trim();
    if (!t) return;
    const going = live && (buttonId || live.session.step.at || live.session.human) ? live : null;
    const from: Session = buttonId ? { ...(going?.session ?? demo.session), step: { at: "menu" }, human: false, isNew: false } : going?.session ?? NEW;
    const r = run(p, pc, { text: t, at, ...(buttonId || going ? { kind: "message", buttonId } : {}) }, from);
    const before = going?.lines ?? (buttonId ? demo.lines.slice(0, demo.lines.findIndex((l) => l.from === "us" && l.out.buttons) + 1) : []);
    const mine: Line[] = chat && (pc.trigger.kind !== "comment" || buttonId || going) ? [{ from: "them", text: t }] : [];
    setPlayed({ for: c, lines: [...before, ...mine, ...(r.decision.type === "act" ? r.decision.messages.map((out): Line => ({ from: "us", out })) : [])], session: r.session, last: r.decision, n: ++count.current });
    setSay("");
  }

  async function save(then: "save" | "on" | "review", builtBy = "") {
    setBusy(then); setNote(null);
    try {
      const r = await api<{ id: string; status: Flow["status"] }>("/api/flows", { body: { id: savedId, platform: p, connectionId: conn, name: name.trim() || "New automation", mode, config: c, then, builtBy } });
      setSavedId(r.id); setStatus(r.status); setDirty(false); setAsking(false);
      window.history.replaceState(null, "", `/campaigns/flow?id=${r.id}`);
      setNote({ ok: true, text: r.status === "on" ? (desk ? "The desk is open. New comments appear under Conversations." : "It is on. The next person gets an answer.") : r.status === "review" ? "Sent. It goes live once it is approved." : gate.open ? "Saved. Nothing is sent yet." : `Saved. ${gate.why}` });
    } catch (e) {
      const x = e as Error & { saved?: boolean; id?: string };
      if (x.saved && x.id) { setSavedId(x.id); setDirty(false); window.history.replaceState(null, "", `/campaigns/flow?id=${x.id}`); }
      setNote({ ok: false, text: x.saved ? `Saved, but it is not on yet. ${x.message}` : x.message });
      setAsking(false);
    } finally { setBusy(""); }
  }
  async function pause() {
    setBusy("pause");
    try { const r = await api<{ status: Flow["status"] }>("/api/flows", { method: "PATCH", body: { id: savedId, action: "pause" } }); setStatus(r.status); setNote({ ok: true, text: "Paused. Nobody gets an answer until you turn it back on." }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); } finally { setBusy(""); }
  }
  function leave() { if (!dirty || window.confirm("You have changes that are not saved. Leave anyway?")) router.push("/campaigns"); }
  const swap = (m: Mode) => { setMode(m); keepMode(m); setOpen(false); };

  /* ---------- shared pieces ---------- */
  const scope = (
    <>
      <div className="fx-grid g3">
        <Choice on={c.trigger.scope === "post"} onClick={() => trig({ scope: "post" })} title={`This ${thing}`} text={c.trigger.scope === "post" && c.trigger.postLabel ? c.trigger.postLabel.slice(0, 44) : "Pick it from the feed"} img={c.trigger.scope === "post" ? c.trigger.postThumb : null} />
        <Choice on={c.trigger.scope === "any"} onClick={() => trig({ scope: "any" })} title={`Any ${thing}`} text="All of them" />
        {p !== "linkedin" && <Choice on={c.trigger.scope === "next"} onClick={() => trig({ scope: "next", postId: null, postLabel: null, postThumb: null, postUrl: null })} title={`My next ${thing}`} text="Starts when you publish" />}
      </div>
      {c.trigger.scope === "post" && p !== "tiktok" && <div className="mt-3"><PostGrid platform={p} connectionId={conn} value={c.trigger.postId} onPick={(x) => trig({ postId: x.id, postLabel: x.label.slice(0, 300), postThumb: x.thumb ?? null, postUrl: x.permalink ?? null })} /></div>}
      {c.trigger.scope === "post" && p === "tiktok" && <p className="fx-note fx-s mt-3">Your TikTok videos appear here once the TikTok login works.</p>}
    </>
  );
  const words = (
    <div className="grid gap-3">
      {!c.trigger.anyWord && <Words words={c.trigger.words} onChange={(w) => trig({ words: w })} />}
      <div className="fx-row fx-wrap"><button type="button" className="fx-pill soft" aria-pressed={c.trigger.anyWord} onClick={() => trig({ anyWord: !c.trigger.anyWord })}>{c.trigger.anyWord ? "Any word at all" : "Or any word"}</button>{c.trigger.anyWord && <span className="fx-s fx-g">Everyone gets an answer. Tap to go back to chosen words.</span>}</div>
    </div>
  );
  const replies = (max: number, placeholder: string) => (
    <div className="grid gap-3">
      {(c.publicReplies.length ? c.publicReplies : [""]).map((r, i) => (
        <div key={i}><Message label={`Public reply ${i + 1}`} rows={2} max={publicOnly && p === "threads" ? 480 : 1000} value={r} placeholder={placeholder} onChange={(v) => edit((d) => { if (!d.publicReplies.length) d.publicReplies = [""]; d.publicReplies[i] = v; })} />
          {c.publicReplies.length > 1 && <button type="button" className="fx-link fx-s" onClick={() => edit((d) => { d.publicReplies.splice(i, 1); })}>Remove this one</button>}</div>
      ))}
      {c.publicReplies.length < max && <button type="button" className="fx-btn w sm justify-self-start" onClick={() => edit((d) => { d.publicReplies.push(""); })}>Add another version</button>}
      <p className="fx-s fx-g">We take turns between them, so it reads like a person.</p>
    </div>
  );
  const linkFields = (
    <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
      <Field label="Link, if there is one"><input className="fx-in" type="url" inputMode="url" value={c.message.linkUrl} placeholder="https://" onChange={(e) => edit((d) => { d.message.linkUrl = e.target.value; })} /></Field>
      <Field label="Words on the button"><input className="fx-in" value={c.message.linkLabel} maxLength={20} placeholder="Open link" onChange={(e) => edit((d) => { d.message.linkLabel = e.target.value; })} /></Field>
    </div>
  );
  const fileFields = (
    <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
      <Field label="File link, if there is one"><input className="fx-in" type="url" value={c.message.fileUrl} placeholder="https:// link that ends in .pdf" onChange={(e) => edit((d) => { d.message.fileUrl = e.target.value; })} /></Field>
      <Field label="Name people see"><input className="fx-in" value={c.message.fileName} maxLength={80} placeholder="January plan" onChange={(e) => edit((d) => { d.message.fileName = e.target.value; })} /></Field>
    </div>
  );
  const hand = (
    <div className="grid gap-3">
      <div className="fx-row fx-wrap" style={{ gap: 9 }}>{TEAM.map((t) => <button key={t} type="button" className="fx-pill soft" aria-pressed={c.handTo === t} onClick={() => edit((d) => { d.handTo = d.handTo === t ? "" : t; })}>{t}</button>)}<button type="button" className="fx-pill soft" aria-pressed={!c.handTo} onClick={() => edit((d) => { d.handTo = ""; })}>Whoever is free</button></div>
      <Field label="Email to tell them"><input className="fx-in" type="email" value={c.handEmail} placeholder="Leave empty to use the workspace emails" onChange={(e) => edit((d) => { d.handEmail = e.target.value.trim(); })} /></Field>
    </div>
  );
  const hours = (
    <div className="grid gap-3">
      <div className="flex h-11 items-end gap-[3px]" aria-hidden>{Array.from({ length: 24 }, (_, i) => { const on = i >= c.hours.from && i < c.hours.to; return <span key={i} className="flex-1 rounded-[3px]" style={{ height: on ? 42 : 20, background: on ? "#000" : "#D5D5D5" }} />; })}</div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Opens"><select className="fx-in" value={c.hours.from} onChange={(e) => edit((d) => { d.hours.from = Number(e.target.value); if (d.hours.to <= d.hours.from) d.hours.to = d.hours.from + 1; })}>{Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{hourName(i)}</option>)}</select></Field>
        <Field label="Closes"><select className="fx-in" value={c.hours.to} onChange={(e) => edit((d) => { d.hours.to = Number(e.target.value); if (d.hours.from >= d.hours.to) d.hours.from = d.hours.to - 1; })}>{Array.from({ length: 24 }, (_, i) => <option key={i} value={i + 1}>{hourName(i + 1)}</option>)}</select></Field>
      </div>
      <Opt title="Open at weekends" on={c.hours.weekends} onChange={(v) => edit((d) => { d.hours.weekends = v; })} />
    </div>
  );

  const need = missingHere(p, c, conn);
  const checks = (
    <div><span className="fx-lab">Before it goes live</span><div className="grid gap-2.5">
      <Check ok={!!conn}>{conn ? `${who} is connected` : targets.length ? "Choose the account" : `No ${NAMES[p]} account is connected`}</Check>
      <Check ok={!need}>{need ?? "Nothing is missing"}</Check>
      {!gate.open && <Check ok={false}>{gate.why}</Check>}
      {hasGaps(c) && <Check ok={false}>Some words are still in [square brackets]. Replace them with yours.</Check>}
      {chat && c.message.text && !/\{first_name\}/.test(c.message.text) && <Check ok={false}>Add their name so it feels personal</Check>}
      {(publicOnly || c.trigger.kind === "comment") && c.publicReplies.filter((r) => r.trim()).length === 1 && <Check ok={false}>One public reply. Add another so it never looks copied.</Check>}
    </div></div>
  );

  /* ---------- pictures of the post and its comments ---------- */
  const sample = sampleSays(pc);
  const heard = live && live.last ? live : null;
  const hit = (t: string) => { const w = pc.trigger.words.find((x) => t.toLowerCase().includes(x.toLowerCase())); if (!w) return t; const i = t.toLowerCase().indexOf(w.toLowerCase()); return <>{t.slice(0, i)}<mark>{t.slice(i, i + w.length)}</mark>{t.slice(i + w.length)}</>; };
  const post = (
    <>
      <div className="fx-row px-4 py-3" style={{ gap: 11 }}><Avatar src={target?.avatar} name={who} /><div className="min-w-0 leading-tight"><div className="fx-b truncate">{who}</div><div className="fx-s fx-g">{c.trigger.scope === "post" ? `This ${thing}` : c.trigger.scope === "next" ? `Your next ${thing}` : `Any ${thing}`}</div></div></div>
      {c.trigger.scope === "post" && c.trigger.postThumb ? <img src={c.trigger.postThumb} alt="" className="h-[calc(210px*var(--k))] w-full object-cover" /> : <div className="mx-4 rounded-xl bg-[#F0F0F0] px-4 py-6 text-[calc(15px*var(--f))]">{c.trigger.scope === "post" ? c.trigger.postLabel || `Tap to choose the ${thing}` : c.trigger.scope === "next" ? `Waiting for the next ${thing} you publish` : `Every ${thing} on this account`}</div>}
    </>
  );
  const publicSay = fill(c.publicReplies.find((r) => r.trim()) ?? "", "Tolu");
  const publicView = (
    <div className="fx-ph"><div><div className="overflow-y-auto pb-6">{post}<div className="grid gap-4 px-4 pt-4"><Comment who="Tolu Ade">{hit(sample)}</Comment>{publicSay && <div className="pl-10"><Comment who={who} avatar={target?.avatar}>{publicSay}</Comment></div>}{publicOnly && c.keepQuestions && <Comment who="Kunle B.">Does this work for a gym as well?<br /><span className="fx-s fx-g">Kept for you to answer</span></Comment>}</div></div></div></div>
  );
  const draft = fill(c.desk.draft || DRAFT[c.desk.tone], "Ngozi");
  const deskCard = (big = false) => <div className={big ? "" : "fx-card p-5"}><Comment who="Ngozi Eze">{p === "x" ? "Who handles this for small brands in Lagos?" : "Do you handle this for B2B brands too?"}</Comment><div className="fx-in my-4">{draft}</div><span className="fx-btn w-full" aria-hidden>Send reply</span><span className="mt-2 block text-center fx-b fx-s" aria-hidden>Change it first</span></div>;

  const main = (
    <>
      {status === "on" ? <><button type="button" className="fx-btn w sm" disabled={!!busy} onClick={pause}>{busy === "pause" ? "Pausing…" : "Pause"}</button><button type="button" className="fx-btn" disabled={!!busy || !dirty} onClick={() => save("save")}>{busy ? "Saving…" : dirty ? "Save changes" : "It is on"}</button></>
        : <>{savedId && status === "review" && <span className="fx-chip y">Waiting to be checked</span>}<button type="button" className="fx-btn w sm" disabled={!!busy} onClick={() => setAsking(true)}>Send to be checked</button>
          {gate.open && info.canApprove ? <><button type="button" className="fx-btn w sm" disabled={!!busy} onClick={() => save("save")}>{busy === "save" ? "Saving…" : "Save"}</button><button type="button" className="fx-btn" disabled={!!busy} onClick={() => save("on")}>{busy === "on" ? "Turning on…" : desk ? "Start the desk" : "Turn on"}</button></> : <button type="button" className="fx-btn" disabled={!!busy} onClick={() => save("save")}>{busy === "save" ? "Saving…" : "Save for later"}</button>}</>}
    </>
  );
  const top = (
    <div className="fx-top">
      <Back onClick={leave} /><Logo id={p} size={27} />
      <input className="fx-title" value={name} maxLength={100} aria-label="Name of this automation" onChange={(e) => { setName(e.target.value); setDirty(true); }} />
      {targets.length ? <span className="fx-pick soft" style={{ padding: "calc(7px*var(--k)) calc(14px*var(--k))", fontWeight: 500, fontSize: "calc(15px*var(--f))" }}><span>{target?.name ?? "Choose the account"}</span><select value={conn} aria-label="Account" onChange={(e) => { setConn(e.target.value); setDirty(true); trig({ postId: null, postLabel: null, postThumb: null, postUrl: null }); }}><option value="" disabled>Choose the account</option>{targets.map((t) => <option key={t.connectionId} value={t.connectionId}>{t.name}{t.handle ? `, ${t.handle}` : ""}</option>)}</select></span> : <Link href="/clients" className="fx-btn w sm">Connect {NAMES[p]}</Link>}
      <span className="fx-sp" /><ModeSwitch mode={mode} onChange={swap} /><span className="fx-sp" />
      <div className="fx-row fx-wrap fx-acts" style={{ gap: 9 }}>{main}</div>
      {(note || !gate.open) && <p role="status" className={`fx-note fx-s w-full ${note ? (note.ok ? "ok" : "bad") : ""}`}>{note?.text ?? gate.why}</p>}
    </div>
  );

  /* ---------- EASY ---------- */
  if (mode === "easy") {
    const kind = c.trigger.kind;
    return (
      <div className="fx fx-bd">{top}<div className="fx-ez">
        <div className="fx-ezf">
          {p === "whatsapp" ? <Ask title="When someone messages you"><div className="fx-grid g3">{([["first", "For the first time", "A new customer"], ["after_hours", "After hours", "When the office is closed"], ["word", "With a certain word", "Like “price”"]] as const).map(([w, t, x]) => <Choice key={w} on={c.trigger.when === w} onClick={() => { trig({ kind: "message", when: w }); setNight(w === "after_hours"); }} title={t} text={x} />)}</div>{c.trigger.when === "word" && <div className="mt-3">{words}</div>}{c.trigger.when === "after_hours" && <div className="mt-4">{hours}</div>}</Ask>
            : p === "telegram" ? <Ask title="When someone"><div className="fx-grid g3"><Choice on={kind === "start"} onClick={() => trig({ kind: "start" })} title="Opens your bot" text="From your link or channel" /><Choice on={kind === "message"} onClick={() => trig({ kind: "message", when: "word" })} title="Sends a word" text="Like “guide”" /><Choice on={kind === "join"} onClick={() => trig({ kind: "join" })} title="Joins your group" text="A warm welcome" /></div>{kind === "message" && <div className="mt-3">{words}</div>}</Ask>
            : p === "x" ? <Ask title="When someone"><div className="fx-grid g2"><Choice on={kind === "mention"} onClick={() => trig({ kind: "mention", scope: "any" })} title="Mentions your name" text="In any post" /><Choice on={kind === "comment"} onClick={() => trig({ kind: "comment", scope: "any" })} title="Replies to your post" text="Under your own posts" /></div></Ask>
            : p === "facebook" && kind === "message" ? <Ask title="When someone messages your Page with the word">{words}<button type="button" className="fx-link mt-3" onClick={() => trig({ kind: "comment" })}>Start from a comment instead</button></Ask>
            : <><Ask title={p === "threads" ? "When someone replies to" : "When someone comments on"}>{scope}{p === "facebook" && <button type="button" className="fx-link mt-3" onClick={() => trig({ kind: "message", when: "word" })}>Start from a Messenger message instead</button>}</Ask>{!desk && <Ask title={p === "threads" ? "And the reply has" : "And the comment has"}>{words}</Ask>}</>}

          {desk && <><Ask title="Write me a reply that sounds"><div className="fx-grid g3">{(["warm", "expert", "straight"] as const).map((t) => <Choice key={t} on={c.desk.tone === t && !c.desk.draft} onClick={() => edit((d) => { d.desk.tone = t; d.desk.draft = ""; })} title={TONES[t][0]} text={TONES[t][1]} />)}</div></Ask><Ask title="Then somebody taps Send"><p className="fx-g">{p === "linkedin" ? "LinkedIn does not allow automatic comments, so every reply waits for a person. It takes one tap from a phone." : "X charges for every read and reply, so this stays off until you decide to pay for it."}</p></Ask></>}
          {publicOnly && <><Ask title={p === "threads" ? "We answer in public" : "We reply under it"}>{replies(3, "{first_name}, it is the first link in the description.")}{p === "threads" && <p className="fx-s fx-g mt-2">Threads does not let apps send private messages, so the link goes here.</p>}</Ask><Ask title="And when it is a real question?"><div className="fx-grid g2"><Choice on={c.keepQuestions} onClick={() => edit((d) => { d.keepQuestions = true; })} title="Keep it for me" text="It shows on the results page" /><Choice on={!c.keepQuestions} onClick={() => edit((d) => { d.keepQuestions = false; })} title="Leave it" text="Only your words get a reply" /></div></Ask></>}
          {chat && <>
            {kind === "comment" && <Ask title="Everyone will see this under the comment">{replies(2, "{first_name}, I just sent you a message.")}</Ask>}
            <Ask title={p === "facebook" ? "And they will get this in Messenger" : "They will get"}><Message label="Message" rows={4} max={p === "whatsapp" ? 1000 : 1900} value={c.message.text} onChange={(v) => edit((d) => { d.message.text = v; })} placeholder="Hello {first_name}, thank you for messaging us." />
              <div className="mt-4">{p === "telegram" ? <div className="grid gap-4">{fileFields}{linkFields}</div> : linkFields}</div></Ask>
            <Ask title="With these buttons"><div className="fx-grid g3">{[0, 1, 2].map((i) => { const b = c.message.buttons[i]; return <input key={i} className="fx-in" maxLength={20} aria-label={`Button ${i + 1}`} value={b?.label ?? ""} placeholder={["Get a price", "Track my order", "Talk to a person"][i]} onChange={(e) => edit((d) => { const v = e.target.value; if (d.message.buttons[i]) { d.message.buttons[i].label = v; d.message.buttons = d.message.buttons.filter((x, j) => j !== i || v !== "" || x.text || x.questions.length || x.url); } else if (v) d.message.buttons.push({ id: newId(), label: v, then: "person", text: "", url: "", questions: [] }); })} />; })}</div><p className="fx-s fx-g mt-2">A tap brings in your team. In Detailed each button can ask its own questions.</p></Ask>
            <Ask title="Who takes over?">{hand}</Ask>
          </>}
          {checks}
          <div className="fx-more"><div className="min-w-[calc(200px*var(--k))] flex-1"><span className="fx-b">{desk ? "Want to write the reply yourself?" : publicOnly ? "Want spam hidden or a few minutes’ wait?" : "Want each button to have its own path, a nudge or an after-hours message?"}</span><div className="fx-s" style={{ color: "#CFCFCF" }}>Your answers here come with you, and you can switch back any time.</div></div><button type="button" className="fx-btn" onClick={() => swap("detailed")}>Open Detailed</button></div>
        </div>
        <div className="fx-ezp">{desk ? <div className="fx-ph"><div style={{ background: "#F2F2F2" }}><div className="overflow-y-auto px-4 pb-6 pt-12"><h3 className="mb-3">{p === "x" ? "Somebody mentioned you" : "A reply is ready"}</h3><div className="fx-card p-4">{deskCard(true)}</div></div></div></div> : publicOnly ? publicView : <EasyPhone comment={kind === "comment" ? publicView : null} chat={<Phone net={p} name={who} avatar={target?.avatar} lines={lines} onTap={(id, l) => play(l, id)} />} label={p === "facebook" ? "Messenger" : "Message"} />}
          {chat && <p className="fx-s fx-g text-center">Tap the buttons to see what happens next.</p>}</div>
      </div>{asking && <AskCheck busy={busy === "review"} onClose={() => setAsking(false)} onSend={(w) => save("review", w)} />}</div>
    );
  }

  /* ---------- DETAILED ---------- */
  const S = (id: string) => (sel === id ? " sel" : "");
  const v = live ? verdict(live.last, pc) : null;
  const buttons = c.message.buttons;
  const ids = buttons.map((b) => `f-b-${b.id}`);
  const comment = c.trigger.kind === "comment";
  const extra = [...(chat ? ["f-quiet", "f-hand"] : []), ...(p === "telegram" ? ["f-rem"] : [])];
  const links: [string, string][] = chat ? [...(comment ? [["f-trigger", "f-public"], ["f-public", "f-msg"]] as [string, string][] : [["f-trigger", "f-msg"]] as [string, string][]), ...(p === "whatsapp" ? [["f-hours", "f-msg"]] as [string, string][] : []), ...[...ids, ...extra].map((x): [string, string] => ["f-msg", x])] : publicOnly ? [["f-c0", "f-public"], ["f-c1", "f-ques"], ["f-c2", "f-spam"]] : [["f-trigger", "f-desk"], ["f-desk", "f-ping"], ["f-desk", "f-why"]];
  const branch = (id: string, title: string, text: string, key = id) => <button type="button" key={key} id={`f-${key}`} className={`fx-pc pad${S(id)}`} onClick={() => pick(id)}><span className="fx-b block truncate">{title}</span><span className="fx-s fx-g mt-0.5 block">{text}</span></button>;
  const told = c.handTo || "your team";
  const does = (b: FlowButton) => b.then === "ask" ? `Asks ${b.questions.filter((q) => q.trim()).length || "no"} question${b.questions.length === 1 ? "" : "s"}, then ${told} gets one neat summary.` : b.then === "person" ? `Goes quiet and brings in ${told}.` : b.then === "link" ? (b.url ? `Opens ${b.url.replace(/^https:\/\//, "").slice(0, 38)}` : "Needs a link") : b.then === "file" ? (b.url ? "Sends the file" : "Needs a file link") : b.text || "Needs a reply";

  const stage = (
    <div className="fx-stage">
      {chat && <div className="fx-cols">
        <Threads key={live?.n ?? 0} links={links} watch={`${JSON.stringify(c)}${conn}`} pulse={live?.n ?? 0} />
        <div>
          <p className="fx-cap">{comment ? `Someone comments on your ${thing}` : c.trigger.kind === "start" ? "Someone opens your bot" : c.trigger.kind === "join" ? "Someone joins your group" : "A customer messages you"}</p>
          <button type="button" id="f-trigger" className={`fx-pc${S("trigger")}`} onClick={() => pick("trigger")}>
            {comment ? <>{post}<div className="p-4"><Comment who="Tolu Ade">{hit(heard && comment ? heardText(heard.lines, say) || sample : sample)}</Comment></div></> : <div className="p-5"><span className="fx-b block">{c.trigger.kind === "start" ? "They tap your link" : c.trigger.kind === "join" ? "Tolu joined the group" : c.trigger.when === "first" ? "Their first message ever" : c.trigger.when === "after_hours" ? "When the office is closed" : c.trigger.when === "any" ? "Any message" : "When your words are in it"}</span>{sample && <div className="fx-bub them mt-3 w-fit" style={{ background: p === "whatsapp" ? "#D9FDD3" : "#EEE" }}>{hit(sample)}</div>}{c.trigger.kind === "start" && <div className="fx-s fx-g mt-3 break-all">t.me/{(target?.handle || "your_bot").replace(/^@/, "")}?start=hello</div>}</div>}
          </button>
          {comment && <><p className="fx-cap pl-12">Everyone sees this answer</p><button type="button" id="f-public" className={`fx-pc pad${S("public")}`} onClick={() => pick("public")}>{publicSay ? <Comment who={who} avatar={target?.avatar}>{publicSay}</Comment> : <span className="fx-g">Nothing in public. Tap to add one.</span>}{c.publicReplies.filter((r) => r.trim()).length > 1 && <span className="fx-s fx-g mt-2 block pl-11">One of {c.publicReplies.filter((r) => r.trim()).length} versions, so it never looks copied</span>}</button></>}
          {p === "whatsapp" && <><p className="fx-cap">And we know what time it is</p><button type="button" id="f-hours" className={`fx-pc pad${S("hours")}`} onClick={() => pick("hours")}><div className="mb-3 flex h-10 items-end gap-[3px]">{Array.from({ length: 24 }, (_, i) => { const on = i >= c.hours.from && i < c.hours.to; return <span key={i} className="flex-1 rounded-[3px]" style={{ height: on ? 38 : 18, background: on ? "#000" : "#D5D5D5" }} />; })}</div><span className="fx-b block">Open {hourName(c.hours.from)} to {hourName(c.hours.to)}</span><span className="fx-s fx-g block">{c.message.afterHours ? "After that they get a different first message." : "Tap to write a message for when you are closed."}</span></button></>}
        </div>
        <div>
          <p className="fx-cap">{comment ? "Only Tolu sees this message" : "They get this straight away"}</p>
          <div id="f-msg" className={`fx-phb${S("message")}`} role="button" tabIndex={0} aria-label="Edit the message" onClick={() => pick("message")} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pick("message"); } }}><Phone net={p} name={who} avatar={target?.avatar} lines={lines} onTap={(id, l) => play(l, id)} empty="Tap to write the message" /></div>
        </div>
        <div>
          <p className="fx-cap">{buttons.length ? "Every button has its own path" : "What happens after"}</p>
          {buttons.map((b) => branch(`b:${b.id}`, b.label || "New button", does(b), `b-${b.id}`))}
          {buttons.length < 6 && <button type="button" className="fx-add" onClick={() => { const id = newId(); edit((d) => { d.message.buttons.push({ id, label: "", then: "reply", text: "", url: "", questions: [] }); }); pick(`b:${id}`); }}>Add a button</button>}
          <div className="h-4" />
          {branch("quiet", c.nudge.on ? `They go quiet for ${c.nudge.hours} hour${c.nudge.hours === 1 ? "" : "s"}` : "They go quiet", c.nudge.on ? `One gentle nudge: “${fill(c.nudge.text, "Tolu") || "write it"}”` : "Nothing more is sent. Tap to add one nudge.")}
          {branch("hand", "A person joins the chat", c.stopForPerson ? "The automation goes silent, so nobody gets two answers." : "The automation keeps answering.")}
          {p === "telegram" && branch("rem", c.reminder.on ? `${DAYS[c.reminder.day]} reminder, ${hourName(c.reminder.hour)}` : "Weekly reminder", c.reminder.on ? "Only to people who said yes, and they can stop it." : "Off. Tap to set one up.")}
        </div>
      </div>}
      {publicOnly && <div className="fx-cols two">
        <Threads key={live?.n ?? 0} links={links} watch={`${JSON.stringify(c)}${conn}`} pulse={live?.n ?? 0} />
        <div><p className="fx-cap">{p === "threads" ? "Your post starts a conversation" : "Comments on your video"}</p><button type="button" id="f-trigger" className={`fx-pc${S("trigger")}`} onClick={() => pick("trigger")}>{post}<div className="grid gap-4 p-5"><Comment id="f-c0" who="Tolu Ade">{hit(sample)}</Comment><Comment id="f-c1" who="Kunle B.">Does this work for a gym as well?</Comment><Comment id="f-c2" who="freecashnow">Click my profile for $$$</Comment></div></button></div>
        <div><p className="fx-cap">Each one gets the right treatment</p>
          <button type="button" id="f-public" className={`fx-pc pad${S("public")}`} onClick={() => pick("public")}><span className="fx-b mb-2.5 block">Tolu used your word</span><Comment who={who} avatar={target?.avatar}>{publicSay || "Tap to write the reply"}</Comment><span className="fx-s fx-g mt-2.5 block">{p === "youtube" && c.waitMinutes ? `Goes out after about ${c.waitMinutes} minutes, like a person would` : "Goes out by itself"}</span></button>
          {branch("rules", "Kunle asked a real question", c.keepQuestions ? "Kept for you on the results page." : "Left alone. Tap to keep questions like this.", "ques")}
          {branch("rules", "The third one is spam", c.holdSpam ? (p === "youtube" ? "Held for review, so viewers never see it." : "Hidden from your thread.") : "Left where it is. Tap to hide spam.", "spam")}</div>
        <div><p className="fx-cap">Good to know</p>
          <div className="fx-pc pad" style={{ cursor: "default" }}><span className="fx-b block">{p === "youtube" ? "YouTube has no private messages" : "Replies stay public"}</span><span className="fx-s fx-g mt-0.5 block">{p === "youtube" ? "So the reply carries the value, and the link lives in your description." : "Threads does not let apps send private messages, so links go in the reply."}</span></div>
          {branch("rules", `Up to ${c.perDay} replies a day`, p === "youtube" ? "YouTube gives a free daily allowance. We stop early so your uploads still work." : "We stop there, so the account always looks human.", "cap")}</div>
      </div>}
      {desk && <div className="fx-cols two">
        <Threads key={live?.n ?? 0} links={links} watch={`${JSON.stringify(c)}${conn}`} pulse={0} />
        <div><p className="fx-cap">{p === "x" ? "Someone mentions you" : "Someone comments on your company post"}</p><button type="button" id="f-trigger" className={`fx-pc${S("trigger")}`} onClick={() => pick("trigger")}>{p === "linkedin" && post}<div className="p-5"><Comment who="Ngozi Eze">{p === "x" ? "Who handles this for small brands in Lagos?" : "Do you handle this for B2B brands too?"}</Comment></div></button></div>
        <div><p className="fx-cap">A reply is waiting for your thumb</p><button type="button" id="f-desk" className={`fx-pc${S("desk")}`} onClick={() => pick("desk")}>{deskCard()}</button></div>
        <div><p className="fx-cap">Then a person decides</p>{branch("desk", "You always press Send", "Every reply waits under Conversations until someone sends it, edits it or leaves it.", "ping")}<div id="f-why" className="fx-pc pad" style={{ cursor: "default" }}><span className="fx-b block">{p === "x" ? "Why it is off" : "Why it is not automatic"}</span><span className="fx-s fx-g mt-0.5 block">{p === "x" ? "X charges for every read and reply. Your setup is saved for when you want it." : "LinkedIn does not allow automatic comments. This way your page stays safe."}</span></div></div>
      </div>}
      {!desk && <form className="fx-try" onSubmit={(e) => { e.preventDefault(); play(say || sample || "Hello"); }}>
        <span className="fx-b">Pretend to be a customer</span><input value={say} onChange={(e) => setSay(e.target.value)} placeholder={live?.session.step.at === "asking" ? "Type your answer" : sample ? `Try: ${sample}` : "Say hello"} aria-label="Type what a customer would say" />
        {v && <span className="fx-row fx-s" style={{ gap: 9, maxWidth: 360 }} role="status"><Check ok={v.ok}>{v.text}</Check></span>}
        <button className="fx-btn k sm">Play it</button>{live && <button type="button" className="fx-btn t sm" onClick={() => setPlayed(null)}>Start again</button>}
      </form>}
    </div>
  );

  const b = sel.startsWith("b:") ? buttons.find((x) => `b:${x.id}` === sel) : undefined;
  const editor = (
    <>
      <div className="fx-row fx-close"><span className="fx-sp" /><button type="button" className="fx-btn w sm" onClick={() => setOpen(false)}>Done</button></div>
      {sel === "trigger" && <><h2>What sets it off</h2>
        {p === "whatsapp" && <div className="grid gap-2.5">{([["first", "Their first message", "A new customer"], ["word", "A certain word", "Like “price”"], ["after_hours", "After hours", "Only when you are closed"], ["any", "Any message", "Every time they start again"]] as const).map(([w, t, x]) => <Choice key={w} on={c.trigger.when === w} onClick={() => { trig({ kind: "message", when: w }); setNight(w === "after_hours"); }} title={t} text={x} />)}</div>}
        {p === "telegram" && <div className="grid gap-2.5"><Choice on={c.trigger.kind === "start"} onClick={() => trig({ kind: "start" })} title="They open your bot" text="From your link, channel or QR code" /><Choice on={c.trigger.kind === "message"} onClick={() => trig({ kind: "message", when: "word" })} title="They send a word" /><Choice on={c.trigger.kind === "join"} onClick={() => trig({ kind: "join" })} title="They join your group" text="Make the bot an admin of the group first" /></div>}
        {(p === "facebook" || p === "tiktok") && <div className="grid gap-2.5"><Choice on={comment} onClick={() => trig({ kind: "comment" })} title="A comment" /><Choice on={c.trigger.kind === "message"} onClick={() => trig({ kind: "message", when: "word" })} title="A message" text={p === "facebook" ? "In Messenger" : "In TikTok messages"} /></div>}
        {p === "x" && <div className="grid gap-2.5"><Choice on={c.trigger.kind === "mention"} onClick={() => trig({ kind: "mention" })} title="Someone mentions you" /><Choice on={comment} onClick={() => trig({ kind: "comment" })} title="Someone replies to your post" /></div>}
        {!desk && (comment || (c.trigger.kind === "message" && c.trigger.when === "word")) && <div><span className="fx-lab">Words to listen for</span>{words}<p className="fx-s fx-g mt-2">People rarely type just PRICE. Add the ways they really ask.</p></div>}
        {comment && p !== "x" && <div><span className="fx-lab">Which {thing}s</span><div className="[&_.fx-grid]:!grid-cols-1">{scope}</div></div>}
        {c.trigger.kind === "start" && target?.handle && <div><span className="fx-lab">Your start link</span><div className="fx-row rounded-xl bg-[#F0F0F0] px-4 py-3"><span className="fx-sp break-all">t.me/{target.handle.replace(/^@/, "")}?start=hello</span><button type="button" className="fx-link" onClick={() => void navigator.clipboard?.writeText(`https://t.me/${target.handle.replace(/^@/, "")}?start=hello`)}>Copy</button></div></div>}
        {chat && comment && <div><Opt title="One message for each person" text="Nothing more, even if they comment again" on={c.once} onChange={(x) => edit((d) => { d.once = x; })} /><Opt title="Skip angry comments" text="A person should answer those" on={c.skipAngry} onChange={(x) => edit((d) => { d.skipAngry = x; })} /><Opt title="Hide spam" text="Links, crypto and fake giveaways" on={c.holdSpam} onChange={(x) => edit((d) => { d.holdSpam = x; })} /><Opt title="Keep real questions" text="They show on the results page" on={c.keepQuestions} onChange={(x) => edit((d) => { d.keepQuestions = x; })} /></div>}
      </>}
      {sel === "public" && <><h2>The public reply</h2>{replies(6, "{first_name}, I just sent you a message.")}{p === "youtube" && <Field label="Wait before replying"><select className="fx-in" value={c.waitMinutes} onChange={(e) => edit((d) => { d.waitMinutes = Number(e.target.value); })}>{[0, 3, 6, 10, 15, 30].map((m) => <option key={m} value={m}>{m ? `About ${m} minutes` : "As soon as we see it"}</option>)}</select></Field>}</>}
      {sel === "message" && <><h2>{night && c.message.afterHours ? "When you are closed" : "The first message"}</h2>
        {p === "whatsapp" && c.trigger.when !== "after_hours" && <span className="fx-seg self-start"><button type="button" aria-pressed={!night} onClick={() => setNight(false)}>Open</button><button type="button" aria-pressed={night} onClick={() => setNight(true)}>Closed</button></span>}
        {night && p === "whatsapp" && c.trigger.when !== "after_hours" ? <><Message label="Message when closed" rows={5} value={c.message.afterHours} placeholder={`Hello {first_name}, we open at ${hourName(c.hours.from)}. Tell me what you need and the team will pick it up first thing.`} onChange={(x) => edit((d) => { d.message.afterHours = x; })} /><p className="fx-s fx-g">Leave it empty and they get the same message as in the day.</p></> : <Message label="Message" rows={6} max={p === "whatsapp" ? 1000 : 3500} value={c.message.text} placeholder="Hi {first_name}, what can we do for you?" onChange={(x) => edit((d) => { d.message.text = x; })} />}
        <div><span className="fx-lab">Buttons they can tap</span><div className="grid gap-2.5">{buttons.map((x, i) => <div key={x.id} className="fx-row" style={{ gap: 8 }}><input className="fx-in" value={x.label} maxLength={20} aria-label={`Button ${i + 1}`} placeholder="Words on the button" onChange={(e) => btn(x.id, { label: e.target.value })} /><button type="button" className="fx-link fx-s" onClick={() => setSel(`b:${x.id}`)}>Path</button></div>)}{buttons.length < 6 && <button type="button" className="fx-btn w sm justify-self-start" onClick={() => edit((d) => { d.message.buttons.push({ id: newId(), label: "", then: "reply", text: "", url: "", questions: [] }); })}>Add a button</button>}</div>{p === "whatsapp" && buttons.length > 3 && <p className="fx-s fx-g mt-2">With more than three, WhatsApp shows them as a list.</p>}</div>
        {linkFields}{(p === "telegram" || p === "whatsapp") && fileFields}</>}
      {sel === "hours" && <><h2>When you are open</h2>{hours}<div><span className="fx-lab">The message when you are closed</span><Message label="Message when closed" rows={4} value={c.message.afterHours} placeholder={`Hello {first_name}, we open at ${hourName(c.hours.from)}. Tell me what you need.`} onChange={(x) => edit((d) => { d.message.afterHours = x; })} /></div></>}
      {b && <><h2>{b.label || "New button"}</h2><Field label="Words on the button"><input className="fx-in" value={b.label} maxLength={20} placeholder="Get a price" onChange={(e) => btn(b.id, { label: e.target.value })} /></Field>
        <div><span className="fx-lab">When they tap it</span><div className="grid gap-2">{(Object.keys(THEN) as FlowButton["then"][]).filter((t) => t !== "file" || p === "telegram" || p === "whatsapp").map((t) => <Choice key={t} on={b.then === t} onClick={() => btn(b.id, { then: t, ...(t === "ask" && !b.questions.length ? { questions: [""] } : {}) })} title={THEN[t]} />)}</div></div>
        {b.then === "ask" ? <div><span className="fx-lab">Questions, one at a time</span><div className="grid gap-2.5">{b.questions.map((q, i) => <div key={i} className="fx-row" style={{ gap: 8 }}><input className="fx-in" value={q} maxLength={200} aria-label={`Question ${i + 1}`} placeholder="What would you like to order?" onChange={(e) => btn(b.id, { questions: b.questions.map((y, j) => (j === i ? e.target.value : y)) })} />{b.questions.length > 1 && <button type="button" className="fx-link fx-s" aria-label={`Remove question ${i + 1}`} onClick={() => btn(b.id, { questions: b.questions.filter((_, j) => j !== i) })}>Remove</button>}</div>)}{b.questions.length < 5 && <button type="button" className="fx-btn w sm justify-self-start" onClick={() => btn(b.id, { questions: [...b.questions, ""] })}>Add a question</button>}</div></div>
          : <div><span className="fx-lab">{b.then === "person" ? "What they see while they wait" : "The reply"}</span><Message label="Reply" rows={3} value={b.text} placeholder={b.then === "person" ? `Thank you. ${c.handTo || "Someone from the team"} will reply here shortly.` : b.then === "reply" ? "Write what they get" : "Here you go."} onChange={(x) => btn(b.id, { text: x })} /></div>}
        {(b.then === "link" || b.then === "file") && <Field label={b.then === "file" ? "File link" : "Link"}><input className="fx-in" type="url" value={b.url} placeholder="https://" onChange={(e) => btn(b.id, { url: e.target.value })} /></Field>}
        {(b.then === "ask" || b.then === "person") && <div><span className="fx-lab">Who takes over?</span>{hand}</div>}
        <button type="button" className="fx-link self-start" onClick={() => { edit((d) => { d.message.buttons = d.message.buttons.filter((x) => x.id !== b.id); }); setSel("message"); }}>Remove this button</button></>}
      {sel === "quiet" && <><h2>If they go quiet</h2><Opt title="Send one nudge" text="Only once, and only if they have not replied" on={c.nudge.on} onChange={(x) => edit((d) => { d.nudge.on = x; if (x && !d.nudge.text) d.nudge.text = "Hi {first_name}, are you still there? I am here if you need anything."; })} />{c.nudge.on && <><Field label={`After ${c.nudge.hours} hour${c.nudge.hours === 1 ? "" : "s"}`}><input type="range" min={1} max={22} value={c.nudge.hours} className="w-full accent-black" onChange={(e) => edit((d) => { d.nudge.hours = Number(e.target.value); })} /></Field><Message label="Nudge" rows={3} max={600} value={c.nudge.text} onChange={(x) => edit((d) => { d.nudge.text = x; })} /></>}<p className="fx-s fx-g">{p === "facebook" && comment ? "Facebook allows one message until they answer, so the nudge only goes to people who replied." : p === "telegram" ? "People can send /stop at any time." : "It stays inside the hours the platform allows a free reply."}</p></>}
      {sel === "hand" && <><h2>When a person joins</h2><Opt title="Stop when a person replies" text="So nobody gets two answers" on={c.stopForPerson} onChange={(x) => edit((d) => { d.stopForPerson = x; })} /><div><span className="fx-lab">Who takes over?</span>{hand}</div></>}
      {sel === "rem" && <><h2>Weekly reminder</h2><Opt title="Send a reminder every week" text="The bot asks first. Only people who say yes get it." on={c.reminder.on} onChange={(x) => edit((d) => { d.reminder.on = x; if (x && !d.reminder.text) d.reminder.text = "Hi {first_name}, take ten minutes tonight and plan your week."; })} />{c.reminder.on && <><div className="grid grid-cols-2 gap-3"><Field label="Day"><select className="fx-in" value={c.reminder.day} onChange={(e) => edit((d) => { d.reminder.day = Number(e.target.value); })}>{DAYS.map((x, i) => <option key={x} value={i}>{x}</option>)}</select></Field><Field label="Time"><select className="fx-in" value={c.reminder.hour} onChange={(e) => edit((d) => { d.reminder.hour = Number(e.target.value); })}>{Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{hourName(i)}</option>)}</select></Field></div><Message label="Reminder" rows={3} max={600} value={c.reminder.text} onChange={(x) => edit((d) => { d.reminder.text = x; })} /></>}</>}
      {sel === "rules" && <><h2>The rest of the comments</h2><div><Opt title="Keep real questions" text="They wait on the results page for you" on={c.keepQuestions} onChange={(x) => edit((d) => { d.keepQuestions = x; })} /><Opt title={p === "youtube" ? "Hold spam" : "Hide spam"} text="Links, crypto and fake giveaways" on={c.holdSpam} onChange={(x) => edit((d) => { d.holdSpam = x; })} /><Opt title="Skip angry comments" text="A person should answer those" on={c.skipAngry} onChange={(x) => edit((d) => { d.skipAngry = x; })} /><Opt title="One reply for each person" on={c.once} onChange={(x) => edit((d) => { d.once = x; })} /></div><Field label={`Most replies in a day: ${c.perDay}`}><input type="range" min={10} max={p === "youtube" ? 150 : 500} step={10} value={Math.min(c.perDay, p === "youtube" ? 150 : 500)} className="w-full accent-black" onChange={(e) => edit((d) => { d.perDay = Number(e.target.value); })} /></Field></>}
      {sel === "desk" && <><h2>How replies should sound</h2><div className="grid gap-2.5">{(["warm", "expert", "straight"] as const).map((t) => <Choice key={t} on={c.desk.tone === t && !c.desk.draft} onClick={() => edit((d) => { d.desk.tone = t; d.desk.draft = ""; })} title={TONES[t][0]} text={TONES[t][1]} />)}</div><div><span className="fx-lab">Or write the starting reply yourself</span><Message label="Starting reply" rows={4} value={c.desk.draft} placeholder={DRAFT[c.desk.tone]} onChange={(x) => edit((d) => { d.desk.draft = x; })} /></div><p className="fx-s fx-g">This is only a start. Whoever sends it can change every word.</p></>}
      {checks}
    </>
  );
  return (
    <div className="fx fx-bd">{top}<div className="fx-wk">{stage}{open && <div className="fx-veil" onClick={() => setOpen(false)} />}<aside className="fx-ed" data-open={open} aria-label="Edit">{editor}</aside></div>
      {asking && <AskCheck busy={busy === "review"} onClose={() => setAsking(false)} onSend={(w) => save("review", w)} />}</div>
  );
}

const heardText = (lines: Line[], typed: string) => typed || lines.find((l): l is Extract<Line, { from: "them" }> => l.from === "them")?.text || "";

/** Same questions the server asks before turning on, answered while typing. */
function missingHere(p: FlowPlatform, c: FlowConfig, conn: string): string | null {
  const t = c.trigger;
  if (!conn) return "Choose the account first";
  if (p === "x") return null;
  if ((t.kind === "comment") && t.scope === "post" && !t.postId) return `Choose the ${THING[p]} from your feed`;
  if (p === "linkedin") return null;
  if ((t.kind === "comment" || (t.kind === "message" && t.when === "word")) && !t.anyWord && !t.words.length) return "Add at least one word";
  if (PUBLIC_ONLY.includes(p)) return c.publicReplies.some((r) => r.trim()) ? null : "Write the reply";
  if (!c.message.text.trim()) return "Write the message";
  for (const b of c.message.buttons) {
    if (!b.label.trim()) return "One button has no words on it";
    if ((b.then === "link" || b.then === "file") && !b.url) return `“${b.label}” needs a link`;
    if (b.then === "ask" && !b.questions.some((q) => q.trim())) return `“${b.label}” needs a question`;
    if (b.then === "reply" && !b.text.trim()) return `“${b.label}” needs a reply`;
  }
  return null;
}

function EasyPhone({ comment, chat, label }: { comment: React.ReactNode; chat: React.ReactNode; label: string }) {
  const [tab, setTab] = useState<"c" | "m">("m");
  if (!comment) return <>{chat}</>;
  return <>{tab === "c" ? comment : chat}<span className="fx-seg" style={{ background: "#DEDEDE" }}><button type="button" aria-pressed={tab === "c"} onClick={() => setTab("c")}>Comments</button><button type="button" aria-pressed={tab === "m"} onClick={() => setTab("m")}>{label}</button></span></>;
}
