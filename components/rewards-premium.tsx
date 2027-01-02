"use client";

/**
 * Premium Rewards designs. Each skin is a complete, art-directed customer page
 * (built from the approved pictures), drawn on a 524x655 canvas that scales to
 * fit the screen. Text, prizes, tickets, logo, brand name and images all come
 * from the campaign, so staff can adapt every design to any client.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { StagePage } from "./rewards-stage";
import "./rewards-premium.css";

export const PREMIUM_SKINS = ["chest", "gala", "movewheel", "service", "pass", "saas", "cinema", "gift", "eventhero", "ambassador", "ugc"];
type Result = { code?: string; reward?: string; state?: string; refCode?: string; ambassadorPath?: string };
type Page = StagePage["customer_page"] & { facts?: string; points?: string; faq?: string; brandName?: string; logo?: string; badge?: string; tiers?: string; art2?: string; art3?: string; days?: number; endsOn?: string };
const A = "/rewards-art/";
const W = 524;

const QR = "M0 0h7v7H0zM1 1v5h5V1zM2 2h3v3H2zM14 0h7v7h-7zM15 1v5h5V1zM16 2h3v3h-3zM0 14h7v7H0zM1 15v5h5v-5zM2 16h3v3H2zM8 0h2v2H8zM11 1h2v2h-2zM9 3h2v2H9zM8 6h1v2H8zM10 8h3v1h-3zM14 8h2v2h-2zM17 9h3v1h-3zM8 10h2v3H8zM12 11h2v2h-2zM15 12h1v3h-1zM18 12h2v2h-2zM8 15h3v2H8zM12 15h2v1h-2zM17 15h1v2h-1zM9 18h2v3H9zM13 17h3v2h-3zM19 17h2v4h-2zM16 19h2v2h-2zM0 8h2v2H0zM3 9h2v2H3zM5 11h2v2H5z";

function tiersOf(d: Page) {
  return String(d.tiers || "").split("\n").map((t) => t.split("|").map((x) => x.trim())).filter((t) => t[0]).map(([name, detail = "", price = ""]) => ({ name, detail, price }));
}
function halves(t: string) { const w = t.split(" "); const k = Math.ceil(w.length / 2); return [w.slice(0, w.length - k).join(" "), w.slice(w.length - k).join(" ")]; }
function rarity(weights: number[] | undefined, i: number) {
  if (!weights?.length) return "";
  const sorted = [...new Set(weights)].sort((a, b) => a - b);
  const r = sorted.indexOf(weights[i]);
  return r === 0 && sorted.length > 1 ? "Legendary" : r === sorted.length - 1 ? "Common" : "Rare";
}

/** Labels that read the right way up around a wheel. */
function arcLabel(i: number, n: number, r: number) {
  const a0 = -90 + (i * 360) / n, a1 = a0 + 360 / n, am = (a0 + a1) / 2;
  const p = (a: number) => [r * Math.cos((a * Math.PI) / 180), r * Math.sin((a * Math.PI) / 180)].map((v) => v.toFixed(1));
  const pad = 4;
  if (am > 0 && am < 180) { const [x0, y0] = p(a1 - pad), [x1, y1] = p(a0 + pad); return `M${x0} ${y0}A${r} ${r} 0 0 0 ${x1} ${y1}`; }
  const [x0, y0] = p(a0 + pad), [x1, y1] = p(a1 - pad); return `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`;
}
const seg = (i: number, n: number, r: number) => {
  const a0 = ((-90 + (i * 360) / n) * Math.PI) / 180, a1 = ((-90 + ((i + 1) * 360) / n) * Math.PI) / 180;
  return `M0 0L${(r * Math.cos(a0)).toFixed(1)} ${(r * Math.sin(a0)).toFixed(1)}A${r} ${r} 0 0 1 ${(r * Math.cos(a1)).toFixed(1)} ${(r * Math.sin(a1)).toFixed(1)}z`;
};
const MOVE_ICONS: [RegExp, string][] = [
  [/box/i, '<path d="M-9-4l9-5 9 5v10l-9 5-9-5z"/><path d="M-9-4l9 5 9-5M0 1v10"/>'],
  [/%|off/i, '<circle cx="-5" cy="-5" r="3"/><circle cx="5" cy="5" r="3"/><path d="M7-8L-7 8"/>'],
  [/₦|naira|cash/i, '<rect x="-10" y="-6" width="20" height="12" rx="2"/><circle r="3"/>'],
  [/hand|men|crew/i, '<circle cx="-4" cy="-6" r="3.5"/><circle cx="5" cy="-6" r="3.5"/><path d="M-10 8c0-6 12-6 12 0M-1 8c0-6 12-6 12 0"/>'],
  [/move|van|truck|delivery/i, '<path d="M-11 4V-5h13v9M2-2h5l4 4v2h-22"/><circle cx="-6" cy="6" r="2.5"/><circle cx="6" cy="6" r="2.5"/>'],
  [/./, '<circle r="8"/><circle r="3"/><path d="M8 0h7"/>'],
];
const SERVICE_ICONS: [RegExp, number][] = [[/seo|search/i, 0], [/ad|audit|chart|growth/i, 1], [/brand|eye/i, 2], [/web|site/i, 3], [/design|logo/i, 4], [/pr|press|launch/i, 5], [/content|copy|post/i, 6], [/./, 7]];

function useScale(el: React.RefObject<HTMLDivElement | null>) {
  const [s, setS] = useState(1);
  useEffect(() => {
    const node = el.current; if (!node) return;
    const f = () => setS(Math.min(1.15, Math.max(0.4, (node.clientWidth - 24) / W)));
    f(); const ro = new ResizeObserver(f); ro.observe(node); return () => ro.disconnect();
  }, [el]);
  return s;
}
/** Counts down to the real last day. With no last day there is no clock: a deadline that is not true costs trust. */
function useCountdown(endsOn?: string) {
  const [t, setT] = useState(["0d", "00", "00"]);
  useEffect(() => {
    if (!endsOn) return;
    const end = Date.parse(`${endsOn}T23:59:59+01:00`), f = () => { const s = Math.max(0, Math.floor((end - Date.now()) / 1000)), two = (v: number) => String(v).padStart(2, "0"); setT(s >= 86400 ? [`${Math.floor(s / 86400)}d`, `${two(Math.floor((s % 86400) / 3600))}h`, `${two(Math.floor((s % 3600) / 60))}m`] : [two(Math.floor(s / 3600)), two(Math.floor((s % 3600) / 60)), two(s % 60)]); };
    f(); const i = setInterval(f, 1000); return () => clearInterval(i);
  }, [endsOn]);
  return endsOn ? t : null;
}

export function PremiumStage({ page, submit, demo, compact }: { page: StagePage; submit: (body: Record<string, unknown>) => Promise<Result>; demo?: boolean; compact?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const d = page.customer_page as Page;
  const skin = d.skin as string;
  const brand = d.brandName || page.name;
  const options = d.options ?? [];
  const tiers = tiersOf(d);
  const fields = d.fields ?? [];
  const extra = fields.filter((f) => !/^(ticket type|tickets)$/i.test(f));
  const scale = useScale(wrapRef);
  const timer = useCountdown(d.endsOn);
  const [tier, setTier] = useState(Math.min(1, Math.max(0, tiers.length - 1)));
  const [qty, setQty] = useState(1);
  const [rot, setRot] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState(false);
  const [result, setResult] = useState<(Result & { name?: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const ref = useMemo(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("ref") || ""), []);
  const share = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";
  const needEmail = !d.collect?.includes("phone");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try {
      const answers: Record<string, string> = {};
      fields.forEach((q, i) => {
        if (/^ticket type$/i.test(q)) answers[q] = tiers[tier] ? tiers[tier].name : String(f.get("q" + i) || "");
        else if (/^tickets$/i.test(q)) answers[q] = String(qty);
        else answers[q] = String(f.get("q" + i) || "");
      });
      const r = await submit({ email: f.get("email") || "", name: f.get("name") || "", phone: f.get("phone") || "", company: f.get("company") || "", ref, answers });
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (r.code && d.type === "Spin wheel" && options.length) {
        const i = Math.max(0, options.indexOf(r.reward || ""));
        setRot(360 * 6 - (i + 0.5) * (360 / options.length));
        if (!reduce) await new Promise((res) => setTimeout(res, 5600));
      } else if (r.code && d.type === "Mystery box") {
        setOpened(true);
        if (!reduce) await new Promise((res) => setTimeout(res, 1200));
      }
      setResult({ ...r, name: String(f.get("name") || "").split(" ")[0] });
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong. Try again."); }
    finally { setBusy(false); }
  }

  const inp = (name: string, ph: string, opts: { type?: string; required?: boolean; cls?: string } = {}) =>
    <input name={name} type={opts.type || "text"} placeholder={ph} required={opts.required ?? true} maxLength={name === "email" ? 254 : 160} className={opts.cls} inputMode={opts.type === "tel" ? "tel" : undefined} autoComplete={name === "name" ? "name" : name === "phone" ? "tel" : name === "email" ? "email" : "off"} />;
  const phoneIn = (cls?: string) => inp("phone", "WhatsApp number", { type: "tel", required: !!d.phoneRequired || needEmail === false, cls });
  const contactIn = (cls?: string) => needEmail ? inp("email", "Your email", { type: "email", cls }) : phoneIn(cls);
  const extraIn = (cls?: string, wrap?: (label: string, el: React.ReactNode, k: number) => React.ReactNode) => extra.map((q) => {
    const i = fields.indexOf(q); const opt = /\(optional\)\s*$/i.test(q);
    const el = <input key={i} name={"q" + i} required={!opt} maxLength={300} placeholder={q.replace(/\s*\(optional\)\s*$/i, "")} type={/date/i.test(q) ? "date" : "text"} />;
    return wrap ? wrap(q, el, i) : <span key={i} className={cls}>{el}</span>;
  });
  const brandMark = (cls = "") => d.logo ? <img className={"pm-logo " + cls} src={d.logo} alt={brand} /> : null;
  const days = Number(d.days || 0);
  const resultBox = result && (
    <div className="pm-res" role="status">
      {result.code ? <><small>{result.name ? `${result.name}, you won` : "You won"}</small><b className="big">{result.reward}</b>
        <button type="button" className="code" onClick={() => { void navigator.clipboard?.writeText(result.code!); setCopied(true); }}>{result.code}<span>{copied ? "Copied" : "Copy code"}</span></button>
        <p>{d.redeemNote || "Show this code to claim your prize."}{days ? ` Valid for ${days} days.` : ""} Take a screenshot to keep it.</p></>
        : result.refCode ? <><small>You&apos;re an advocate</small><b className="big">Your link is ready</b><button type="button" className="code" onClick={() => { void navigator.clipboard?.writeText(`${share}?ref=${result.refCode}`); setCopied(true); }}>{result.refCode}<span>{copied ? "Copied" : "Copy link"}</span></button><p>Share it. We confirm each sale before the reward is sent.</p>{result.ambassadorPath && <a className="pm-amb-go" href={result.ambassadorPath}>Open my ambassador page</a>}</>
        : <><small>{result.name ? `Thank you, ${result.name}` : "Thank you"}</small><b className="big">{result.state === "registered" ? "Your spot is saved" : result.state === "pending" ? "We're checking it" : "You're on the list"}</b><p>{result.state === "registered" ? "We'll see you there. Keep an eye on WhatsApp for details." : `${brand} will be in touch first.`}</p></>}
      <div className="acts">
        {result.code && d.whatsapp && !demo && <a className="wa" target="_blank" rel="noopener" href={`https://wa.me/${d.whatsapp}?text=${encodeURIComponent(`Hi ${brand}, I just won ${result.reward} in your ${d.title} campaign. My claim code is ${result.code}.`)}`}>Claim on WhatsApp</a>}
        <button type="button" className="gh" onClick={() => { const text = `${d.title} from ${brand}`; if (navigator.share) void navigator.share({ title: text, url: share }).catch(() => undefined); else window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${share}`)}`, "_blank"); }}>Tell a friend</button>
      </div>
    </div>
  );
  const go = (label: string, cls: string, busyLabel = "One moment…") => <button className={cls} disabled={busy || !!result}>{busy ? busyLabel : label}</button>;

  const hub = (() => { const w = brand.trim().split(/\s+/); if (w.length > 1) return [w[0].toLowerCase().slice(0, 8), w.slice(1).join(" ").toUpperCase().slice(0, 12)]; const x = w[0] || ""; return x.length > 6 ? [x.slice(0, 4).toLowerCase(), x.slice(4).toUpperCase()] : [x.toLowerCase(), ""]; })();
  let body: React.ReactNode = null;
  if (skin === "chest") {
    const art = d.artwork;
    body = <div className="c t1">
      <div className="top"><span className="brand">{brandMark() || <i />}{d.logo ? null : brand.toUpperCase()}</span>{timer && <span className="timer" aria-label="Time left">{timer.map((v, i) => <b key={i}>{v}</b>)}</span>}</div>
      <h3>{d.title.toUpperCase()}</h3><div className="s">{d.copy}</div>
      <div className="ring" />
      <img className={"chest chestimg" + (opened ? " opening" : "")} src={art || A + (opened ? "trivo-chest.webp" : "trivo-chest-closed.webp")} alt="" />
      <div className="prizes">{options.slice(0, 3).map((o, i) => <div key={i}><b>{o}</b><span>{rarity(d.weights, i) || "Prize"}</span></div>)}</div>
      <div className="f">{d.collect?.includes("name") && inp("name", "Your name", { cls: "in" })}{contactIn("in")}{go("Open chest", "go", "Opening…")}</div>
    </div>;
  } else if (skin === "gala") {
    const [a, b] = halves(d.title);
    const pics = [d.artwork || A + "nhea-ticket-guest-v2.webp", d.art2 || A + "nhea-ticket-vip-v2.webp", d.art3 || A + "nhea-ticket-table-v2.webp"];
    body = <div className="c t2">
      <div className="top">{brandMark() || (d.badge || brand).toUpperCase()}</div>
      <h3>{a}<br /><em>{b}</em></h3>
      <div className="meta">{d.copy}</div>
      <div className="row">{tiers.slice(0, 3).map((t, i) => <div key={i} className={"tk" + (tier === i ? " on" : "")} onClick={() => setTier(i)} role="radio" aria-checked={tier === i} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setTier(i)}>
        <img src={pics[i]} alt="" style={{ objectPosition: "50% 40%" }} /><div className="bd"><div className="no"><span>No.</span><span>{["0142", "0007", "0001"][i]}</span></div><b>{t.name}</b><ul>{t.detail.split(",").filter(Boolean).slice(0, 2).map((x, k) => <li key={k}>{x.trim()}</li>)}</ul><div className="bc" /></div></div>)}</div>
      <div className="cta">{d.collect?.includes("name") && inp("name", "Full name", { cls: "in" })}{extraIn("in")}{!d.collect?.includes("name") && !extra.length && contactIn("in")}{go("Reserve", "pm-go", "Saving…")}</div>
      {d.collect?.includes("phone") && <div className="cta" style={{ marginTop: 8 }}>{phoneIn("in")}</div>}
    </div>;
  } else if (skin === "movewheel") {
    const asksName = !!d.collect?.includes("name"), boxes = extra.length + (asksName ? 1 : 0);
    const n = Math.max(2, options.length);
    body = <div className="c t3">
      <div className="hd"><b>{brandMark() || brand.toUpperCase()}</b>{d.badge && <span>{d.badge}</span>}</div>
      <h3>{d.title}</h3><div style={{ position: "absolute", top: 128, left: 24, color: "#c9d7ff", fontSize: 12 }}>{d.copy}</div>
      <svg className="w" viewBox="-200 -215 400 440" width="400" height="440" aria-label={`Prize wheel: ${options.join(", ")}`} role="img">
        <defs>
          <radialGradient id="pm-sb" cx="0" cy="0" r="150" gradientUnits="userSpaceOnUse"><stop offset=".25" stopColor="#3d78ff" /><stop offset="1" stopColor="#1238b0" /></radialGradient>
          <radialGradient id="pm-sw" cx="0" cy="0" r="150" gradientUnits="userSpaceOnUse"><stop offset=".25" stopColor="#fff" /><stop offset="1" stopColor="#dfe8ff" /></radialGradient>
          <linearGradient id="pm-rim" x1="0" y1="-1" x2="0" y2="1"><stop offset="0" stopColor="#e9eef9" /><stop offset=".45" stopColor="#9aa6c2" /><stop offset=".55" stopColor="#6f7b98" /><stop offset="1" stopColor="#dfe5f2" /></linearGradient>
          <radialGradient id="pm-bulb"><stop offset="0" stopColor="#fff" /><stop offset=".45" stopColor="#ffe9a8" /><stop offset="1" stopColor="#ffb02e" /></radialGradient>
          <radialGradient id="pm-hub" cx="-.3" cy="-.4" r="1.2"><stop offset="0" stopColor="#ffd08a" /><stop offset=".5" stopColor="#ff8a1e" /><stop offset="1" stopColor="#c25400" /></radialGradient>
          <radialGradient id="pm-gl" cx="0" cy="-.6" r="1"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /></radialGradient>
          {options.map((_, i) => <path key={i} id={"pm-a" + i} d={arcLabel(i, n, 124)} />)}
        </defs>
        <path d="M-60 185h120l20 30h-160z" fill="#0b2470" /><ellipse cx="0" cy="214" rx="120" ry="8" fill="#020a2a" opacity=".5" />
        <circle r="184" fill="#061650" opacity=".5" transform="translate(0,10)" />
        <circle r="182" fill="url(#pm-rim)" /><circle r="174" fill="#0b2470" /><circle r="162" fill="url(#pm-rim)" /><circle r="154" fill="#0a1f63" />
        {Array.from({ length: 24 }, (_, k) => <circle key={k} cx={(Math.cos((k * 15 * Math.PI) / 180) * 168).toFixed(1)} cy={(Math.sin((k * 15 * Math.PI) / 180) * 168).toFixed(1)} r="4.6" fill="url(#pm-bulb)" />)}
        <g className="spin-g" style={{ transform: `rotate(${rot}deg)` }}>
          {options.map((o, i) => { const col = i % 2 ? "#123ea8" : "#fff"; const am = -90 + (i + 0.5) * (360 / n); const ic = (MOVE_ICONS.find(([re]) => re.test(o)) || MOVE_ICONS[5])[1];
            return <g key={i}><path d={seg(i, n, 150)} fill={i % 2 ? "url(#pm-sw)" : "url(#pm-sb)"} />
              <text fontFamily="Archivo Black" fontSize={o.length < 10 ? 12 : o.length < 15 ? 10.5 : 9} fill={col} letterSpacing=".5"><textPath href={"#pm-a" + i} startOffset="50%" textAnchor="middle">{o.toUpperCase()}</textPath></text>
              <g transform={`translate(${(88 * Math.cos((am * Math.PI) / 180)).toFixed(1)} ${(88 * Math.sin((am * Math.PI) / 180)).toFixed(1)}) rotate(${am + 90}) scale(1.25)`} fill="none" stroke={col} strokeWidth="2" dangerouslySetInnerHTML={{ __html: ic }} /></g>; })}
          {options.map((_, i) => { const a = ((-90 + (i * 360) / n) * Math.PI) / 180; return <g key={"l" + i}><path d={`M0 0L${(150 * Math.cos(a)).toFixed(1)} ${(150 * Math.sin(a)).toFixed(1)}`} stroke="#9fb4ea" strokeWidth="1.2" opacity=".7" /><circle cx={(150 * Math.cos(a)).toFixed(1)} cy={(150 * Math.sin(a)).toFixed(1)} r="4" fill="#f2f6ff" stroke="#8aa0d8" /></g>; })}
        </g>
        <circle r="150" fill="url(#pm-gl)" pointerEvents="none" />
        <circle r="44" fill="url(#pm-rim)" /><circle r="38" fill="url(#pm-hub)" /><circle r="38" fill="url(#pm-gl)" />
        <text y="6" textAnchor="middle" fontFamily="Archivo Black" fontSize="16" fill="#fff">SPIN</text>
        <g transform="translate(0,-176)"><path d="M-17-26h34v12l-17 30-17-30z" fill="url(#pm-rim)" stroke="#5a6788" strokeWidth="1.5" /><path d="M-11-22h22v8l-11 20-11-20z" fill="#ff8a1e" /><circle cy="-18" r="4" fill="#fff" /></g>
      </svg>
      <img className="box" src={d.artwork || A + "ezee-boxes-v2.webp"} alt="" /><img className="van" src={d.art2 || A + "ezee-truck-v2.webp"} alt="" />
      <div className="f" style={{ gridTemplateColumns: asksName && boxes === 1 ? "1fr 1fr auto" : `repeat(${Math.max(1, Math.min(3, boxes))},1fr)` }}>
        {asksName && <div><i>Your name</i>{inp("name", "Full name")}</div>}
        {extraIn("", (q, el, k) => <div key={k}><i>{q.replace(/\s*\(optional\)\s*$/i, "")}</i>{el}</div>)}
        <div style={{ gridColumn: boxes > 1 ? `span ${Math.min(3, boxes) - 1}` : undefined }}><i>WhatsApp</i>{phoneIn()}</div>
        {go("Spin", "pm-go", "Spinning…")}
      </div>
    </div>;
  } else if (skin === "service") {
    const n = Math.max(2, options.length);
    body = <div className="c t4">
      <div className="h">{d.title}<small>{d.logo ? brandMark() : brand.toUpperCase()}</small></div>
      <svg className="wh" viewBox="-220 -220 440 440" role="img" aria-label={`Prize wheel: ${options.join(", ")}`}>
        <defs><linearGradient id="pm-gr" x1="0" y1="-1" x2="0" y2="1"><stop offset="0" stopColor="#2f7a60" /><stop offset="1" stopColor="#174536" /></linearGradient>
          <linearGradient id="pm-gold" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#f6e2a0" /><stop offset=".5" stopColor="#c59a3c" /><stop offset="1" stopColor="#8a6420" /></linearGradient></defs>
        <circle r="182" fill="#06140f" transform="translate(0,10)" opacity=".7" />
        <circle r="182" fill="url(#pm-gold)" /><circle r="172" fill="#0a221a" />
        {Array.from({ length: n }, (_, i) => { const a = ((-90 + (i * 360) / n) * Math.PI) / 180; return <circle key={i} cx={(177 * Math.cos(a)).toFixed(1)} cy={(177 * Math.sin(a)).toFixed(1)} r="3.5" fill="#f6e2a0" />; })}
        <g className="spin-g" style={{ transform: `rotate(${rot}deg)` }}>
          <circle r="166" fill="url(#pm-gr)" />
          {Array.from({ length: n }, (_, i) => { const a = ((-90 + (i * 360) / n) * Math.PI) / 180; return <path key={i} d={`M0 0L${(166 * Math.cos(a)).toFixed(1)} ${(166 * Math.sin(a)).toFixed(1)}`} stroke="#0e2e24" strokeWidth="2.5" />; })}
          {options.map((o, i) => { const am = -90 + (i + 0.5) * (360 / n); const r = (am * Math.PI) / 180; const ic = (SERVICE_ICONS.find(([re]) => re.test(o)) || SERVICE_ICONS[7])[1];
            return <g key={i}><text transform={`rotate(${am + 90}) translate(0,-74)`} fill="#e8f3ec" fontFamily="DM Sans" fontWeight="700" fontSize="10" letterSpacing="1" textAnchor="middle">{o.toUpperCase().slice(0, 14)}</text>
              <image href={`${A}ic${ic}.webp`} x={(118 * Math.cos(r) - 24).toFixed(1)} y={(118 * Math.sin(r) - 24).toFixed(1)} width="48" height="48" style={{ filter: "drop-shadow(0 6px 6px rgba(0,0,0,.45))" }} /></g>; })}
        </g>
        <circle r="50" fill="url(#pm-gold)" /><circle r="45" fill="#0d2a20" />
        {d.logo ? <image href={d.logo} x="-30" y="-30" width="60" height="60" preserveAspectRatio="xMidYMid meet" /> : <><text y="3" textAnchor="middle" fontFamily="Cormorant Garamond" fontStyle="italic" fontSize="26" fill="#f4e6c2">{hub[0]}</text><text y="19" textAnchor="middle" fontFamily="DM Sans" fontWeight="700" fontSize="7" letterSpacing="2" fill="#9cc9b2">{hub[1]}</text></>}
        <path d="M-14-198h28l-14 30z" fill="url(#pm-gold)" stroke="#0a221a" strokeWidth="2" />
      </svg>
      <div className="foot" style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
        <div><span style={{ display: "block", width: "auto", marginBottom: 8 }}>{d.copy}</span>{d.collect?.includes("name") && <span className="pm-in-dark" style={{ display: "block", width: "auto", marginBottom: 6 }}>{inp("name", "Your name")}</span>}<span className="pm-in-dark">{phoneIn()}</span></div>
        {go("Spin now", "pm-go", "Spinning…")}
      </div>
    </div>;
  } else if (skin === "pass") {
    const words = d.title.split(" "); const long = words.reduce((m, w, i) => (w.length > words[m].length ? i : m), 0);
    body = <div className="c t5">
      <div className="paper" /><div className="blob b1" /><div className="blob b2" />
      <div className="side"><div className="k">{d.logo ? brandMark() : <span className="sl" />}{brand.toUpperCase()}</div>
        <h3>{words.map((w, i) => <span key={i}>{i === long ? <span className="hl">{w}</span> : w}{" "}</span>)}</h3><p>{d.copy}</p>
        <div className="ticks">{(d.points ? d.points.split("\n").slice(0, 3) : ["Priority access before launch", "Founding price, kept for life", "Early updates from the team"]).map((t, i) => <div key={i}>{t}</div>)}</div>
        <div className="spots"><span /><span /><span /><span /><b>{d.badge || "Founding spots are limited"}</b></div></div>
      <div className="stk s1">A+</div><div className="stk s2">★</div>
      <img className="bag" src={d.artwork || A + "schoolhub-kid.webp"} alt="" /><div className="bagsh" />
      <div className="phsh" />
      <div className="ph"><div className="sc"><div className="nt" />
        <div className="sb"><span>9:41</span><span className="ico"><i /><i /><i /><em /></span></div>
        <div className="apph"><span className="al" /><span>{brand.split(" ")[0]}</span><span className="bell" /></div>
        <div style={{ font: "700 19px/1.05 'Bricolage Grotesque'", marginTop: 10 }}>Your pass is ready</div>
        <div style={{ fontSize: 10, opacity: 0.8, marginTop: 3 }}>Show this on onboarding day</div>
        <div className="pass">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><div style={{ font: "700 9px 'DM Sans'", letterSpacing: ".14em", color: "#7a42ee" }}>FOUNDING MEMBER</div><span className="chip">Verified</span></div>
          <div style={{ display: "flex", gap: 9, alignItems: "center", margin: "9px 0 10px" }}><span className="av">{(result?.name || "You").slice(0, 2).toUpperCase()}</span><div><div style={{ font: "700 14px/1.1 'Bricolage Grotesque'" }}>{result?.name || "Your name"}</div><div style={{ fontSize: 9.5, color: "#6a6690" }}>{brand}</div></div></div>
          <div className="meta"><span>Spot<b>#{result?.code?.slice(-4) || "0214"}</b></span><span>Status<b>{result ? "Confirmed" : "Reserved"}</b></span></div>
          <div className="perf" />
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}><svg className="qr" viewBox="0 0 21 21" shapeRendering="crispEdges"><path fill="#1a1640" d={QR} /></svg><div style={{ fontSize: 9, color: "#6a6690", lineHeight: 1.35 }}>Scan at the gate<br /><b style={{ color: "#1a1640", fontSize: 10 }}>{result?.code || "Your pass code"}</b></div></div>
        </div>
        <div className="wal"><span className="wi" />Add to Wallet</div>
      </div></div>
      {result && <div className="toast"><span className="ti">✓</span><div><b>You&apos;re on the list</b><small>{brand} will message you</small></div></div>}
      <div className="form5">
        <div className="r">{d.collect?.includes("name") ? <span><i>Your name</i>{inp("name", "Full name")}</span> : null}<span><i>{needEmail ? "Email" : "WhatsApp"}</i>{contactIn()}</span></div>
        <div className="r">{extra.slice(0, 1).map((q) => { const i = fields.indexOf(q); const opt = /\(optional\)\s*$/i.test(q); return <span key={i}><i>{q.replace(/\s*\(optional\)\s*$/i, "")}{opt && <em>optional</em>}</i><input name={"q" + i} required={!opt} maxLength={300} placeholder="Type here" /></span>; })}{go("Get my pass →", "pm-go", "Saving…")}</div>
        <div className="fine">No payment needed. We only use your details for launch updates.</div>
      </div>
    </div>;
  } else if (skin === "saas") {
    const [a, b] = halves(d.title);
    body = <div className="c t6">
      <div className="nav"><span className="lg">{brandMark() || <><b />{brand}</>}</span>{d.badge && <span>{d.badge}</span>}</div>
      <h3>{a} <em>{b}</em></h3>
      <div className="p">{d.copy}</div>
      <div className="f">{contactIn()}{go("Join waitlist", "pm-go", "Joining…")}</div>
      {(d.collect?.includes("name") || extra.length > 0) && <div className="f" style={{ marginTop: 6 }}>{d.collect?.includes("name") && inp("name", "Your name")}{extraIn("")}</div>}
      <div className="feats">{(d.points ? d.points.split("\n") : options.length ? options : ["Sales", "Inventory", "Invoices"]).slice(0, 3).map((x) => <span key={x}>{x}</span>)}</div>
      <img className="dash" src={d.artwork || A + "lumi-dashboard.webp"} alt="" />
      <div className="q">{(d.faq ? d.faq.split("\n") : [`What does ${brand} do?`, "When do you launch?", "Is it really free?"]).slice(0, 3).map((x) => <div key={x}>{x}<span>+</span></div>)}</div>
    </div>;
  } else if (skin === "cinema") {
    const pics = [d.artwork || A + "infobliz-standard.webp", d.art2 || A + "infobliz-couple.webp", d.art3 || A + "infobliz-squad.webp"];
    const [day = "", num = ""] = String(d.badge || "").split(" ");
    body = <div className="c t7">
      <div className="hd"><div><h3>{d.title}</h3><div className="s">{d.logo ? brandMark() : brand.toUpperCase()} · {d.copy}</div></div>{d.badge && <div className="date"><small>{day.toUpperCase()}</small>{num}</div>}</div>
      {tiers.slice(0, 3).map((t, i) => <div key={i} className={"tr" + (tier === i ? " on" : "")} onClick={() => setTier(i)} role="radio" aria-checked={tier === i} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setTier(i)}><img src={pics[i]} alt="" /><div><b>{t.name}</b><span>{t.detail}</span></div><div className="pr">{t.price}<small>{["", "Most picked", "Best value"][i]}</small></div></div>)}
      <div className="qty"><span>Tickets</span><span><button type="button" className="pm-q" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button> {qty} <button type="button" className="pm-q" onClick={() => setQty((q) => Math.min(10, q + 1))}>+</button></span></div>
      <div className="pm-row">{d.collect?.includes("name") && inp("name", "Your name", { cls: "pm-dk" })}{contactIn("pm-dk")}</div>
      {go("Hold my seat", "go", "Holding…")}
    </div>;
  } else if (skin === "gift") {
    const [w1, ...rest] = String(d.reward || "Free gift").split(" ");
    body = <div className="c t8">
      <span className="tag">{d.badge || "FOR THIS WEEK ONLY"}</span>
      <h3>{d.title}</h3>
      <div className="p">{d.copy}</div>
      <div className="steps"><div><i>1</i>Tap claim</div><div><i>2</i>Get your code</div><div><i>3</i>{d.redeemNote ? d.redeemNote.slice(0, 28) : "Use it before it ends"}</div></div>
      <div className="pm-gf">{d.collect?.includes("name") && inp("name", "Your name")}{contactIn()}</div>
      {go("Claim my offer", "b", "Claiming…")}
      <img className="gift" src={d.artwork || A + "grace-giftbox.webp"} alt="" />
      <img className="cp" src={d.art2 || A + "grace-coupon.webp"} alt="" /><div className="cpt"><b>{w1.toUpperCase()}</b><span>{rest.join(" ").toUpperCase()}</span></div>
      <div className="foot"><span>{days ? `Valid for ${days} days` : brand}</span><span>One code per person</span></div>
    </div>;
  } else if (skin === "eventhero") {
    body = <div className="c t9">
      <img className="bg" src={d.artwork || A + "nhea-ticket-table-v2.webp"} alt="" style={{ objectPosition: "50% 30%" }} />
      <div className="nav"><b>{brandMark() || brand.toUpperCase()}</b>{d.badge && <span>{d.badge}</span>}</div>
      <h3>{d.title}</h3>
      <div className="p">{d.copy}</div>
      <div className="form">
        <div className="grid2">
          {tiers.length > 0 && <label className="fld"><span><i>Ticket type</i><select value={tier} onChange={(e) => setTier(Number(e.target.value))}>{tiers.map((t, i) => <option key={i} value={i}>{t.name}{t.price ? ` · ${t.price}` : ""}</option>)}</select></span>▾</label>}
          {extraIn("", (q, el, k) => <label key={k} className="fld"><span><i>{q.replace(/\s*\(optional\)\s*$/i, "")}</i>{el}</span></label>)}
          {d.collect?.includes("name") && <label className="fld"><span><i>Full name</i>{inp("name", "Your name")}</span></label>}
          <label className="fld"><span><i>{needEmail ? "Email" : "Phone"}</i>{contactIn()}</span></label>
        </div>
        <div className="go">{go("Find my seat", "pm-go", "Saving…")}<span className="qr"><svg viewBox="0 0 21 21" width="100%" height="100%" shapeRendering="crispEdges"><path fill="#0a1a44" d={QR} /></svg></span><span className="qrt">Scan to open on your phone</span></div>
      </div>
    </div>;
  } else if (skin === "ambassador") {
    const [a, b] = halves(d.title);
    const tierRows = tiers.slice(0, 3);
    body = <div className="c t10">
      <div className="k">{d.logo ? brandMark() : (d.badge || brand).toUpperCase()}</div>
      <div className="seal"><div><span><b>{brand.trim()[0]?.toUpperCase()}</b>AMBASSADOR</span></div></div>
      <h3>{a}<br /><em>{b}</em></h3>
      <p className="t">{d.copy}</p>
      <div className="perks">{(d.points ? d.points.split("\n") : ["Your own tracking link", "Reward tiers to unlock", "Featured on our page"]).slice(0, 3).map((x, i) => <div key={i}><b>{["1", "3", "★"][i]}</b>{x}</div>)}</div>
      {tierRows.length > 0 && <div className="tiers">{tierRows.map((t, i) => <div key={i} className={["t-b", "t-s", "t-g"][i]}><b>{t.name}</b>{t.detail}</div>)}</div>}
      <div className="form"><h4>Apply in one minute</h4>
        <div className="g2">
          {d.collect?.includes("name") && <label className="f"><i>Full name</i>{inp("name", "Your name")}</label>}
          <label className="f"><i>{needEmail ? "Email" : "WhatsApp"}</i>{contactIn()}</label>
          {extraIn("", (q, el, k) => <label key={k} className="f"><i>{q.replace(/\s*\(optional\)\s*$/i, "")}</i>{el}</label>)}
        </div>
        {go("Apply to be an ambassador", "pm-go", "Sending…")}
      </div>
    </div>;
  } else if (skin === "ugc") {
    const words = d.title.split(" ");
    const hi = words.findIndex((w) => w.toLowerCase().replace(/[^a-z]/g, "") === String(d.badge || "").toLowerCase().replace(/[^a-z]/g, ""));
    const reels = [d.artwork, d.art2, d.art3];
    const labels = (d.points ? d.points.split("\n") : ["Hook ideas", "Unboxing", "Day in my shop"]);
    body = <div className="c t11">
      <div className="top">{d.logo ? brandMark() : <span className="lg"><i>{brand.trim()[0]?.toUpperCase()}</i>{brand}</span>}<span className="pill">Paid brief</span></div>
      <h3>{words.map((w, i) => <span key={i}>{i === hi ? <span className="hl">{w}</span> : w}{" "}</span>)}</h3>
      <p className="t">{d.copy}</p>
      <div className="reel">{[0, 1, 2].map((i) => <div key={i} style={reels[i] ? { backgroundImage: `url(${reels[i]})`, backgroundSize: "cover", backgroundPosition: "center" } : { background: ["radial-gradient(80% 60% at 50% 30%,#ff9a4a,#5a2408)", "radial-gradient(80% 60% at 50% 30%,#ffd36a,#6a4a08)", "radial-gradient(80% 60% at 50% 30%,#f06a3a,#3a1206)"][i] }}><span>{labels[i] || ""}</span></div>)}</div>
      <div className="facts">{(d.facts ? d.facts.split("\n") : []).slice(0, 4).map((x, i) => { const [l, v = ""] = x.split("|").map((y) => y.trim()); return <div key={i}><i>{l}</i><b>{v}</b></div>; })}</div>
      <div className="form"><h4>Apply as a creator</h4>
        <div className="g2">
          {d.collect?.includes("name") && <label className="f"><i>Full name</i>{inp("name", "Your name")}</label>}
          <label className="f"><i>{needEmail ? "Email" : "WhatsApp"}</i>{contactIn()}</label>
          {extraIn("", (q, el, k) => <label key={k} className="f"><i>{q.replace(/\s*\(optional\)\s*$/i, "")}</i>{el}</label>)}
        </div>
        {go("Send my application", "pm-go", "Sending…")}
      </div>
    </div>;
  }

  return (
    <div className="pm-wrap" ref={wrapRef} style={compact ? { minHeight: 0, padding: "14px 12px", borderRadius: 18 } : undefined}>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Bodoni+Moda:wght@400;700&family=Bricolage+Grotesque:wght@400;600;700;800&family=Cormorant+Garamond:ital,wght@0,600;1,500&family=DM+Sans:wght@400;600;700&display=swap" />
      <div style={{ width: W * scale, height: 655 * scale }}>
        <form ref={formRef} className="pm-scale" style={{ transform: `scale(${scale})` }} onSubmit={onSubmit}>
          <div className="pm" data-skin={skin}>
            {demo && <span className="pm-demo">Sample preview</span>}
            {error && <p className="pm-err" role="alert">{error}</p>}
            {body}
            {resultBox}
          </div>
        </form>
      </div>
      {!compact && <footer className="pm-foot"><span>Your details go only to {brand} and are never sold. </span><a href="https://blizsocials.com/discover?ref=rewards" target="_blank" rel="noopener">Campaign by Blizsocials</a></footer>}
    </div>
  );
}
