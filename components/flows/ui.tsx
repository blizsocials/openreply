"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";
import type { Out } from "@/lib/flows/decide";
import "./flows.css";

export type Net = PlatformId | "google";
export const NAMES: Record<Net, string> = { instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", telegram: "Telegram", youtube: "YouTube", linkedin: "LinkedIn", threads: "Threads", tiktok: "TikTok", x: "X", pinterest: "Pinterest", snapchat: "Snapchat", google: "Google", google_business: "Google Business" };

export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const r = await fetch(url, { cache: "no-store", method: init?.method ?? (init?.body === undefined ? "GET" : "POST"), ...(init?.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) }) });
  const p = (await r.json().catch(() => ({}))) as { success?: boolean; data?: T; error?: string; saved?: boolean; id?: string };
  if (!p.success) throw Object.assign(new Error(p.error || "That did not work. Try again."), { saved: p.saved, id: p.id });
  return p.data as T;
}

export function useLoad<T>(url: string | null) {
  const [s, setS] = useState<{ url: string | null; data: T | null; error: string }>({ url: null, data: null, error: "" });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    api<T>(url).then((data) => live && setS({ url, data, error: "" })).catch((e: Error) => live && setS((p) => ({ url, data: p.url === url ? p.data : null, error: e.message })));
    return () => { live = false; };
  }, [url, n]);
  const fresh = s.url === url;
  return { data: fresh ? s.data : null, error: fresh ? s.error : "", loading: !!url && !fresh, reload: () => setN((x) => x + 1) };
}

export function Logo({ id, size = 22 }: { id: Net; size?: number }) {
  size = Math.round(size * 0.8);
  if (id !== "google") return <PlatformIcon id={id} size={size} />;
  return (
    <svg role="img" aria-label="Google" width={size} height={size} viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
      <path fill="#FFC107" d="M43.6 20H24v8h11.3A12 12 0 1 1 32 15l5.7-5.7A20 20 0 1 0 43.6 20z" /><path fill="#FF3D00" d="M6.3 14.7l6.600 4.800A12 12 0 0 1 32 15l5.700-5.700A20 20 0 0 0 6.300 14.700z" /><path fill="#4CAF50" d="M24 44c5.200 0 9.900-2 13.400-5.200l-6.200-5.200A12 12 0 0 1 12.700 28l-6.500 5A20 20 0 0 0 24 44z" /><path fill="#1976D2" d="M43.600 20H24v8h11.300a12 12 0 0 1-4.100 5.600l6.200 5.200C37 39 44 34 44 24c0-1.300-.1-2.700-.4-4z" />
    </svg>
  );
}

export const Back = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label="Go back" className="grid h-10 w-9 shrink-0 place-items-center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
);

export type Mode = "easy" | "detailed";
export const ModeSwitch = ({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) => (
  <span className="fx-seg" role="group" aria-label="Setup type">{(["easy", "detailed"] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => onChange(m)}>{m === "easy" ? "Easy" : "Detailed"}</button>)}</span>
);
/** Remembers which setup each person likes, on their own browser. */
export const savedMode = (): Mode => { try { return window.localStorage.getItem("bliz.setup") === "detailed" ? "detailed" : "easy"; } catch { return "easy"; } };
export const keepMode = (m: Mode) => { try { window.localStorage.setItem("bliz.setup", m); } catch { /* not remembered */ } };

export const Switch = ({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) => <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className="fx-sw" />;
export const Opt = ({ title, text, on, onChange }: { title: string; text?: string; on: boolean; onChange: (v: boolean) => void }) => <div className="fx-opt"><div><span className="fx-b">{title}</span>{text && <div className="fx-s fx-g">{text}</div>}</div><Switch on={on} onChange={onChange} label={title} /></div>;
export const Choice = ({ on, onClick, title, text, img }: { on: boolean; onClick: () => void; title: string; text?: string; img?: string | null }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className="fx-ch">{img ? <img src={img} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <span className="fx-dot" />}<span className="min-w-0"><span className="fx-b block">{title}</span>{text && <span className="fx-s fx-g block">{text}</span>}</span></button>
);
export const Tick = ({ ok }: { ok: boolean }) => <span className="fx-tick" style={ok ? { background: "#0B7A3B", color: "#fff" } : { background: "#FFD700", color: "#000" }} aria-hidden>{ok ? "✓" : "!"}</span>;
export const Check = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => <div className="fx-row fx-s" style={{ alignItems: "flex-start", gap: 10 }}><Tick ok={ok} /><span><span className="sr-only">{ok ? "Ready: " : "Still to do: "}</span>{children}</span></div>;
export const Ask = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="fx-qs"><h3>{title}</h3>{children}</section>;
export const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block"><span className="fx-lab">{label}</span>{children}</label>;

const SAME: [RegExp, string[]][] = [
  [/price|cost|how much|amount|rate/, ["how much", "last price", "hm", "cost", "price list"]],
  [/link|template|guide|pdf|checklist|plan|send/, ["send it", "send me", "where", "how do I get", "link"]],
  [/menu|order|buy|shop/, ["menu", "how do I order", "where to buy", "i need this", "available"]],
  [/info|details|interested/, ["details", "more info", "interested", "tell me more"]],
];
export const alsoSay = (words: string[]) => { const all = words.join(" ").toLowerCase(); const list = SAME.find(([r]) => r.test(all))?.[1] ?? ["how much", "send it", "details", "interested"]; return list.filter((x) => !words.some((w) => w.toLowerCase() === x)).slice(0, 4); };

/** Words people really type, as chips. Enter or a comma adds one. */
export function Words({ words, onChange, max = 20, placeholder = "Type a word, then press Enter" }: { words: string[]; onChange: (w: string[]) => void; max?: number; placeholder?: string }) {
  const [v, setV] = useState("");
  const add = (raw: string) => { const next = [...words]; for (const w of raw.split(",").map((x) => x.trim().slice(0, 50)).filter(Boolean)) if (!next.some((x) => x.toLowerCase() === w.toLowerCase()) && next.length < max) next.push(w); if (next.length !== words.length) onChange(next); setV(""); };
  return (
    <div>
      <div className="fx-words">
        {words.map((w) => <button key={w} type="button" className="fx-chip y" onClick={() => onChange(words.filter((x) => x !== w))} aria-label={`Remove ${w}`}>{w}<span aria-hidden>×</span></button>)}
        {words.length < max && <input value={v} onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setV(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(v); } else if (e.key === "Backspace" && !v && words.length) onChange(words.slice(0, -1)); }} onBlur={() => v.trim() && add(v)} placeholder={words.length ? "Add another" : placeholder} aria-label="Words to listen for" />}
      </div>
      {words.length < max && <div className="fx-row fx-wrap mt-2.5" style={{ gap: 7 }}><span className="fx-s fx-g">People also say</span>{alsoSay(words).map((w) => <button key={w} type="button" className="fx-chip o" onClick={() => add(w)}>+ {w}</button>)}</div>}
    </div>
  );
}

/** A message box where {first_name} can be dropped in with one tap. */
export function Message({ value, onChange, max = 1000, rows = 3, placeholder, label, token = "{first_name}" }: { value: string; onChange: (v: string) => void; max?: number; rows?: number; placeholder?: string; label: string; token?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // People see {name}; each platform has its own word for it underneath.
  const shown = value.replaceAll(token, "{name}");
  const change = (v: string) => onChange(v.replace(/\{\s*name\s*\}/gi, token));
  return (
    <div>
      <textarea ref={ref} className="fx-in" rows={rows} maxLength={max} value={shown} placeholder={placeholder?.replaceAll(token, "{name}")} aria-label={label} onChange={(e) => change(e.target.value)} />
      <div className="fx-row mt-1.5"><button type="button" className="fx-chip o" style={{ minHeight: "calc(31px*var(--k))" }} onClick={() => { const at = ref.current?.selectionStart ?? shown.length; change(`${shown.slice(0, at)}{name}${shown.slice(at)}`.slice(0, max)); ref.current?.focus(); }}>+ Their name</button><span className="fx-sp" />{value.length > max * 0.8 && <span className="fx-s fx-g">{value.length} of {max}</span>}</div>
    </div>
  );
}
/** Shows {first_name} as a highlighted word. */
export const Pretty = ({ text }: { text: string }) => <>{text.split(/(\{(?:first_name|name|username|link)\})/gi).map((p, i) => (/^\{/.test(p) ? <mark key={i}>{p === "{link}" ? "link" : "name"}</mark> : p))}</>;

/* ---------- phone ---------- */
type Skin = { bg: string; hd: string; a: string; b: string; bc?: string; btn: string; btc: string; sub: string };
export const SKINS: Partial<Record<Net, Skin>> = {
  instagram: { bg: "#fff", hd: "#fff", a: "#EFEFEF", b: "#3797F0", bc: "#fff", btn: "#fff", btc: "#000", sub: "Instagram message" },
  facebook: { bg: "#fff", hd: "#fff", a: "#F0F0F0", b: "#0866FF", bc: "#fff", btn: "#fff", btc: "#0866FF", sub: "Messenger" },
  whatsapp: { bg: "#EFE7DE", hd: "#F6F6F6", a: "#fff", b: "#D9FDD3", btn: "#F2FBF5", btc: "#067A4C", sub: "Business account" },
  telegram: { bg: "#BFD6E4", hd: "#fff", a: "#fff", b: "#E4FDD0", btn: "#E6F2FA", btc: "#1B77AF", sub: "bot" },
  tiktok: { bg: "#fff", hd: "#fff", a: "#F1F1F2", b: "#22A7C9", bc: "#fff", btn: "#fff", btc: "#000", sub: "TikTok message" },
};
export type Line = { from: "us"; out: Out } | { from: "them"; text: string };
export const Avatar = ({ src, name, size = 38 }: { src?: string | null; name: string; size?: number }) => src ? <img src={src} alt="" className="fx-av" style={{ width: `calc(${size}px*var(--k))`, height: `calc(${size}px*var(--k))` }} /> : <span className="fx-av" style={{ width: `calc(${size}px*var(--k))`, height: `calc(${size}px*var(--k))` }}>{(name.replace(/^@/, "")[0] ?? "B").toUpperCase()}</span>;

export function Phone({ net, name, avatar, lines, onTap, empty }: { net: Net; name: string; avatar?: string | null; lines: Line[]; onTap?: (id: string, label: string) => void; empty?: string }) {
  const k = SKINS[net] ?? SKINS.instagram!;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [lines.length]);
  return (
    <div className="fx-ph"><div style={{ background: k.bg }}>
      <div className="fx-hd" style={{ background: k.hd }}><Avatar src={avatar} name={name} /><div className="min-w-0"><div className="truncate">{name}</div><div style={{ fontWeight: 400, fontSize: "calc(12.5px*var(--f))", opacity: 0.72 }}>{k.sub}</div></div></div>
      <div className="fx-ms" ref={box}>
        {lines.length === 0 && <p className="fx-s fx-g m-auto px-6 text-center">{empty ?? "Write the message and it appears here."}</p>}
        {lines.map((l, i) => l.from === "them" ? <div key={i} className="fx-bub me" style={{ background: k.b, color: k.bc }}>{l.text}</div> : (
          <div key={i} className="fx-bub them" style={{ background: k.a }}>{l.out.text}
            {l.out.link && <span className="fx-ib" style={{ background: k.btn, color: k.btc }}>{l.out.link.label}</span>}
            {l.out.file && <span className="fx-ib" style={{ background: k.btn, color: k.btc }}>{l.out.file.name}</span>}
            {l.out.buttons?.map((b) => onTap ? <button key={b.id} type="button" className="fx-ib" style={{ background: k.btn, color: k.btc, cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); onTap(b.id, b.label); }}>{b.label || "Button"}</button> : <span key={b.id} className="fx-ib" style={{ background: k.btn, color: k.btc }}>{b.label || "Button"}</span>)}
          </div>
        ))}
      </div>
      <div className="fx-typ">Message</div>
    </div></div>
  );
}
export const Comment = ({ id, who, avatar, children }: { id?: string; who: string; avatar?: string | null; children: React.ReactNode }) => <div className="fx-cm" id={id}><span className="a">{avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : (who.replace(/^@/, "")[0] ?? "?").toUpperCase()}</span><div className="bx"><span className="fx-b">{who}</span><br />{children}</div></div>;

/** The yellow thread. Joins pieces by their ids and follows them when the page moves. */
export function Threads({ links, watch, pulse = 0 }: { links: [string, string][]; watch: unknown; pulse?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [d, setD] = useState<{ path: string; dots: [number, number][] }>({ path: "", dots: [] });
  const key = JSON.stringify(links);
  useLayoutEffect(() => {
    const svg = ref.current, host = svg?.parentElement;
    if (!svg || !host) return;
    const draw = () => {
      const r = host.getBoundingClientRect();
      let path = ""; const dots: [number, number][] = [];
      for (const [a, b] of JSON.parse(key) as [string, string][]) {
        const ea = document.getElementById(a), eb = document.getElementById(b);
        if (!ea || !eb) continue;
        const A = ea.getBoundingClientRect(), B = eb.getBoundingClientRect();
        if (B.left > A.right - 4) {
          const x1 = A.right - r.left, y1 = A.top + A.height / 2 - r.top, x2 = B.left - r.left, y2 = B.top + Math.min(B.height / 2, 200) - r.top, c = (x2 - x1) * 0.55;
          path += `M${x1} ${y1}C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`; dots.push([x1, y1], [x2, y2]);
        } else if (ea.parentElement === eb.parentElement && B.top >= A.bottom - 2 && B.top - A.bottom < 140) {
          const x = Math.max(A.left, B.left) - r.left + 34;
          path += `M${x} ${A.bottom - r.top}L${x} ${B.top - r.top}`;
        }
      }
      setD((p) => (p.path === path ? p : { path, dots }));
    };
    draw();
    const o = new ResizeObserver(draw);
    o.observe(host);
    host.querySelectorAll("[id]").forEach((e) => o.observe(e));
    return () => o.disconnect();
  }, [key, watch]);
  return <svg ref={ref} className="fx-th" aria-hidden><path d={d.path} fill="none" stroke="#FFD700" strokeWidth={2} />{pulse > 0 && <path key={pulse} d={d.path} className="fx-pulse" fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" />}{d.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={5} fill="#FFD700" />)}</svg>;
}

/** Asks for a name once, because the team shares one sign-in. */
export function AskCheck({ onSend, busy, onClose }: { onSend: (who: string) => void; busy: boolean; onClose: () => void }) {
  const [who, setWho] = useState(() => { try { return window.localStorage.getItem("bliz.me") ?? ""; } catch { return ""; } });
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Send to be checked" onClick={onClose}>
      <form className="fx fx-card w-full max-w-md p-7" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); try { window.localStorage.setItem("bliz.me", who.trim()); } catch { /* not remembered */ } onSend(who.trim()); }}>
        <h2>Send it to be checked</h2><p className="fx-g mt-2">It stays off until it is approved.</p>
        <div className="mt-5"><Field label="Your name"><input className="fx-in" value={who} onChange={(e) => setWho(e.target.value)} maxLength={60} required autoFocus /></Field></div>
        <div className="fx-row mt-5"><button className="fx-btn" disabled={busy || !who.trim()}>{busy ? "Sending…" : "Send"}</button><button type="button" className="fx-btn t" onClick={onClose}>Not yet</button></div>
      </form>
    </div>
  );
}
