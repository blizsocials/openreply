"use client";

import { useEffect, useRef, useState } from "react";
import type { Block } from "@/lib/growth/email-render";
import { badLink } from "@/lib/growth/email-ready";
import { Grow, Icon } from "@/components/studio/kit";
import { emailPicture } from "./shared";

/** Small controls used on both kinds of email: where a tap goes, and which picture shows. */
const box = "h-11 min-w-0 flex-1 rounded-xl border border-[#D6D6D6] bg-white px-3 text-[14.5px] outline-none focus:border-[#0E0E0E]";
function LinkTo({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [v, setV] = useState(/\[|%5B|^https?:\/\/$/i.test(value) ? "" : value), missing = badLink(value);
  return <label className="flex min-w-0 flex-1 items-center gap-3 text-[14px]"><span className="shrink-0 font-medium">{label}</span><input value={v} inputMode="url" autoCapitalize="none" placeholder="Paste a link" onChange={(e) => { setV(e.target.value); const t = e.target.value.trim(); onChange(!t ? "https://" : /^(https?:\/\/|mailto:|tel:)/i.test(t) ? t : `https://${t}`); }} className={`${box} ${missing ? "!border-[#C9302C]" : ""}`} /></label>;
}
function SwapPicture({ onDone, label = "Change picture" }: { onDone: (url: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false), [bad, setBad] = useState("");
  return <span className="flex flex-wrap items-center gap-2"><label className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#0E0E0E] px-4 text-[14px] font-medium text-white focus-within:ring-2 focus-within:ring-black focus-within:ring-offset-2 hover:bg-[#2A2A2A] ${busy ? "opacity-60" : ""}`}><Icon n="photo" size={17} />{busy ? "Uploading" : label}<input type="file" accept="image/*" disabled={busy} className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setBusy(true); setBad(""); try { onDone(await emailPicture(f)); } catch (x) { setBad(x instanceof Error ? x.message : "That did not upload."); } finally { setBusy(false); } }} /></label>{bad && <span role="alert" className="text-[13.5px] text-[#8A1C1C]">{bad}</span>}</span>;
}

const showPicture = (i: HTMLImageElement, url: string) => { i.src = url; i.removeAttribute("height"); i.style.height = "auto"; };
const TEXTY = /^(TD|TH|P|DIV|SPAN|A|H1|H2|H3|H4|H5|H6|LI|B|STRONG|EM|I|FONT|CENTER)$/;
/** The outermost elements that hold words of their own, so a whole line is edited as one. */
function wordy(root: ParentNode): HTMLElement[] {
  const out: HTMLElement[] = [];
  const walk = (e: Element) => { const has = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.replace(/\u00a0/g, " ").trim()); if (has && TEXTY.test(e.tagName)) out.push(e as HTMLElement); else for (const c of e.children) walk(c); };
  for (const c of root.children) walk(c);
  return out;
}
const CSS = `:host{display:block}.fit{transform-origin:0 0}[contenteditable]{outline:2px solid transparent;outline-offset:3px;border-radius:3px;cursor:text;transition:outline-color .12s}[contenteditable]:hover{outline-color:rgba(14,14,14,.28)}[contenteditable]:focus{outline-color:#0E0E0E}img{cursor:pointer;transition:filter .12s}img:hover{filter:brightness(.86)}[data-on]{outline:3px solid #FFD701!important;outline-offset:3px}a{cursor:text}::highlight(bliz-gap){background:#FFE66B;color:#0E0E0E}`;

/**
 * A finished design, edited on the design itself: click the words and type,
 * click a picture to change it, click a button to say where it goes. Lives in
 * a shadow root so the email's own styles and ours never touch. The HTML was
 * cleaned on the server before it got here, and is cleaned again on saving.
 */
export function DesignCanvas({ html, onChange, readOnly, gapTurn }: { html: string; onChange: (html: string) => void; readOnly: boolean; gapTurn: number }) {
  const host = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement | null>(null), first = useRef(html), tell = useRef(onChange);
  const [pick, setPick] = useState<{ kind: "img" | "a"; el: HTMLElement; n: number } | null>(null);
  useEffect(() => { tell.current = onChange; });
  const report = useRef(() => {});
  useEffect(() => {
    const h = host.current; if (!h) return;
    const shadow = h.shadowRoot ?? h.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${CSS}</style><div class="fit"></div>`;
    const el = shadow.querySelector<HTMLDivElement>(".fit")!; el.innerHTML = first.current; root.current = el;
    const fit = () => { el.style.width = ""; el.style.transform = ""; h.style.height = ""; const w = Math.max(600, el.scrollWidth), k = Math.min(1, h.clientWidth / w); if (k < 1) { el.style.width = `${w}px`; el.style.transform = `scale(${k})`; h.style.height = `${el.offsetHeight * k}px`; } };
    fit(); const watch = new ResizeObserver(fit); watch.observe(h); el.querySelectorAll("img").forEach((i) => i.addEventListener("load", fit));
    const paint = () => { try { const all: Range[] = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) for (const m of (n.textContent ?? "").matchAll(/\[[^[\]\n]{2,90}\]/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); all.push(r); } const g = window as unknown as { Highlight?: new (...r: Range[]) => unknown }; const reg = (window.CSS as unknown as { highlights?: Map<string, unknown> }).highlights; if (g.Highlight && reg) reg.set("bliz-gap", new g.Highlight(...all)); } catch { /* older browser: the brackets still show */ } };
    paint();
    report.current = () => { const c = el.cloneNode(true) as HTMLElement; c.querySelectorAll("[contenteditable],[data-on],[spellcheck]").forEach((x) => { x.removeAttribute("contenteditable"); x.removeAttribute("data-on"); x.removeAttribute("spellcheck"); }); tell.current(c.innerHTML); paint(); fit(); };
    if (!readOnly) wordy(el).forEach((w) => { w.contentEditable = "true"; w.spellcheck = true; });
    const click = (e: Event) => { const t = e.composedPath()[0] as HTMLElement; const a = (e.target as HTMLElement).closest?.("a") ?? t.closest?.("a"); if (a) e.preventDefault(); if (readOnly) return; el.querySelectorAll("[data-on]").forEach((x) => x.removeAttribute("data-on")); const on = t.tagName === "IMG" ? t : a; if (on) { on.setAttribute("data-on", ""); setPick((p) => ({ kind: on.tagName === "IMG" ? "img" : "a", el: on as HTMLElement, n: (p?.n ?? 0) + 1 })); } else setPick(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); document.execCommand("insertLineBreak"); } if (e.key === "Escape") (shadow.activeElement as HTMLElement | null)?.blur(); };
    const paste = (e: ClipboardEvent) => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData?.getData("text/plain") ?? "").replace(/\s*\n\s*/g, " ")); };
    const input = () => report.current();
    el.addEventListener("click", click); el.addEventListener("keydown", key); el.addEventListener("paste", paste); el.addEventListener("input", input);
    return () => { watch.disconnect(); el.removeEventListener("click", click); el.removeEventListener("keydown", key); el.removeEventListener("paste", paste); el.removeEventListener("input", input); (window.CSS as unknown as { highlights?: Map<string, unknown> }).highlights?.delete("bliz-gap"); };
  }, [readOnly]);
  // "Next part to fill": puts the cursor on it with the bracket selected, so typing replaces it.
  useEffect(() => {
    const el = root.current; if (!gapTurn || !el) return;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const m = /\[[^[\]\n]{2,90}\]/.exec(n.textContent ?? ""); if (!m) continue; const e = n.parentElement!; const box = e.closest<HTMLElement>("[contenteditable]"); box?.focus({ preventScroll: true }); window.getSelection()?.setBaseAndExtent(n, m.index, n, m.index + m[0].length); e.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    const a = [...el.querySelectorAll("a")].find((x) => badLink(x.getAttribute("href") ?? "")); if (a) { a.scrollIntoView({ block: "center", behavior: "smooth" }); queueMicrotask(() => { el.querySelectorAll("[data-on]").forEach((x) => x.removeAttribute("data-on")); a.setAttribute("data-on", ""); setPick((p) => ({ kind: "a", el: a, n: (p?.n ?? 0) + 1 })); }); }
  }, [gapTurn]);
  const close = () => { pick?.el.removeAttribute("data-on"); setPick(null); };
  const image = pick?.kind === "img" ? (pick.el as HTMLImageElement) : null, holder = image?.closest("a");
  return <div className="relative"><div ref={host} className="overflow-hidden" />
    {pick && <div className="sticky bottom-3 z-20 mx-3 mb-3 mt-2 flex flex-wrap items-center gap-3 rounded-2xl border border-[#D6D6D6] bg-white p-3 shadow-[0_8px_30px_rgba(0,0,0,.16)] max-sm:bottom-[84px]" key={pick.n}>
      {image && <SwapPicture onDone={(u) => { showPicture(image, u); report.current(); }} />}
      {image && <button type="button" onClick={() => { (holder ?? image).remove(); setPick(null); report.current(); }} className="h-11 px-2 text-[14px] text-[#8A1C1C] underline underline-offset-4">Remove</button>}
      {(pick.kind === "a" || holder) && <LinkTo label="Opens" value={(pick.kind === "a" ? pick.el : holder!).getAttribute("href") ?? "https://"} onChange={(v) => { (pick.kind === "a" ? pick.el : holder!).setAttribute("href", v); report.current(); }} />}
      <button type="button" aria-label="Done" onClick={close} className="ml-auto flex h-11 w-11 items-center justify-center rounded-xl hover:bg-[#F1F1F1]"><Icon n="check" /></button></div>}
  </div>;
}

type Plain = Exclude<Block, { type: "html" }>;
const ADD: [Plain["type"], string, Plain][] = [["heading", "Heading", { type: "heading", text: "" }], ["text", "Words", { type: "text", text: "" }], ["image", "Picture", { type: "image", url: "https://", alt: "" }], ["button", "Button", { type: "button", label: "Find out more", url: "https://" }], ["divider", "Line", { type: "divider" }], ["spacer", "Space", { type: "spacer" }]];

/** A simple email, written where it will be read. */
export function PageCanvas({ blocks, onChange, readOnly, gapTurn }: { blocks: Block[]; onChange: (b: Block[]) => void; readOnly: boolean; gapTurn: number }) {
  const [on, setOn] = useState<number | null>(null), wrap = useRef<HTMLDivElement>(null);
  const set = (i: number, patch: object) => onChange(blocks.map((b, j) => (j === i ? ({ ...b, ...patch } as Block) : b)));
  const move = (i: number, d: number) => { const to = i + d; if (to < 0 || to >= blocks.length) return; const b = [...blocks]; [b[i], b[to]] = [b[to], b[i]]; onChange(b); setOn(to); };
  useEffect(() => {
    if (!gapTurn) return;
    for (const t of wrap.current?.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>("textarea,input[data-w]") ?? []) { const m = /\[[^[\]\n]{2,90}\](?!\()/.exec(t.value); if (m) { t.focus(); t.setSelectionRange(m.index, m.index + m[0].length); t.scrollIntoView({ block: "center", behavior: "smooth" }); return; } }
    const i = [...(wrap.current?.querySelectorAll("[data-b]") ?? [])].find((x) => x.hasAttribute("data-open")); if (i) { i.scrollIntoView({ block: "center", behavior: "smooth" }); queueMicrotask(() => setOn(Number(i.getAttribute("data-b")))); }
  }, [gapTurn]);
  const mark = (i: number, kind: "bold" | "link" | "name") => { const t = wrap.current?.querySelector<HTMLTextAreaElement>(`[data-b="${i}"] textarea`), b = blocks[i]; if (!t || (b.type !== "text" && b.type !== "heading")) return; const { selectionStart: a, selectionEnd: z } = t, s = b.text.slice(a, z); const put = kind === "name" ? "{{first_name}}" : kind === "bold" ? `**${s || "bold words"}**` : `[${s || "words to tap"}](https://)`; set(i, { text: b.text.slice(0, a) + put + b.text.slice(z) }); setTimeout(() => { t.focus(); const at = kind === "link" ? a + put.length - 1 : a + put.length; t.setSelectionRange(at, at); }, 0); };
  const tool = "flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-[13.5px] font-medium hover:bg-[#EFEFEF]";
  return <div ref={wrap} className="mx-auto max-w-[600px] py-6" style={{ fontFamily: "Arial, sans-serif" }}>
    {blocks.map((b, i) => <div key={i} data-b={i} {...((b.type === "button" || b.type === "image") && badLink(b.url) ? { "data-open": "" } : {})} onFocus={() => setOn(i)} onClick={() => setOn(i)} className={`relative border-2 px-4 transition-colors sm:px-8 ${on === i && !readOnly ? "border-[#FFD701]" : readOnly ? "border-transparent" : "border-transparent hover:border-[#EDEDED]"}`}>
      {b.type === "heading" && <Grow readOnly={readOnly} value={b.text} onChange={(v) => set(i, { text: v })} placeholder="Heading" aria-label="Heading" className="w-full bg-transparent py-2 !text-[24px] font-bold leading-[1.3] !outline-none placeholder:text-[#B5B5B5]" />}
      {b.type === "text" && <Grow readOnly={readOnly} value={b.text} onChange={(v) => set(i, { text: v })} placeholder="Write here" aria-label="Words" className="w-full bg-transparent py-1.5 text-[16px] leading-[1.6] text-[#27272A] !outline-none placeholder:text-[#B5B5B5]" />}
      {b.type === "button" && <div className="py-3.5"><span className="inline-grid rounded-[10px] bg-[#FFD701] px-[26px] py-3.5 text-[16px] font-bold"><span aria-hidden className="invisible whitespace-pre [grid-area:1/1]">{b.label || "Button"}</span><input data-w readOnly={readOnly} aria-label="Button words" value={b.label} onChange={(e) => set(i, { label: e.target.value })} className="w-full min-w-0 bg-transparent !outline-none [grid-area:1/1]" /></span></div>}
      {b.type === "image" && <div className="py-2.5">{badLink(b.url) ? <div className="flex h-44 items-center justify-center rounded-xl border-2 border-dashed border-[#CFCFCF]">{!readOnly && <SwapPicture label="Choose a picture" onDone={(u) => set(i, { url: u })} />}</div>
        /* eslint-disable-next-line @next/next/no-img-element */
        : <img src={b.url} alt={b.alt ?? ""} className="w-full rounded-xl" />}</div>}
      {b.type === "divider" && <div className="py-3.5"><hr className="border-[#E8E6DF]" /></div>}
      {b.type === "spacer" && <div className={`h-5 ${on === i && !readOnly ? "bg-[#FAFAFA]" : ""}`} />}
      {on === i && !readOnly && <div className="mb-2 flex flex-wrap items-center gap-1 rounded-xl bg-[#F6F6F6] p-1.5" style={{ fontFamily: "var(--font-sans, inherit)" }}>
        {(b.type === "text" || b.type === "heading") && <><button type="button" className={tool} onMouseDown={(e) => e.preventDefault()} onClick={() => mark(i, "bold")}><b>Bold</b></button><button type="button" className={tool} onMouseDown={(e) => e.preventDefault()} onClick={() => mark(i, "link")}>Link</button><button type="button" className={tool} onMouseDown={(e) => e.preventDefault()} onClick={() => mark(i, "name")}>Their name</button></>}
        {b.type === "button" && <LinkTo key={`b${i}`} label="Opens" value={b.url} onChange={(v) => set(i, { url: v })} />}
        {b.type === "image" && !badLink(b.url) && <><SwapPicture onDone={(u) => set(i, { url: u })} /><LinkTo key={`i${i}`} label="Opens" value={b.link || "https://"} onChange={(v) => set(i, { link: v === "https://" ? "" : v })} /></>}
        <span className="ml-auto flex"><button type="button" aria-label="Move up" disabled={!i} className={`${tool} disabled:opacity-30`} onClick={(e) => { e.stopPropagation(); move(i, -1); }}><Icon n="up" size={16} /></button><button type="button" aria-label="Move down" disabled={i === blocks.length - 1} className={`${tool} disabled:opacity-30`} onClick={(e) => { e.stopPropagation(); move(i, 1); }}><span className="rotate-180"><Icon n="up" size={16} /></span></button><button type="button" aria-label="Remove this part" className={tool} onClick={(e) => { e.stopPropagation(); onChange(blocks.filter((_, j) => j !== i)); setOn(null); }}><Icon n="close" size={15} /></button></span></div>}
    </div>)}
    {!readOnly && <div className="mx-4 mt-5 flex flex-wrap items-center gap-2 border-t border-[#EEE] pt-4 sm:mx-8" style={{ fontFamily: "var(--font-sans, inherit)" }}>{ADD.map(([t, l, b]) => <button key={t} type="button" onClick={() => { const at = on ?? blocks.length - 1; onChange([...blocks.slice(0, at + 1), { ...b }, ...blocks.slice(at + 1)]); setOn(at + 1); }} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#D6D6D6] px-3 text-[13.5px] font-medium hover:border-[#0E0E0E]"><Icon n="plus" size={13} w={2.2} />{l}</button>)}</div>}
  </div>;
}
