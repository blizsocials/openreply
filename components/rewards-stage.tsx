"use client";

/**
 * The customer-facing Rewards experience: a branded stage in the client's own
 * colours, the game as the centrepiece, and a prize ticket at the end.
 * Used for live campaign links and for staff sample previews.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import "./rewards-stage.css";
import { PremiumStage, PREMIUM_SKINS } from "./rewards-premium";
const inDays = (n: number) => new Date(Date.now() + n * 86400000);

export type StagePage = {
  name: string;
  customer_page: {
    title: string; copy: string; type: string; options?: string[]; answers?: string[]; question?: string; weights?: number[];
    skin?: string; color?: string; gradientEnd?: string; accent?: string; artwork?: string; reward?: string | number; days?: number;
    collect?: string[]; fields?: string[]; phoneRequired?: boolean; eligibility?: string; redeemNote?: string; whatsapp?: string;
  };
};
type Result = { code?: string; reward?: string; state?: string; refCode?: string };

const hex = (v: string | undefined, d: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
const light = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 150; };
const GAMES = ["Spin wheel", "Mystery box", "Quiz", "Reward menu"];

const COPY: Record<string, { action: string; sheet: string; fine?: string }> = {
  "Spin wheel": { action: "Spin the wheel", sheet: "Spin the wheel" },
  "Mystery box": { action: "Open my box", sheet: "Open your box" },
  Quiz: { action: "Reveal my reward", sheet: "Your answer" },
  "Reward menu": { action: "Claim this reward", sheet: "Pick your treat" },
  Waitlist: { action: "Join the list", sheet: "Be first to know" },
  Event: { action: "Save my spot", sheet: "Save your spot" },
  Offer: { action: "Claim my offer", sheet: "Claim your offer" },
  Feedback: { action: "Send and get my thank-you", sheet: "Tell us how we did" },
  Referral: { action: "Submit my order", sheet: "Your order" },
  Loyalty: { action: "Add my stamp", sheet: "Collect your stamp" },
  Advocates: { action: "Get my link", sheet: "Become an advocate" },
};

const GIFT = "M-4.5 -1.5h9v6h-9zM-5.5 -4h11v2.5h-11zM-.8 -4h1.6v8.5h-1.6zM0 -4c-2.5-3.5-5-2-3.2-.2M0 -4c2.5-3.5 5-2 3.2-.2";
const STAR = "M0-5 1.5-1.6 5.2-1.5 2.3.8 3.3 4.4 0 2.3-3.3 4.4-2.3.8-5.2-1.5-1.5-1.6Z";
function glyph(p: string) { return /%/.test(p) ? "%" : /₦|\bN\d|naira/i.test(p) ? "₦" : /free|gift|wrap|sample|card/i.test(p) ? "gift" : "star"; }

function Wheel({ prizes, weights, initial, rotation, phase, winner }: { prizes: string[]; weights?: number[]; initial: string; rotation: number; phase: "idle" | "spinning" | "won"; winner: number }) {
  const n = Math.max(prizes.length, 2), R = 96;
  const w = weights && weights.length === prizes.length ? weights : null;
  const jackpot = w && new Set(w).size > 1 ? w.indexOf(Math.min(...w)) : -1;
  const metal = (k: number) => `color-mix(in oklab, var(--rs-accent) ${100 - Math.abs(k)}%, ${k > 0 ? "white" : "black"})`;
  const discRef = useRef<SVGSVGElement>(null), flapRef = useRef<SVGGElement>(null);
  // The pointer flicks each time a peg passes it, read from the disc's live rotation.
  useEffect(() => {
    if (phase !== "spinning" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, last = -1;
    const step = 360 / n;
    const tick = () => {
      const m = discRef.current && getComputedStyle(discRef.current).transform;
      if (m && m !== "none") {
        const [a, b] = m.slice(7, -1).split(",").map(Number);
        const deg = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
        const slot = Math.floor(deg / step);
        if (slot !== last && last !== -1 && flapRef.current) { flapRef.current.style.transition = "none"; flapRef.current.style.transform = "rotate(-22deg)"; requestAnimationFrame(() => { if (flapRef.current) { flapRef.current.style.transition = "transform .18s cubic-bezier(.3,1.6,.5,1)"; flapRef.current.style.transform = "rotate(0deg)"; } }); }
        last = slot;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, n]);
  const seg = prizes.map((p, i) => {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2, mid = (a0 + a1) / 2;
    const label = p.length > 28 ? p.slice(0, 27) + "…" : p;
    const span = (a1 - a0) * 0.86, fit = (r: number, t: string) => Math.min(11, (r * span) / (t.length * 0.56));
    let lines = [label], size = fit(80, label);
    if (size < 8.5 && label.includes(" ")) {
      const words = label.split(" "); let best = [label, ""], gap = 1e9;
      for (let k = 1; k < words.length; k++) { const l1 = words.slice(0, k).join(" "), l2 = words.slice(k).join(" "), g = Math.abs(l1.length - l2.length); if (g < gap) { gap = g; best = [l1, l2]; } }
      const two = Math.min(fit(81, best[0]), fit(71, best[1]));
      if (two > size) { lines = best; size = two; }
    }
    const bottom = Math.sin(mid) > 0.05;
    const s0 = mid - span / 2, s1 = mid + span / 2;
    const pt = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
    const arc = (r: number) => (bottom ? `M${pt(r, s1)} A${r} ${r} 0 0 0 ${pt(r, s0)}` : `M${pt(r, s0)} A${r} ${r} 0 0 1 ${pt(r, s1)}`);
    const curved = size >= 5.4;
    return { label, lines, i, a0, mid, size: curved ? size : Math.min(9, 60 / (label.length * 0.56)), curved, arc, bottom, g: glyph(p), d: `M0 0L${pt(R, a0)}A${R} ${R} 0 0 1 ${pt(R, a1)}Z` };
  });
  const dark = "color-mix(in oklab, var(--rs-base) 40%, black)";
  return (
    <div className="rs-wheel" data-phase={phase} role="img" aria-label={`Prize wheel: ${prizes.join(", ")}`}>
      <svg className="rs-frame" viewBox="-130 -128 260 268" aria-hidden="true">
        <defs>
          <linearGradient id="rs-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={metal(55)} /><stop offset=".3" stopColor="var(--rs-accent)" /><stop offset=".5" stopColor={metal(-35)} /><stop offset=".7" stopColor={metal(20)} /><stop offset="1" stopColor={metal(-45)} /></linearGradient>
          <linearGradient id="rs-metal-in" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stopColor={metal(55)} /><stop offset=".5" stopColor="var(--rs-accent)" /><stop offset="1" stopColor={metal(-50)} /></linearGradient>
          <radialGradient id="rs-hub" cx=".35" cy=".3" r=".85"><stop offset="0" stopColor={metal(70)} /><stop offset=".55" stopColor="var(--rs-accent)" /><stop offset="1" stopColor={metal(-50)} /></radialGradient>
          <linearGradient id="rs-stand" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={metal(-60)} /><stop offset=".5" stopColor={metal(25)} /><stop offset="1" stopColor={metal(-60)} /></linearGradient>
          <filter id="rs-drop" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000" floodOpacity=".5" /></filter>
        </defs>
        <path d="M-9 100 L-24 118 L24 118 L9 100 Z" fill="url(#rs-stand)" />
        <rect x="-62" y="116" width="124" height="11" rx="5.5" fill="url(#rs-stand)" />
        <rect x="-62" y="116" width="124" height="2" rx="1" fill="#fff" opacity=".25" />
        <ellipse cx="0" cy="133" rx="86" ry="5" fill="#000" opacity=".45" />
        <circle r="114" fill={dark} filter="url(#rs-drop)" />
        <circle r="111" fill="url(#rs-metal)" />
        <circle r="110.3" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth=".6" />
        <circle r="102.8" fill="url(#rs-metal-in)" />
        <circle r="99.2" fill={dark} />
      </svg>
      <svg ref={discRef} className="rs-disc" viewBox="-130 -128 260 268" style={{ transform: `rotate(${rotation}deg)` }} aria-hidden="true">
        <defs>
          <radialGradient id="rs-seg-a" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse"><stop offset=".2" stopColor="color-mix(in oklab, var(--rs-lift) 62%, black)" /><stop offset=".92" stopColor="color-mix(in oklab, var(--rs-lift) 90%, white)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-lift) 70%, black)" /></radialGradient>
          <radialGradient id="rs-seg-b" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse"><stop offset=".2" stopColor="color-mix(in oklab, var(--rs-base) 55%, black)" /><stop offset=".92" stopColor="color-mix(in oklab, var(--rs-base) 88%, white)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-base) 60%, black)" /></radialGradient>
          <radialGradient id="rs-seg-j" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse"><stop offset=".2" stopColor={metal(-40)} /><stop offset=".75" stopColor="var(--rs-accent)" /><stop offset=".93" stopColor={metal(40)} /><stop offset="1" stopColor={metal(-30)} /></radialGradient>
          <filter id="rs-raise" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx=".4" dy=".8" stdDeviation=".7" floodColor="#000" floodOpacity=".6" /></filter>
          <filter id="rs-glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3" /></filter>
          {seg.map((s) => [0, 1, 2].map((k) => { const r = [81, 71, 62][k] - (s.bottom ? 2.5 : 0); return <path key={`a${s.i}-${k}`} id={`rs-arc-${s.i}-${k}`} d={s.arc(r)} fill="none" />; }))}
        </defs>
        {seg.map((s) => <path key={s.i} d={s.d} fill={s.i === jackpot ? "url(#rs-seg-j)" : s.i % 2 ? "url(#rs-seg-b)" : "url(#rs-seg-a)"} />)}
        {phase === "won" && winner >= 0 && seg[winner] && <path className="rs-win-seg" d={seg[winner].d} fill="var(--rs-accent)" filter="url(#rs-glow)" />}
        {seg.map((s) => {
          const j = s.i === jackpot, fill = j ? "color-mix(in oklab, var(--rs-base) 85%, black)" : "var(--rs-ink)";
          const deg = (s.mid * 180) / Math.PI, gr = j || s.lines.length > 1 ? 47 : 52, gx = gr * Math.cos(s.mid), gy = gr * Math.sin(s.mid);
          return <g key={"t" + s.i}>
            {s.curved
              ? s.lines.map((t, k) => <text key={k} fill={fill} fontFamily="'Bricolage Grotesque', sans-serif" fontWeight={800} fontSize={s.size} letterSpacing=".2" filter={j ? undefined : "url(#rs-raise)"}><textPath href={`#rs-arc-${s.i}-${s.bottom ? s.lines.length - 1 - k : k}`} startOffset="50%" textAnchor="middle">{t}</textPath></text>)
              : <text transform={Math.cos(s.mid) < -0.01 ? `rotate(${deg}) translate(84 0) rotate(180)` : `rotate(${deg}) translate(84 0)`} textAnchor={Math.cos(s.mid) < -0.01 ? "start" : "end"} dominantBaseline="middle" fill={fill} fontFamily="'Bricolage Grotesque', sans-serif" fontWeight={800} fontSize={s.size} filter={j ? undefined : "url(#rs-raise)"}>{s.label}</text>}
            <g transform={`translate(${gx} ${gy}) rotate(${s.bottom ? deg - 90 : deg + 90})`}>
              <circle r="8.5" fill={j ? "color-mix(in oklab, var(--rs-base) 85%, black)" : "color-mix(in oklab, var(--rs-accent) 92%, transparent)"} filter="url(#rs-raise)" />
              {s.g === "gift" ? <path d={GIFT} fill="none" stroke={j ? "var(--rs-accent)" : "var(--rs-base)"} strokeWidth="1.1" strokeLinejoin="round" strokeLinecap="round" />
                : s.g === "star" ? <path d={STAR} fill={j ? "var(--rs-accent)" : "var(--rs-base)"} />
                : <text textAnchor="middle" dominantBaseline="central" fontFamily="'DM Sans', sans-serif" fontWeight={700} fontSize={9.5} fill={j ? "var(--rs-accent)" : "var(--rs-base)"}>{s.g}</text>}
            </g>
            {j && <text fontFamily="'DM Sans', sans-serif" fontWeight={700} fontSize="5.2" letterSpacing="1.2" fill={fill} opacity=".8"><textPath href={`#rs-arc-${s.i}-2`} startOffset="50%" textAnchor="middle">JACKPOT</textPath></text>}
          </g>;
        })}
        {seg.map((s) => <line key={"l" + s.i} x1={22 * Math.cos(s.a0)} y1={22 * Math.sin(s.a0)} x2={(R - 1) * Math.cos(s.a0)} y2={(R - 1) * Math.sin(s.a0)} stroke="url(#rs-metal)" strokeWidth="2.2" strokeLinecap="round" filter="url(#rs-raise)" />)}
        {seg.map((s) => <g key={"p" + s.i} filter="url(#rs-raise)"><circle cx={(R - 4.5) * Math.cos(s.a0)} cy={(R - 4.5) * Math.sin(s.a0)} r="3" fill="url(#rs-hub)" /><circle cx={(R - 4.5) * Math.cos(s.a0) - .9} cy={(R - 4.5) * Math.sin(s.a0) - .9} r=".9" fill="#fff" opacity=".7" /></g>)}
      </svg>
      <svg className="rs-top" viewBox="-130 -128 260 268" aria-hidden="true">
        <defs><linearGradient id="rs-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
        {Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * 2 * Math.PI; return <g key={i}><circle cx={106.9 * Math.cos(a)} cy={106.9 * Math.sin(a)} r="2.6" fill={dark} /><circle className="rs-bulb" cx={106.9 * Math.cos(a)} cy={106.9 * Math.sin(a)} r="1.9" style={{ animationDelay: `${-(i % 4) * 0.4}s` }} /></g>; })}
        <path d="M-94 -10 A94 94 0 0 1 94 -10 Q0 -44 -94 -10Z" fill="url(#rs-gloss)" />
        <circle r="25" fill={dark} filter="url(#rs-drop)" />
        <circle r="23" fill="url(#rs-hub)" />
        <circle r="17.5" fill="var(--rs-base)" stroke={metal(-55)} strokeWidth="1.2" />
        <circle r="17.5" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth=".6" transform="translate(0 .8)" />
        <text textAnchor="middle" dominantBaseline="central" fill="var(--rs-accent)" fontFamily="'Bricolage Grotesque', sans-serif" fontWeight={800} fontSize={18}>{initial}</text>
        <ellipse cx="-8" cy="-12" rx="10" ry="4.2" fill="#fff" opacity=".32" transform="rotate(-32 -8 -12)" />
        <g transform="translate(0 -117)" filter="url(#rs-drop)">
          <g ref={flapRef} style={{ transformOrigin: "0px -6px" }}>
            <path d="M0 25 L-12.5 -1.5 A14 14 0 1 1 12.5 -1.5 Z" fill="url(#rs-metal)" stroke={metal(-60)} strokeWidth=".8" />
            <path d="M0 21 L-7 4" stroke="#fff" strokeOpacity=".4" strokeWidth="1.2" strokeLinecap="round" />
          </g>
          <circle cy="-6" r="5.2" fill={dark} /><circle cy="-6" r="3.4" fill="url(#rs-hub)" /><circle cx="-1.2" cy="-7.2" r="1.1" fill="#fff" opacity=".75" />
        </g>
      </svg>
    </div>
  );
}

const LINE_ICONS: Record<string, string> = {
  gift: "M-6 -1h12v8h-12zM-7 -4h14v3h-14zM0 -4v11M0 -4c-3-4-6-2-3.5 0M0 -4c3-4 6-2 3.5 0",
  "%": "M-5 5 5 -5M-4 -3.5a1.6 1.6 0 1 0 .1 0M4 3.5a1.6 1.6 0 1 0 .1 0",
  "₦": "M-4 6v-12l8 12v-12M-6 -1h12M-6 2h12",
  star: "M0-6 1.8-1.9 6.2-1.8 2.7 1 3.9 5.4 0 2.8-3.9 5.4-2.7 1-6.2-1.8-1.8-1.9Z",
};

function splitLabel(p: string, max = 13) {
  if (p.length <= max || !p.includes(" ")) return [p];
  const words = p.split(" "); let best = [p], gap = 1e9;
  for (let k = 1; k < words.length; k++) { const a = words.slice(0, k).join(" "), b = words.slice(k).join(" "), g = Math.abs(a.length - b.length); if (g < gap) { gap = g; best = [a, b]; } }
  return best;
}

/** Flat, crafted wheels: Velvet (leather and gold inlay) and Pop (cream, bold numbers, hot jackpot). */
function FlatWheel({ prizes, weights, rotation, phase, winner, skin }: { prizes: string[]; weights?: number[]; rotation: number; phase: "idle" | "spinning" | "won"; winner: number; skin: "velvet" | "pop" }) {
  const n = Math.max(prizes.length, 2), R = 100, pop = skin === "pop";
  const w = weights && weights.length === prizes.length ? weights : null;
  const jackpot = w && new Set(w).size > 1 ? w.indexOf(Math.min(...w)) : -1;
  const pt = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  const cream = pop ? "color-mix(in oklab, var(--rs-accent) 10%, #fff8ee)" : "color-mix(in oklab, var(--rs-accent) 28%, #f6e9dc)";
  const creamAlt = "color-mix(in oklab, var(--rs-accent) 24%, #ffeedd)";
  const deep = "color-mix(in oklab, var(--rs-base) 86%, #7a0f1d)";
  const gold = pop ? "color-mix(in oklab, var(--rs-accent) 70%, #b86a1a)" : "color-mix(in oklab, var(--rs-accent) 50%, #c99a4a)";
  const brown = "color-mix(in oklab, var(--rs-base) 65%, #6b3a1f)";
  const ink = (i: number) => (i === jackpot ? (pop ? "#fff" : "color-mix(in oklab, var(--rs-base) 80%, black)") : pop ? brown : i % 2 ? cream : "var(--rs-base)");
  const segFill = (i: number) => (i === jackpot ? (pop ? `url(#rs-${skin}-hot)` : `url(#rs-velvet-gold)`) : pop ? (i % 2 ? creamAlt : cream) : i % 2 ? deep : cream);
  const arcPath = (i: number) => { const a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2; return `M0 0L${pt(R, a0)}A${R} ${R} 0 0 1 ${pt(R, a1)}Z`; };
  return (
    <div className="rs-wheel rs-flat" data-skin={skin} data-phase={phase} role="img" aria-label={`Prize wheel: ${prizes.join(", ")}`}>
      <svg className="rs-disc" viewBox="-130 -128 260 268" style={{ transform: `rotate(${rotation}deg)` }} aria-hidden="true">
        <defs>
          <linearGradient id={`rs-${skin}-hot`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="color-mix(in oklab, var(--rs-accent) 45%, #ff3b2f)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-accent) 35%, #ff2f9a)" /></linearGradient>
          <filter id={`rs-${skin}-emboss`}><feDropShadow dx="0" dy=".5" stdDeviation=".35" floodColor="#000" floodOpacity=".3" /></filter>
          <linearGradient id="rs-velvet-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="color-mix(in oklab, var(--rs-accent) 70%, #fff6dc)" /><stop offset=".5" stopColor="color-mix(in oklab, var(--rs-accent) 60%, #c99a4a)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-accent) 55%, #8a5a1a)" /></linearGradient>
          <pattern id="rs-velvet-grain" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".35" fill="#000" opacity=".09" /><circle cx="3.6" cy="3.2" r=".3" fill="#fff" opacity=".08" /></pattern>
          <radialGradient id={`rs-${skin}-vignette`} cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse"><stop offset=".7" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity={pop ? 0.06 : 0.18} /></radialGradient>
        </defs>
        {prizes.map((_, i) => <path key={i} d={arcPath(i)} fill={segFill(i)} />)}
        {!pop && prizes.map((_, i) => <path key={"g" + i} d={arcPath(i)} fill="url(#rs-velvet-grain)" />)}
        <circle r={R} fill={`url(#rs-${skin}-vignette)`} />
        {prizes.map((p, i) => {
          const a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2, deg = (((a0 + a1) / 2) * 180) / Math.PI;
          const m = pop ? p.match(/^(\d+)\s*%\s*(.*)$/) : null;
          const lines = m ? [] : splitLabel(p, pop ? 13 : 9);
          const longest = Math.max(1, ...lines.map((l) => l.length));
          const size = pop ? Math.min(12.5, 92 / longest) : Math.min(13, 90 / longest);
          const up = Math.sin(((a0 + a1) / 2)) > 0.05;
          const c = ink(i), icon = glyph(p);
          return (
            <g key={"t" + i} transform={`rotate(${deg}) translate(${pop ? 62 : 60} 0) rotate(${up ? -90 : 90})`} fill={c} filter={`url(#rs-${skin}-emboss)`}>
              {!pop && <path d={LINE_ICONS[icon]} transform={`translate(0 ${-lines.length * size * 0.56 - 11}) scale(1.35)`} fill="none" stroke={c} strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />}
              {m ? <>
                <text textAnchor="middle" y="0" fontFamily="'Archivo Black', 'Bricolage Grotesque', sans-serif" fontSize="24" letterSpacing="-.5">{m[1]}<tspan fontSize="12" dy="-9">%</tspan></text>
                <text textAnchor="middle" y="13" fontFamily="'Archivo Black', 'Bricolage Grotesque', sans-serif" fontSize="9.5" letterSpacing=".8">{(m[2] || "off").toUpperCase()}</text>
              </> : lines.map((l, k) => <text key={k} textAnchor="middle" dominantBaseline="middle" y={(k - (lines.length - 1) / 2) * size * 1.12} fontFamily={pop ? "'Archivo Black', 'Bricolage Grotesque', sans-serif" : "'Cormorant Garamond', Georgia, serif"} fontWeight={pop ? 400 : 700} fontSize={size} letterSpacing={pop ? ".4" : ".15"}>{pop ? l.toUpperCase() : l}</text>)}
            </g>
          );
        })}
        {prizes.map((_, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return <line key={"d" + i} x1="0" y1="0" x2={(R * Math.cos(a)).toFixed(2)} y2={(R * Math.sin(a)).toFixed(2)} stroke={gold} strokeWidth={pop ? 0.7 : 1.3} opacity={pop ? 0.55 : 1} />; })}
        {phase === "won" && winner >= 0 && winner < n && <path className="rs-win-seg" d={arcPath(winner)} fill="#fff" />}
      </svg>
      <svg className="rs-top" viewBox="-130 -128 260 268" aria-hidden="true">
        <defs>
          <radialGradient id={`rs-${skin}-knob`} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#fff7df" /><stop offset=".45" stopColor={gold} /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-accent) 35%, #3a2208)" /></radialGradient>
          <filter id={`rs-${skin}-soft`} x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="6" stdDeviation="7" floodColor="#000" floodOpacity=".4" /></filter>
        </defs>
        {pop ? <>
          <circle r={R + 7} fill="none" stroke={cream} strokeWidth="13" />
          <circle r={R + 1} fill="none" stroke={gold} strokeWidth="2.2" />
          <circle r={R + 13.2} fill="none" stroke={brown} strokeWidth="1" opacity=".4" />
          {prizes.map((_, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2, x = (R + 7) * Math.cos(a), y = (R + 7) * Math.sin(a); return <g key={i} filter={`url(#rs-${skin}-soft)`}><circle cx={x} cy={y} r="5.6" fill="#fff" /><circle cx={x} cy={y} r="4.3" fill="color-mix(in oklab, var(--rs-accent) 70%, #ff8a00)" /><circle cx={x - 1.3} cy={y - 1.4} r="1.4" fill="#fff" opacity=".85" /></g>; })}
        </> : <>
          <circle r={R + 1.2} fill="none" stroke={gold} strokeWidth="2.6" />
          <circle r={R + 5.2} fill="none" stroke="color-mix(in oklab, var(--rs-base) 70%, black)" strokeWidth="5.4" />
          <circle r={R + 8.6} fill="none" stroke={gold} strokeWidth="1.4" />
        </>}
        <g filter={`url(#rs-${skin}-soft)`}>
          {pop ? <><circle r="25" fill="color-mix(in oklab, var(--rs-accent) 55%, #ffe1a6)" /><circle r="22" fill={`url(#rs-pop-hub)`} /></>
            : <><circle r="21" fill={cream} /><circle r="20" fill="none" stroke={gold} strokeWidth="1" /><circle r="12.5" fill={`url(#rs-${skin}-knob)`} /><circle cx="-3.6" cy="-4.2" r="3" fill="#fff" opacity=".65" /></>}
        </g>
        {pop && <defs><radialGradient id="rs-pop-hub" cx=".4" cy=".3" r=".9"><stop offset="0" stopColor="color-mix(in oklab, var(--rs-base) 50%, #8a4a22)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-base) 65%, #2a1306)" /></radialGradient></defs>}
        {pop && <text textAnchor="middle" dominantBaseline="central" fill="#fff" fontFamily="'Archivo Black', sans-serif" fontSize="10.5" letterSpacing=".6">SPIN</text>}
        <g transform={`translate(0 ${pop ? -118 : -112})`} filter={`url(#rs-${skin}-soft)`}>
          {pop ? <><path d="M0 22 L-12 6 A14 14 0 1 1 12 6 Z" fill="color-mix(in oklab, var(--rs-base) 62%, #3b1d0b)" stroke={cream} strokeWidth="1.6" /><circle cy="-2" r="4.4" fill="#fff" opacity=".3" /></>
            : <><path d="M0 18 L-8.5 1 A9.5 9.5 0 1 1 8.5 1Z" fill={`url(#rs-${skin}-knob)`} /><circle cy="-2.5" r="2.4" fill="color-mix(in oklab, var(--rs-base) 70%, black)" /></>}
        </g>
      </svg>
    </div>
  );
}

function GiftBox({ open }: { open: boolean }) {
  const metal = (k: number) => `color-mix(in oklab, var(--rs-accent) ${100 - Math.abs(k)}%, ${k > 0 ? "white" : "black"})`;
  return (
    <div className="rs-box" data-open={open} role="img" aria-label={open ? "The box is open" : "A wrapped mystery box"}>
      <svg viewBox="-120 -150 240 260" aria-hidden="true">
        <defs>
          <linearGradient id="rs-bx-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="color-mix(in oklab, var(--rs-lift) 92%, white)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-lift) 60%, black)" /></linearGradient>
          <linearGradient id="rs-bx-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="color-mix(in oklab, var(--rs-lift) 62%, black)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-lift) 38%, black)" /></linearGradient>
          <linearGradient id="rs-bx-lid" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="color-mix(in oklab, var(--rs-lift) 80%, white)" /><stop offset="1" stopColor="color-mix(in oklab, var(--rs-lift) 85%, black)" /></linearGradient>
          <linearGradient id="rs-bx-rib" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={metal(-35)} /><stop offset=".45" stopColor={metal(45)} /><stop offset=".55" stopColor="var(--rs-accent)" /><stop offset="1" stopColor={metal(-40)} /></linearGradient>
          <radialGradient id="rs-bx-light" cx=".5" cy="1" r="1"><stop offset="0" stopColor={metal(70)} stopOpacity=".95" /><stop offset=".6" stopColor="var(--rs-accent)" stopOpacity=".35" /><stop offset="1" stopColor="var(--rs-accent)" stopOpacity="0" /></radialGradient>
          <filter id="rs-bx-shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#000" floodOpacity=".5" /></filter>
        </defs>
        <ellipse cx="0" cy="98" rx="92" ry="9" fill="#000" opacity=".45" />
        <g className="rs-bx-rays">{Array.from({ length: 9 }, (_, i) => <path key={i} d="M0 0 L-9 -170 L9 -170 Z" transform={`translate(0 -18) rotate(${(i - 4) * 14})`} fill="url(#rs-bx-light)" />)}</g>
        <g filter="url(#rs-bx-shadow)">
          <path d="M-78 -12 L52 -12 L52 94 L-78 94 Z" fill="url(#rs-bx-front)" />
          <path d="M52 -12 L82 -30 L82 76 L52 94 Z" fill="url(#rs-bx-side)" />
          <path d="M-78 -12 L52 -12 L82 -30 L-48 -30 Z" fill="color-mix(in oklab, var(--rs-lift) 30%, black)" />
          <path className="rs-bx-inside" d="M-70 -14 L48 -14 L72 -28 L-46 -28 Z" fill="#000" opacity=".35" />
          <path d="M-22 -12 L-4 -12 L-4 94 L-22 94 Z" fill="url(#rs-bx-rib)" />
          <path d="M62 -18 L72 -24 L72 82 L62 88 Z" fill="url(#rs-bx-rib)" opacity=".75" />
          <path d="M-78 -12 L52 -12" stroke="#000" strokeOpacity=".25" strokeWidth="2" />
        </g>
        <g className="rs-bx-lid">
          <g filter="url(#rs-bx-shadow)">
            <path d="M-86 -34 L-56 -52 L90 -52 L60 -34 Z" fill="url(#rs-bx-lid)" />
            <path d="M-86 -34 L60 -34 L60 -12 L-86 -12 Z" fill="url(#rs-bx-front)" />
            <path d="M60 -34 L90 -52 L90 -30 L60 -12 Z" fill="url(#rs-bx-side)" />
            <path d="M-24 -34 L-6 -34 L-6 -12 L-24 -12 Z M-24 -34 L-6 -34 L24 -52 L6 -52 Z M-76 -40 L70 -40 L64 -46 L-66 -46 Z M60 -28 L90 -46 L90 -40 L60 -22 Z" fill="url(#rs-bx-rib)" />
            <path d="M-86 -34 L60 -34" stroke="#fff" strokeOpacity=".3" strokeWidth="1" />
          </g>
          <g transform="translate(0 -46)">
            <path d="M0 0 C-30 -38 -66 -20 -46 -4 C-34 6 -14 4 0 0Z" fill="url(#rs-bx-rib)" stroke={metal(-50)} strokeWidth=".8" />
            <path d="M0 0 C30 -38 66 -20 46 -4 C34 6 14 4 0 0Z" fill="url(#rs-bx-rib)" stroke={metal(-50)} strokeWidth=".8" />
            <path d="M-40 -14 C-28 -24 -14 -14 -6 -4" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M-4 2 L-20 30 L-10 28 L-4 36 Z M4 2 L20 30 L10 28 L4 36 Z" fill="url(#rs-bx-rib)" stroke={metal(-50)} strokeWidth=".6" />
            <ellipse rx="9" ry="7" fill="url(#rs-bx-rib)" stroke={metal(-55)} strokeWidth=".8" />
            <ellipse cx="-2.5" cy="-2.5" rx="3" ry="1.8" fill="#fff" opacity=".6" />
          </g>
        </g>
        {[[-96, -70, 1], [92, -96, .8], [-60, -128, .6], [70, 20, .7]].map(([x, y, k], i) => <path key={i} className="rs-bx-spark" style={{ animationDelay: `${i * 0.7}s` }} transform={`translate(${x} ${y}) scale(${k})`} d="M0-9 2-2 9 0 2 2 0 9-2 2-9 0-2-2Z" fill={metal(60)} />)}
      </svg>
    </div>
  );
}

function GoldenTicket({ name, line, kind }: { name: string; line: string; kind: string }) {
  const serial = useMemo(() => name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase().padEnd(3, "X") + "-" + String(Math.abs([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 100000).padStart(5, "0"), [name]);
  return (
    <div className="rs-golden" aria-hidden="true">
      <div className="rs-golden-main">
        <svg className="rs-golden-guilloche" viewBox="0 0 200 120" preserveAspectRatio="none">{Array.from({ length: 18 }, (_, i) => <ellipse key={i} cx="150" cy="60" rx={20 + i * 7} ry={12 + i * 4.2} fill="none" stroke="currentColor" strokeWidth=".4" />)}</svg>
        <p className="rs-golden-name">{name}</p>
        <p className="rs-golden-line">{line}</p>
        <p className="rs-golden-kind">{kind}</p>
      </div>
      <div className="rs-golden-stub"><span>No.</span><strong>{serial}</strong></div>
    </div>
  );
}

function SkinTicket({ skin, name, line, kind, art }: { skin: string; name: string; line: string; kind: string; art?: string }) {
  const serial = name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase().padEnd(3, "X") + String(Math.abs([...line].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 100000).padStart(5, "0");
  const bars: React.ReactNode[] = []; let x = 0;
  for (let i = 0; i < 42; i++) { const w = 1 + ((serial.charCodeAt(i % serial.length) * (i + 3)) % 3); if (i % 2 === 0) bars.push(<rect key={i} x={x} y="0" width={w} height="28" />); x += w + 0.8; }
  const barcode = <svg className="rs-barcode" viewBox={`0 0 ${x.toFixed(1)} 28`} preserveAspectRatio="none" aria-hidden="true">{bars}</svg>;
  if (skin === "editorial") return (
    <div className="rs-ed" aria-hidden="true">
      <div className="rs-ed-photo" style={art ? { backgroundImage: `url(${art})` } : undefined}>{!art && <svg className="rs-ed-mono" viewBox="0 0 200 164" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth=".5" opacity=".35">{Array.from({ length: 9 }, (_, k) => <path key={k} d={`M${-20 + k * 30} 170 Q100 ${40 - k * 4} ${220 - k * 30} 170`} />)}</g><text x="100" y="118" textAnchor="middle" fontFamily="'Bodoni Moda', Didot, serif" fontSize="120" fill="currentColor">{name.trim()[0]?.toUpperCase()}</text></svg>}<i /><i /></div>
      <div className="rs-ed-meta"><span>No.</span><hr /><span>{serial.slice(3)}<small>Admit one</small></span></div>
      <p className="rs-ed-brand">{name}</p>
      <p className="rs-ed-line">{line}</p>
      <div className="rs-ed-stub"><span><b /> {kind}</span>{barcode}</div>
    </div>
  );
  if (skin === "neon") return (
    <div className="rs-neon" aria-hidden="true">
      <div className="rs-neon-art" style={art ? { backgroundImage: `linear-gradient(180deg,transparent 40%,rgba(0,0,0,.55)),url(${art})` } : undefined}>{!art && <svg className="rs-neon-mono" viewBox="0 0 200 200" aria-hidden="true"><defs><filter id="rs-neon-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs><g fill="none" stroke="#fff" filter="url(#rs-neon-glow)">{[70, 52, 34].map((r, k) => <circle key={r} cx="100" cy="92" r={r} strokeWidth={k === 0 ? 1.2 : .7} opacity={0.9 - k * 0.25} strokeDasharray={k === 1 ? "4 6" : undefined} />)}</g><text x="100" y="92" textAnchor="middle" dominantBaseline="central" fontFamily="'Bricolage Grotesque', sans-serif" fontWeight="800" fontSize="62" fill="#fff" filter="url(#rs-neon-glow)">{name.trim()[0]?.toUpperCase()}</text></svg>}<p>{name}</p><strong>{line}</strong></div>
      <div className="rs-neon-stub"><dl><div><dt>Pass</dt><dd>{kind}</dd></div><div><dt>Number</dt><dd>{serial}</dd></div></dl>{barcode}</div>
    </div>
  );
  if (skin === "velvet") return (
    <div className="rs-vel" aria-hidden="true"><div className="rs-vel-in"><p className="rs-vel-brand">{name}</p><span className="rs-vel-rule" /><p className="rs-vel-line">{line}</p><span className="rs-vel-rule" /><p className="rs-vel-kind">{kind}</p></div></div>
  );
  if (skin === "reveal") return (
    <div className="rs-reveal" aria-hidden="true">
      <span className="rs-tag rs-tag-a">{line}</span><span className="rs-tag rs-tag-b">{kind}</span>
      <GiftBox open />
    </div>
  );
  return <GoldenTicket name={name} line={line} kind={kind} />;
}

function confetti(colours: string[]) {
  if (typeof window === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas"); c.className = "rs-confetti"; document.body.append(c);
  const x = c.getContext("2d"); if (!x) return;
  const W = (c.width = innerWidth * 2), H = (c.height = innerHeight * 2);
  const ps = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * 0.45, vx: (Math.random() - 0.5) * 34, vy: -Math.random() * 38 - 10, r: Math.random() * 10 + 6, a: Math.random() * 6, c: colours[(Math.random() * colours.length) | 0] }));
  let t = 0;
  (function frame() {
    x.clearRect(0, 0, W, H);
    for (const p of ps) { p.vy += 1.1; p.x += p.vx; p.y += p.vy; p.a += 0.2; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore(); }
    if (++t < 110) requestAnimationFrame(frame); else c.remove();
  })();
}

export function RewardsStage(props: { page: StagePage; submit: (body: Record<string, unknown>) => Promise<Result>; demo?: boolean; compact?: boolean }) {
  return PREMIUM_SKINS.includes(props.page.customer_page.skin || "") ? <PremiumStage {...props} /> : <ClassicStage {...props} />;
}

function ClassicStage({ page, submit, demo, compact }: { page: StagePage; submit: (body: Record<string, unknown>) => Promise<Result>; demo?: boolean; compact?: boolean }) {
  const d = page.customer_page;
  const skin = ["velvet", "pop", "neon", "editorial", "reveal"].includes(d.skin || "") ? (d.skin as string) : "showcase";
  const base = hex(d.color, "#252044"), lift = hex(d.gradientEnd, ""), accent = hex(d.accent, "#ffd701");
  const ink = light(base) ? "#1d1712" : "#fff8ee";
  const style = { "--rs-base": base, "--rs-lift": lift || `color-mix(in oklab, ${base} 70%, ${light(base) ? "black" : "white"} 18%)`, "--rs-accent": accent, "--rs-ink": ink, "--rs-accent-ink": light(accent) ? "#1d1712" : "#fff" } as React.CSSProperties;
  const words = COPY[d.type] ?? { action: "Take part", sheet: "Your details" };
  const options = d.options ?? [];
  const pickList = d.type === "Quiz" ? d.answers ?? [] : options;
  const [ref, setRef] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  const [rotation, setRotation] = useState(0);
  const [phase, setPhase] = useState<"idle" | "spinning" | "won">("idle");
  const [winner, setWinner] = useState(-1);
  const [boxOpen, setBoxOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<(Result & { name?: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  const ticketRef = useRef<HTMLDivElement>(null);
  useEffect(() => { void Promise.resolve().then(() => setRef(new URLSearchParams(window.location.search).get("ref") || "")); }, []);
  useEffect(() => { if (result) ticketRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [result]);
  const referred = d.type === "Advocates" && !!ref;
  const initial = (page.name.trim()[0] || "B").toUpperCase();
  const [validUntil, setValidUntil] = useState("");
  const shareUrl = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (["Quiz", "Reward menu"].includes(d.type) && choice === null) { setError("Choose an option first."); return; }
    setBusy(true); setError("");
    try {
      const body = {
        email: f.get("email") || "", name: f.get("name") || "", phone: f.get("phone") || "", company: f.get("company") || "", ref,
        answers: Object.fromEntries((d.fields ?? []).map((q, i) => [q, String(f.get("q" + i) || "")])),
        order: f.get("order"), total: f.get("total"), feedback: f.get("feedback"), choice: choice ?? undefined,
      };
      const r = await submit(body);
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (r.code && d.type === "Spin wheel" && options.length) {
        const i = Math.max(0, options.indexOf(r.reward || ""));
        setPhase("spinning");
        setRotation(360 * 6 - (i + 0.5) * (360 / options.length));
        if (!reduce) await new Promise((res) => setTimeout(res, 5500));
        setWinner(i); setPhase("won");
        if (!reduce) await new Promise((res) => setTimeout(res, 900));
      } else if (r.code && d.type === "Mystery box") {
        setBoxOpen(true);
        if (!reduce) await new Promise((res) => setTimeout(res, 1100));
      }
      if (d.days) setValidUntil(inDays(Number(d.days)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }));
      setResult({ ...r, name: String(f.get("name") || "").split(" ")[0] });
      if (r.code) confetti([accent, ink, "#ffffff"]);
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong. Try again."); }
    finally { setBusy(false); }
  }

  const passKind = ({ Waitlist: "Early access pass", Event: "Guest pass", Offer: "Offer voucher", Feedback: "Thank-you voucher", Referral: "Reward voucher", Loyalty: "Loyalty card", Advocates: "Advocate pass" } as Record<string, string>)[d.type] ?? "Reward pass";
  const passLine = d.reward ? String(d.reward) : d.type === "Event" ? "Your seat is waiting" : d.type === "Waitlist" ? "First in line" : "Something good inside";
  const centre = d.type === "Spin wheel" ? (skin === "velvet" || skin === "pop" ? <FlatWheel skin={skin} prizes={options} weights={d.weights} rotation={rotation} phase={phase} winner={winner} /> : <Wheel prizes={options} weights={d.weights} initial={initial} rotation={rotation} phase={phase} winner={winner} />)
    : skin !== "showcase" && d.type !== "Mystery box" ? <SkinTicket skin={skin} name={page.name} art={d.artwork} kind={["Quiz", "Reward menu"].includes(d.type) ? (d.type === "Quiz" ? "Your match awaits" : "Pick your treat") : passKind} line={["Quiz", "Reward menu"].includes(d.type) ? d.question || d.title : passLine} />
    : d.type === "Mystery box" ? <GiftBox open={boxOpen} />
    : d.artwork ? <img className="rs-art" src={d.artwork} alt="" />
    : ["Quiz", "Reward menu"].includes(d.type) ? <GoldenTicket name={page.name} kind={d.type === "Quiz" ? "Your match awaits" : "Pick your treat"} line={d.question || d.title} />
    : !GAMES.includes(d.type) ? <GoldenTicket name={page.name} kind={({ Waitlist: "Early access pass", Event: "Guest pass", Offer: "Offer voucher", Feedback: "Thank-you voucher", Referral: "Reward voucher", Loyalty: "Loyalty card", Advocates: "Advocate pass" } as Record<string, string>)[d.type] ?? "Reward pass"} line={d.reward ? String(d.reward) : d.type === "Event" ? "Your seat is waiting" : d.type === "Waitlist" ? "First in line" : "Something good inside"} />
    : null;

  const ticket = result && (
    <div className="rs-ticket" ref={ticketRef} role="status">
      <div className="rs-ticket-top">
        {result.code ? <><p className="rs-ticket-small">{result.name ? `${result.name}, you won` : "You won"}</p><p className="rs-ticket-big">{result.reward}</p></>
          : result.refCode ? <><p className="rs-ticket-small">You&apos;re an advocate</p><p className="rs-ticket-big">Your link is ready</p></>
          : <><p className="rs-ticket-small">{result.name ? `Thank you, ${result.name}` : "Thank you"}</p><p className="rs-ticket-big">{referred ? "You're in" : result.state === "joined" ? "You're on the list" : result.state === "registered" ? "Your spot is saved" : result.state === "pending" ? "We're checking it" : "Done"}</p></>}
      </div>
      <div className="rs-ticket-stub">
        {result.code && <button type="button" className="rs-code" onClick={() => { void navigator.clipboard?.writeText(result.code!); setCopied(true); }}><strong>{result.code}</strong><span>{copied ? "Copied" : "Copy code"}</span></button>}
        {result.refCode && <button type="button" className="rs-code" onClick={() => { void navigator.clipboard?.writeText(`${shareUrl}?ref=${result.refCode}`); setCopied(true); }}><strong className="rs-link">{`${shareUrl.replace(/^https?:\/\//, "")}?ref=${result.refCode}`}</strong><span>{copied ? "Copied" : "Copy link"}</span></button>}
        <p className="rs-valid">
          {result.code ? `${d.redeemNote || "Show this code to claim your prize."}${validUntil ? ` Valid until ${validUntil}.` : ""} Take a screenshot to keep it.`
            : result.refCode ? `Every friend who buys through your link earns you ${d.reward || "a reward"}. We confirm each sale before the reward is sent.`
            : referred ? "Your friend gets their reward once your purchase is confirmed."
            : result.state === "pending" ? "We'll confirm it and send your reward." : result.state === "registered" ? "We'll see you there." : "We'll be in touch first."}
        </p>
        <div className="rs-actions">
          {result.code && d.whatsapp && !demo && <a className="rs-wa" target="_blank" rel="noopener" href={`https://wa.me/${d.whatsapp}?text=${encodeURIComponent(`Hi ${page.name}, I just won ${result.reward} in your ${d.title} campaign. My claim code is ${result.code}.`)}`}>Claim on WhatsApp</a>}
          {result.refCode && <a className="rs-wa" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(`${d.title}: ${shareUrl}?ref=${result.refCode}`)}`}>Share on WhatsApp</a>}
          {!result.refCode && <button type="button" className="rs-ghost" onClick={() => { const text = `${d.title} from ${page.name}`; if (navigator.share) void navigator.share({ title: text, url: shareUrl }).catch(() => undefined); else window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${shareUrl}`)}`, "_blank"); }}>Tell a friend</button>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="rs-frame" data-compact={compact || undefined}><div className="rs-page" style={style} data-skin={skin} data-light={light(base) || undefined}>
      <div className="rs-grid">
        <p className="rs-brand">{page.name}{demo ? <span className="rs-demo">Sample preview</span> : null}</p>
        <div className="rs-copy"><h1>{d.title}</h1><p>{d.copy}</p></div>
        {centre && <div className="rs-stage">{centre}</div>}
        {ticket || (
          <form className="rs-sheet" onSubmit={onSubmit}>
            <h2>{referred ? "Claim your spot" : words.sheet}</h2>
            {["Quiz", "Reward menu"].includes(d.type) && <fieldset className="rs-choices"><legend>{d.question || "Choose your reward"}</legend>
              {pickList.map((o, i) => <label key={i} className="rs-choice" data-on={choice === i || undefined}><input type="radio" name="choice" checked={choice === i} onChange={() => setChoice(i)} /><b aria-hidden="true">{String.fromCharCode(65 + i)}</b><span>{o}</span><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 10.5 8.5 14 15 6.5" /></svg></label>)}</fieldset>}
            {d.collect?.includes("name") && <label className="rs-field">Your name<input name="name" required maxLength={120} autoComplete="name" /></label>}
            {d.collect?.includes("phone") && <label className="rs-field">WhatsApp number<input name="phone" type="tel" inputMode="tel" required={!!d.phoneRequired} maxLength={20} autoComplete="tel" placeholder="0803 123 4567" /></label>}
            {d.collect?.includes("company") && <label className="rs-field">Business name<input name="company" maxLength={160} autoComplete="organization" /></label>}
            {(d.fields ?? []).map((q, i) => <label key={i} className="rs-field">{q}<input name={"q" + i} required maxLength={300} /></label>)}
            {["Referral", "Loyalty"].includes(d.type) && <label className="rs-field">Order number<input name="order" required maxLength={100} /></label>}
            {d.type === "Referral" && <label className="rs-field">Amount paid<input name="total" type="number" min="1" required inputMode="numeric" /></label>}
            {d.type === "Feedback" && <label className="rs-field">How did we do?<textarea name="feedback" required maxLength={1000} rows={4} /></label>}
            <label className="rs-field"><span>Email{d.collect?.includes("phone") ? <em> (optional)</em> : null}</span><input name="email" type="email" required={!d.collect?.includes("phone")} maxLength={254} autoComplete="email" defaultValue={demo ? "reader@example.com" : undefined} /></label>
            {error && <p className="rs-error" role="alert">{error}</p>}
            <button className="rs-cta" disabled={busy}>{busy ? (d.type === "Spin wheel" ? "Spinning…" : "One moment…") : referred ? "Claim my spot" : words.action}</button>
            <p className="rs-fine">{(d as { endsOn?: string }).endsOn ? `Ends ${new Date(`${(d as { endsOn?: string }).endsOn}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}. ` : ""}{d.eligibility === "new" ? "For new customers. " : d.eligibility === "returning" ? "For returning customers. " : ""}{GAMES.includes(d.type) ? "One go per person." : ""}{d.days && !["Waitlist", "Event"].includes(d.type) ? ` Rewards are valid for ${d.days} days.` : ""}</p>
          </form>
        )}
        <footer className="rs-foot"><span>Your details go only to {page.name} and are never sold.</span><a href="https://blizsocials.com/discover?ref=rewards" target="_blank" rel="noopener">Campaign by Blizsocials. Want one for your brand?</a></footer>
      </div>
    </div></div>
  );
}
