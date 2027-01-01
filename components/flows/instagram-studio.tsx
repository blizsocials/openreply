"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import { Ask, AskCheck, Back, Check, Choice, Comment, Field, Logo, Message, ModeSwitch, Opt, Phone, Threads, Words, type Line, type Mode } from "@/components/flows/ui";
import CampaignPreview, { type PreviewTab } from "@/components/campaign-preview";
import PostPicker from "@/components/post-picker";
import type { AccountOption } from "@/components/account-select";
import { matchKeywords } from "@/lib/utils/keyword-matcher";

/** Instagram automation screens. The state and the saving live in campaign-builder.tsx. */
export type IgState = {
  name: string; accountId: string; scope: "specific" | "any" | "next"; postId: string | null; postUrl: string | null; postThumb: string | null; postCaption: string;
  anyWord: boolean; words: string[]; wholeWord: boolean; fromDms: boolean; publicOn: boolean; replies: string[]; openingOn: boolean; opening: string; openingButton: string;
  message: string; link: string; linkLabel: string; secondOn: boolean; second: string; secondLabel: string; follow: boolean; followText: string; followButton: string; laterOn: boolean; later: string; laterMinutes: number;
};
type Setters = { [K in Exclude<keyof IgState, "postId" | "postUrl" | "postThumb" | "postCaption">]: (v: IgState[K]) => void };
type Props = {
  s: IgState; set: Setters; accounts: AccountOption[]; username: string; avatarUrl: string | null; usedPosts: Record<string, string>; taken: { word: string; name: string; post: string | null }[];
  onPost: (id: string, url?: string, thumb?: string, caption?: string) => void; mode: Mode; onMode: (m: Mode) => void; tab: PreviewTab; onTab: (t: PreviewTab) => void;
  editing: boolean; live: boolean; saving: boolean; error: string | null; note: string; clearError: () => void; importing: { now: number; total: number; last: boolean; skip: () => void } | null;
  asking: boolean; setAsking: (v: boolean) => void; submit: (on: boolean, review?: string) => void; back: () => void;
};
const TOKEN = "{username}";
const FOLLOW = "It is ready for you 💛 I send it to people who follow this page. Already following? Just tap the button. If not, follow first, then tap it and it comes straight away.";
const name = (t: string) => t.replaceAll("{username}", "tolu.beauty").replaceAll("{link}", "").trim();

export default function InstagramStudio(p: Props) {
  const { s, set, username, avatarUrl, mode } = p;
  const [sel, setSel] = useState("trigger");
  const [open, setOpen] = useState(false);
  const [say, setSay] = useState("");
  const [played, setPlayed] = useState<{ text: string; n: number } | null>(null);
  const pick = (x: string) => { setSel(x); setOpen(true); };
  const word = s.anyWord ? "Love this!" : `${s.words[0] ?? "link"} please`;

  const clash = s.anyWord ? undefined : p.taken.find((t) => s.words.some((w) => w.toLowerCase() === t.word) && (t.post === null || s.scope !== "specific" || t.post === s.postId));
  const need = !s.accountId ? "Connect an Instagram account first" : s.scope === "specific" && !s.postId ? "Choose the post or reel" : !s.anyWord && !s.words.length ? "Add at least one word" : !s.message.trim() ? "Write the message" : s.openingOn && (!s.opening.trim() || !s.openingButton.trim()) ? "The opening message needs words and a button" : s.link && !/^https?:\/\/\S+\.\S+/i.test(s.link) ? "The link must start with https://" : null;
  const versions = s.replies.filter((r) => r.trim());
  const checks = (
    <div><span className="fx-lab">Before it goes live</span><div className="grid gap-2.5">
      <Check ok={!need}>{need ?? "Nothing is missing"}</Check>
      {!s.anyWord && s.words.length > 0 && <Check ok={!clash}>{clash ? `“${clash.name}” already answers the word “${clash.word}”. Instagram allows one private reply to a comment.` : "No other automation uses these words"}</Check>}
      {/\[[^\]]{3,}\]/.test(s.message) && <Check ok={false}>Some words are still in [square brackets]. Replace them with yours.</Check>}
      {s.publicOn && versions.length === 1 && <Check ok={false}>One public reply. Add another so it never looks copied.</Check>}
      {s.anyWord && s.fromDms && <Check ok={false}>Every message to this account will get this reply. Use it with care.</Check>}
    </div></div>
  );

  /* ---------- shared fields ---------- */
  const picker = s.scope === "specific" && <div className="mt-3 rounded-2xl border-[1.5px] border-[#CFCFCF] p-3"><PostPicker selectedPostId={s.postId} instagramAccountId={s.accountId} usedPostIds={p.usedPosts} onSelect={p.onPost} /></div>;
  const scope = (cols: string) => <><div className={`fx-grid ${cols}`}>
    <Choice on={s.scope === "specific"} onClick={() => set.scope("specific")} title="This post" text={s.scope === "specific" && s.postId ? s.postCaption.slice(0, 40) || "Chosen" : "Pick it from your feed"} img={s.scope === "specific" ? s.postThumb : null} />
    <Choice on={s.scope === "any"} onClick={() => set.scope("any")} title="Any post" text="Every post and reel" />
    <Choice on={s.scope === "next"} onClick={() => set.scope("next")} title="My next post" text="Starts when you publish" />
  </div>{picker}</>;
  const words = <div className="grid gap-3">{!s.anyWord && <Words words={s.words} onChange={set.words} max={10} />}<div className="fx-row fx-wrap"><button type="button" className="fx-pill soft" aria-pressed={s.anyWord} onClick={() => set.anyWord(!s.anyWord)}>{s.anyWord ? "Any word at all" : "Or any word"}</button>{s.anyWord && <span className="fx-s fx-g">Everyone gets an answer. Tap to go back to chosen words.</span>}</div></div>;
  const replies = (max: number) => <div className="grid gap-3">{s.replies.slice(0, Math.max(max, s.replies.length)).map((r, i) => <div key={i}><Message label={`Public reply ${i + 1}`} token={TOKEN} rows={2} value={r} placeholder="Sent! Check your messages, {username}" onChange={(v) => set.replies(s.replies.map((x, j) => (j === i ? v : x)))} />{s.replies.length > 1 && <button type="button" className="fx-link fx-s" onClick={() => set.replies(s.replies.filter((_, j) => j !== i))}>Remove this one</button>}</div>)}{s.replies.length < max && <button type="button" className="fx-btn w sm justify-self-start" onClick={() => set.replies([...s.replies, ""])}>Add another version</button>}<p className="fx-s fx-g">We take turns between them, so it never looks copied.</p></div>;
  const link = <div className="grid gap-3 sm:grid-cols-[1fr_190px]"><Field label="Link"><input className="fx-in" type="url" value={s.link} placeholder="https://" onChange={(e) => set.link(e.target.value)} /></Field><Field label="Words on the button"><input className="fx-in" maxLength={20} value={s.linkLabel} placeholder="Open link" onChange={(e) => set.linkLabel(e.target.value)} /></Field></div>;
  const gate = <><div className="fx-grid g2"><Choice on={!s.follow} onClick={() => set.follow(false)} title="Everyone" text="Best for giveaways and price lists" /><Choice on={s.follow} onClick={() => set.follow(true)} title="Followers only" text="They follow first, then it is sent" /></div>{s.follow && <div className="mt-3 grid gap-3"><Message label="Follow message" token={TOKEN} rows={3} value={s.followText} placeholder={FOLLOW} onChange={set.followText} /><Field label="Words on the button"><input className="fx-in" maxLength={20} value={s.followButton} onChange={(e) => set.followButton(e.target.value)} /></Field></div>}</>;

  const actions = <>
    {p.importing && <button type="button" className="fx-btn w sm" disabled={p.saving} onClick={p.importing.skip}>{p.importing.last ? "Skip and finish" : "Skip this one"}</button>}
    {p.live ? <button type="button" className="fx-btn w sm" disabled={p.saving} onClick={() => p.submit(false)}>Pause</button> : <><button type="button" className="fx-btn w sm" disabled={p.saving} onClick={() => p.setAsking(true)}>Send to be checked</button><button type="button" className="fx-btn w sm" disabled={p.saving} onClick={() => p.submit(false)}>Save</button></>}
    <button type="button" className="fx-btn" disabled={p.saving} onClick={() => p.submit(true)}>{p.saving ? "Saving…" : p.live ? "Save changes" : "Turn on"}</button></>;
  const top = (
    <div className="fx-top"><Back onClick={p.back} /><Logo id="instagram" size={27} />
      <input className="fx-title" value={s.name} maxLength={100} placeholder="Name it" aria-label="Name of this automation" onChange={(e) => set.name(e.target.value)} />
      <span className={`fx-pick soft${p.accounts.length > 1 ? "" : " plain"}`} style={{ padding: "calc(7px*var(--k)) calc(14px*var(--k))", fontWeight: 500, fontSize: "calc(15px*var(--f))" }}><span>@{username}</span>{p.accounts.length > 1 && <select value={s.accountId} aria-label="Instagram account" onChange={(e) => set.accountId(e.target.value)}>{p.accounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}</select>}</span>
      <span className="fx-sp" /><ModeSwitch mode={mode} onChange={(m) => { setOpen(false); p.onMode(m); }} /><span className="fx-sp" />
      <div className="fx-row fx-wrap fx-acts" style={{ gap: 9 }}>{actions}</div>
      {p.importing && <p className="fx-note fx-s w-full">From your file, {p.importing.now} of {p.importing.total}. Choose the reel, change anything, then save to open the next one.</p>}
      {p.error && <p className="fx-note bad fx-s w-full" role="alert">{p.error}</p>}
      {p.note && <p className="fx-note ok fx-s w-full" role="status">{p.note}</p>}
    </div>
  );
  const ask = p.asking && <AskCheck busy={p.saving} onClose={() => p.setAsking(false)} onSend={(w) => p.submit(false, w)} />;

  /* ---------- EASY: the setup the team already knows ---------- */
  if (mode === "easy") return (
    <div className="fx fx-bd">{top}<div className="fx-ez">
      <div className="fx-ezf">
        <Ask title="When someone comments on">{scope("g3")}</Ask>
        <Ask title="And the comment has">{words}<div className="mt-3"><Opt title={s.anyWord ? "Also answer every message" : "Also answer when someone sends these words in a message"} on={s.fromDms} onChange={set.fromDms} /></div></Ask>
        <Ask title="They will get"><Message label="Message" token={TOKEN} rows={4} value={s.message} placeholder="Hi {username}, here is the link you asked for." onChange={set.message} /><div className="mt-4">{link}</div></Ask>
        <Ask title="Everyone will see this under the comment"><Opt title="Answer in public too" on={s.publicOn} onChange={set.publicOn} />{s.publicOn && <div className="mt-2">{replies(3)}</div>}</Ask>
        <Ask title="Who can get the link?">{gate}</Ask>
        {checks}
        <div className="fx-more"><div className="min-w-[calc(200px*var(--k))] flex-1"><span className="fx-b">Want an opening message, a second link or a thank you later?</span><div className="fx-s" style={{ color: "#CFCFCF" }}>Your answers here come with you, and you can switch back any time.</div></div><button type="button" className="fx-btn" onClick={() => p.onMode("detailed")}>Open Detailed</button></div>
      </div>
      <div className="fx-ezp"><div className="fx-old-ph"><CampaignPreview tab={p.tab} onTabChange={p.onTab} username={username} avatarUrl={avatarUrl} postThumb={s.postThumb} caption={s.postCaption} sampleComment={s.words[0] ?? ""} dmTriggerEnabled={s.fromDms} publicReplyEnabled={s.publicOn} publicReplyMessage={name(versions[0] ?? "")} openingDmEnabled={s.openingOn} openingDmMessage={name(s.opening)} openingDmButtonLabel={s.openingButton} revealMessage={name(s.message)} hasLink={!!s.link.trim()} linkButtonLabel={s.linkLabel || "Open link"} linkUrl={s.link.trim() || undefined} hasSecondLink={s.secondOn && !!s.second.trim()} secondLinkButtonLabel={s.secondLabel || "Open link"} requireFollow={s.follow} followPromptMessage={name(s.followText)} followPromptButtonLabel={s.followButton || "I'm following, send it"} followUpEnabled={s.laterOn} followUpMessage={name(s.later)} followUpDelayMinutes={s.laterMinutes} /></div></div>
    </div>{ask}</div>
  );

  /* ---------- DETAILED ---------- */
  const hit = played ? (s.anyWord ? { matched: true, matchedKeyword: null } : matchKeywords(played.text, s.words, s.wholeWord)) : { matched: true, matchedKeyword: null };
  const heard = played?.text ?? word;
  const lines: Line[] = [];
  if (hit.matched && s.message.trim()) {
    if (s.openingOn && s.opening.trim()) lines.push({ from: "us", out: { text: name(s.opening), buttons: [{ id: "o", label: s.openingButton || "Send it" }] } }, { from: "them", text: s.openingButton || "Send it" });
    if (s.follow) lines.push({ from: "us", out: { text: name(s.followText || FOLLOW), buttons: [{ id: "f", label: s.followButton || "I'm following, send it" }] } }, { from: "them", text: s.followButton || "I'm following, send it" });
    lines.push({ from: "us", out: { text: name(s.message), ...(s.link ? { link: { url: s.link, label: s.linkLabel || "Open link" } } : {}), ...(s.secondOn && s.second ? { buttons: [{ id: "2", label: s.secondLabel || "Open link" }] } : {}) } });
    if (s.laterOn && s.later.trim()) lines.push({ from: "us", out: { text: name(s.later) } });
  }
  const mark = (t: string) => { const w = s.words.find((x) => t.toLowerCase().includes(x.toLowerCase())); if (!w || s.anyWord) return t; const i = t.toLowerCase().indexOf(w.toLowerCase()); return <>{t.slice(0, i)}<mark>{t.slice(i, i + w.length)}</mark>{t.slice(i + w.length)}</>; };
  const S = (x: string) => (sel === x ? " sel" : "");
  const branch = (x: string, title: string, text: string) => <button type="button" id={`g-${x}`} className={`fx-pc pad${S(x)}`} onClick={() => pick(x)}><span className="fx-b block">{title}</span><span className="fx-s fx-g mt-0.5 block">{text}</span></button>;
  const editor = <>
    <div className="fx-row fx-close"><span className="fx-sp" /><button type="button" className="fx-btn w sm" onClick={() => setOpen(false)}>Done</button></div>
    {sel === "trigger" && <><h2>What sets it off</h2><div><span className="fx-lab">Words to listen for</span>{words}</div>{!s.anyWord && <Opt title="Also match parts of a word" text="“link” also answers “links”" on={!s.wholeWord} onChange={(v) => set.wholeWord(!v)} />}<div><span className="fx-lab">Which posts</span>{scope("")}</div></>}
    {sel === "public" && <><h2>The public reply</h2><Opt title="Answer in public too" text="Shows others that you respond" on={s.publicOn} onChange={set.publicOn} />{s.publicOn && replies(10)}</>}
    {sel === "message" && <><h2>The private message</h2>
      <div><Opt title="Open with a question first" text="They tap a button, then the rest is sent" on={s.openingOn} onChange={set.openingOn} />{s.openingOn && <div className="mb-3 grid gap-3"><Message label="Opening message" token={TOKEN} rows={3} value={s.opening} placeholder="Hi {username}, thank you for asking. Shall I send it?" onChange={set.opening} /><Field label="Words on the button"><input className="fx-in" maxLength={64} value={s.openingButton} placeholder="Yes, send it" onChange={(e) => set.openingButton(e.target.value)} /></Field></div>}</div>
      <div><span className="fx-lab">Who can get it?</span>{gate}</div>
      <div><span className="fx-lab">The message with the link</span><Message label="Message" token={TOKEN} rows={4} value={s.message} placeholder="Hi {username}, here it is." onChange={set.message} /></div>{link}
      <div><Opt title="A second link" text="Another button under the first" on={s.secondOn} onChange={set.secondOn} />{s.secondOn && <div className="grid gap-3"><Field label="Second link"><input className="fx-in" type="url" value={s.second} placeholder="https://" onChange={(e) => set.second(e.target.value)} /></Field><Field label="Words on the button"><input className="fx-in" maxLength={20} value={s.secondLabel} onChange={(e) => set.secondLabel(e.target.value)} /></Field></div>}</div></>}
    {sel === "later" && <><h2>A message later</h2><Opt title="Send a thank you after the link" on={s.laterOn} onChange={set.laterOn} />{s.laterOn && <><Message label="Later message" token={TOKEN} rows={4} value={s.later} placeholder="Hi {username}, did it open well for you?" onChange={set.later} /><Field label="Minutes after they get the link"><input className="fx-in" type="number" min={0} max={1440} value={s.laterMinutes} onChange={(e) => set.laterMinutes(Math.max(0, Math.min(1440, Math.floor(Number(e.target.value) || 0))))} /></Field><p className="fx-s fx-g">Up to 24 hours, which is as long as Instagram allows.</p></>}</>}
    {sel === "dms" && <><h2>Start from messages too</h2><Opt title={s.anyWord ? "Answer every message" : "Answer these words in messages"} text="No comment needed" on={s.fromDms} onChange={set.fromDms} /><p className="fx-g">Good for when you say “send me GLOW” in a story or a reel.</p></>}
    {checks}</>;
  return (
    <div className="fx fx-bd">{top}<div className="fx-wk"><div className="fx-stage">
      <div className="fx-cols">
        <Threads links={[["g-trigger", "g-public"], ["g-public", "g-message"], ["g-message", "g-seen"], ["g-message", "g-later"], ["g-message", "g-dms"]]} watch={JSON.stringify(s) + heard} pulse={played && hit.matched ? played.n : 0} />
        <div><p className="fx-cap">Someone comments on {s.scope === "specific" ? "this post" : s.scope === "next" ? "your next post" : "any post"}</p>
          <button type="button" id="g-trigger" className={`fx-pc${S("trigger")}`} onClick={() => pick("trigger")}>
            <span className="fx-row px-4 py-3" style={{ gap: 11 }}>{avatarUrl ? <img src={avatarUrl} alt="" className="fx-av" /> : <span className="fx-av">{username[0]?.toUpperCase()}</span>}<span className="fx-b truncate">{username}</span></span>
            
            {s.scope === "specific" && s.postThumb ? <img src={s.postThumb} alt="" className="h-[calc(240px*var(--k))] w-full object-cover" /> : <span className="mx-4 block rounded-xl bg-[#F0F0F0] px-4 py-7">{s.scope === "specific" ? "Tap to choose from your feed" : s.scope === "next" ? "Waiting for the next one you publish" : "Every post and reel on this account"}</span>}
            <span className="block p-4"><Comment who="tolu.beauty">{mark(heard)}</Comment></span>
          </button>
          <p className="fx-cap pl-12">Everyone sees this answer</p>
          <button type="button" id="g-public" className={`fx-pc pad${S("public")}`} onClick={() => pick("public")}>{s.publicOn && versions[0] && hit.matched ? <><Comment who={username} avatar={avatarUrl}>{name(versions[0])}</Comment>{versions.length > 1 && <span className="fx-s fx-g mt-2 block pl-11">One of {versions.length} versions, so it never looks copied</span>}</> : <span className="fx-g">Nothing in public. Tap to add an answer.</span>}</button></div>
        <div><p className="fx-cap">Only Tolu sees this message</p><button type="button" id="g-message" className={`fx-phb${S("message")}`} aria-label="Edit the message" onClick={() => pick("message")}><Phone net="instagram" name={username} avatar={avatarUrl} lines={lines} empty={played && !hit.matched ? "Nothing is sent for that comment." : "Tap to write the message"} /></button></div>
        <div><p className="fx-cap">What happens after</p>
          <div id="g-seen" className="fx-pc pad" style={{ cursor: "default" }}><span className="fx-b block">{s.link ? "She opens the link" : "She writes back"}</span><span className="fx-s fx-g mt-0.5 block">{s.link ? "We count it, so you see who opened it on the results page." : "Her message lands in your inbox."}</span></div>
          {branch("later", s.laterOn ? (s.laterMinutes ? `${s.laterMinutes} minutes later` : "Right after") : "A thank you later", s.laterOn ? name(s.later) || "Write the message" : "Off. Tap to add one.")}
          {branch("dms", "She sends the word in a message", s.fromDms ? "She gets the same answer, no comment needed." : "Nothing is sent. Tap to answer messages too.")}</div>
      </div>
      <form className="fx-try" onSubmit={(e) => { e.preventDefault(); setPlayed((x) => ({ text: say.trim() || word, n: (x?.n ?? 0) + 1 })); }}><span className="fx-b">Pretend to be a customer</span><input value={say} onChange={(e) => setSay(e.target.value)} placeholder={`Try: ${word}`} aria-label="Type what a customer would comment" />{played && <span className="fx-s" style={{ maxWidth: 360 }} role="status"><Check ok={hit.matched}>{hit.matched ? `${hit.matchedKeyword ? `“${hit.matchedKeyword}” is in there, so ` : ""}${hit.matchedKeyword ? "all" : "All"} of this runs.` : "None of your words are in there, so nothing is sent."}</Check></span>}<button className="fx-btn k sm">Play it</button></form>
    </div>{open && <div className="fx-veil" onClick={() => setOpen(false)} />}<aside className="fx-ed" data-open={open} aria-label="Edit">{editor}</aside></div>{ask}</div>
  );
}
