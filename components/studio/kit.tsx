"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Content studio: shared pieces, and the memory that lets a page open with what it knew last time. */

const held = new Map<string, unknown>();
const KEY = "bliz.st:";
function recall<T>(url: string): T | null {
  if (held.has(url)) return held.get(url) as T;
  try { const s = window.sessionStorage.getItem(KEY + url); if (s) { const v = JSON.parse(s) as T; held.set(url, v); return v; } } catch { /* ask */ }
  return null;
}
function keep(url: string, v: unknown) {
  held.set(url, v);
  try { window.sessionStorage.setItem(KEY + url, JSON.stringify(v)); } catch { /* full or blocked: memory only */ }
}
async function ask<T>(url: string): Promise<T> {
  const r = await fetch(url), p = await r.json().catch(() => null);
  if (!p?.success) throw new Error(p?.error ?? "No answer. Check the internet and try again.");
  keep(url, p.data);
  return p.data as T;
}
/** Starts loading before the tap, so the page is usually there when it lands. */
export const warm = (url: string) => { if (!held.has(url)) void ask(url).catch(() => null); };

/** Shows the last answer at once and refreshes it behind. */
export function useFast<T>(url: string | null) {
  const [got, setGot] = useState<{ url: string; data: T } | null>(null);
  const [error, setError] = useState<{ url: string; text: string } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!url) return;
    let on = true;
    queueMicrotask(() => { const old = recall<T>(url); if (on && old) setGot((g) => (g?.url === url ? g : { url, data: old })); });
    ask<T>(url).then((data) => on && (setGot({ url, data }), setError(null))).catch((e: unknown) => on && setError({ url, text: e instanceof Error ? e.message : "Could not load" }));
    return () => { on = false; };
  }, [url, turn]);
  const put = useCallback((f: (d: T) => T) => setGot((g) => { if (!g) return g; const data = f(g.data); keep(g.url, data); return { ...g, data }; }), []);
  return { data: got && got.url === url ? got.data : null, error: error && error.url === url ? error.text : null, reload: useCallback(() => setTurn((t) => t + 1), []), put };
}

export async function send<T>(url: string, body: object): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const p = await r?.json().catch(() => null);
  if (!p?.success) throw new Error(p?.error ?? (r && r.status >= 500 ? "That took too long. Try again." : "No answer. Check the internet and try again."));
  return p.data as T;
}

/** Pictures come from Instagram, so they load after everything else and are kept for the visit. */
type Health = { clients: { id: string; picture: string | null }[] };
export function usePictures(): Record<string, string> {
  const { data } = useFast<Health>("/api/clients/health");
  return Object.fromEntries((data?.clients ?? []).filter((c) => c.picture).map((c) => [c.id, c.picture!]));
}
export function Face({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  const [bad, setBad] = useState("");
  return <span aria-hidden className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#111] font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.34 }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {src && bad !== src ? <img src={src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setBad(src)} /> : name.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase()}
  </span>;
}

const PATHS: Record<string, string> = {
  reel: "M4 5.5h16v13H4zM10 9.5v5l4.5-2.5z", carousel: "M4 7h11v12H4zM8 7V4.5h12V16h-5", photo: "M4 6h16v12H4zM4 15.5l4.5-4 3.5 3 3-2.5 5 4M15.5 9.8h.01", story: "M8 3.5h8v17H8zM11 17.5h2",
  close: "M6 6l12 12M18 6L6 18", back: "M14.5 5.5L8 12l6.5 6.5", next: "M9.5 5.5L16 12l-6.5 6.5", down: "M6 9.5l6 6 6-6", plus: "M12 5v14M5 12h14", check: "M5 12.5l4.5 4.5L19 7.5", more: "M5 12h.01M12 12h.01M19 12h.01", copy: "M9 9h10v11H9zM6 15H5V4h10v2", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.8-3.8", film: "M4 6h16v12H4zM8 6v12M16 6v12M4 12h16", print: "M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7z", link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1", up: "M12 19V5M6 11l6-6 6 6",
};
export const Icon = ({ n, size = 18, w = 1.7 }: { n: string; size?: number; w?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === "more" ? 3 : w} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d={PATHS[n] ?? PATHS.photo} /></svg>;
export const formatIcon = (f?: string) => (/reel|video/i.test(f ?? "") ? "reel" : /carousel/i.test(f ?? "") ? "carousel" : /story/i.test(f ?? "") ? "story" : "photo");

const SKIN = { yellow: "bg-[#FFD701] font-semibold text-[#0E0E0E] hover:bg-[#F5CE00]", black: "bg-[#0E0E0E] font-medium text-white hover:bg-[#2A2A2A]", line: "border border-[#D6D6D6] bg-white font-medium hover:border-[#0E0E0E]", quiet: "font-medium hover:bg-[#EFEFEF]" };
export function Btn({ skin = "line", size = "md", busy, className = "", children, ...rest }: { skin?: keyof typeof SKIN; size?: "md" | "sm"; busy?: string | false } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} disabled={rest.disabled || !!busy} className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl transition-colors disabled:opacity-50 ${size === "sm" ? "h-10 px-3.5 text-[13.5px]" : "h-11 px-4 text-[14px]"} ${SKIN[skin]} ${className}`}>{busy ? <><Spin />{busy}</> : children}</button>;
}
export const Spin = () => <svg width="15" height="15" viewBox="0 0 24 24" className="animate-spin" aria-hidden><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" /><path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>;

export function Switcher<T extends string>({ items, value, onChange, label, wide }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string; wide?: boolean }) {
  return <div role="tablist" aria-label={label} className={`flex rounded-xl bg-[#E9E9E9] p-[3px] ${wide ? "w-full" : "max-sm:w-full"}`}>{items.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={`h-[38px] flex-1 whitespace-nowrap rounded-[9px] px-3.5 text-[13.5px] font-medium transition-colors sm:flex-none ${wide ? "sm:!flex-1" : ""} ${value === k ? "bg-white shadow-[0_1px_2px_rgba(0,0,0,.14)]" : "text-[#555] hover:text-[#0E0E0E]"}`}>{l}</button>)}</div>;
}

export const Say = ({ say, onClose }: { say: { bad?: boolean; text: string; go?: { href: string; label: string } } | null; onClose?: () => void }) => say && (
  <div role={say.bad ? "alert" : "status"} className={`flex items-start gap-3 rounded-xl px-4 py-3 text-[14px] leading-snug ${say.bad ? "bg-[#FDECEA] text-[#8A1C1C]" : "bg-[#E7F5EA] text-[#1F5A2E]"}`}><span className="min-w-0 flex-1 font-medium">{say.text}{say.go && <> <a href={say.go.href} className="underline underline-offset-4">{say.go.label}</a></>}</span>{onClose && <button type="button" aria-label="Close this message" onClick={onClose} className="-m-2 p-2"><Icon n="close" size={15} /></button>}</div>);

/** A window in the middle on a computer, a sheet from the bottom on a phone. */
export function Window({ title, sub, onClose, children, foot, wide }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; foot?: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(onClose);
  useEffect(() => { shut.current = onClose; });
  // Once, when it opens: running again on every keystroke would take the cursor out of what they are typing.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(before)) box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && shut.current();
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); before?.focus?.(); };
  }, []);
  return createPortal(<div className="bliz-shell fixed inset-0 z-[70] flex items-end justify-center bg-black/45 sm:items-center sm:p-5" onClick={onClose}>
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className={`flex max-h-[92dvh] w-full flex-col rounded-t-[22px] bg-white outline-none sm:max-h-full sm:rounded-[20px] ${wide ? "sm:max-w-[940px]" : "sm:max-w-[520px]"}`}>
      <div className="flex items-start gap-3 px-5 pb-3 pt-5 sm:px-6"><div className="min-w-0 flex-1"><h2 className="text-[19px] font-semibold leading-tight">{title}</h2>{sub && <p className="mt-1 text-[14px] leading-snug text-[#555]">{sub}</p>}</div><button type="button" aria-label="Close" onClick={onClose} className="-mr-2 -mt-1 flex h-11 w-11 items-center justify-center rounded-xl hover:bg-[#F1F1F1]"><Icon n="close" /></button></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6">{children}</div>
      {foot && <div className="flex flex-wrap justify-end gap-2 border-t border-[#EBEBEB] px-5 pb-[calc(14px+env(safe-area-inset-bottom))] pt-3.5 sm:px-6">{foot}</div>}
    </div></div>, document.body);
}

export const day = (iso?: string, o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" }) : "");
export const clock = (t?: string) => { const [h, m] = (t ?? "").split(":").map(Number); return Number.isNaN(h) ? "" : `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
export const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".0", "")}m` : n >= 1e4 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString("en-NG"));
export const ago = (iso: string | null | undefined, now: number) => { if (!iso) return "never"; const h = (now - Date.parse(iso)) / 3_600_000; return h < 1 ? "just now" : h < 24 ? `${Math.floor(h)} ${Math.floor(h) === 1 ? "hour" : "hours"} ago` : h < 48 ? "yesterday" : `${Math.floor(h / 24)} days ago`; };
/** "Ezee Logistics' January", "Grace's January". */
export const own = (n: string) => `${n}${/s$/i.test(n) ? "'" : "'s"}`;
export const field = "w-full rounded-xl border border-[#D6D6D6] bg-white px-3.5 py-2.5 text-[14.5px] leading-relaxed outline-none transition-colors placeholder:text-[#8A8A8A] focus:border-[#0E0E0E]";
export async function copyText(t: string) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }
/** A text box that grows with what is in it. */
export function Grow({ value, onChange, onDone, className = "", ...rest }: { value: string; onChange: (v: string) => void; onDone?: () => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value">) {
  return <div className="grid [&>*]:[grid-area:1/1]"><span aria-hidden className={`invisible whitespace-pre-wrap break-words border border-transparent ${className}`}>{value + " "}</span><textarea rows={1} {...rest} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onDone} className={`resize-none overflow-hidden ${className}`} /></div>;
}
