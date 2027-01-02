"use client";

/** Shared pieces of the three inboxes: the frame, the title row, people and times. */
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import Link from "next/link";
import "@/components/flows/flows.css";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";

const PLACES: { href: string; label: string; logos: PlatformId[] }[] = [
  { href: "/inbox", label: "Instagram and Facebook", logos: ["instagram", "facebook"] },
  { href: "/whatsapp", label: "WhatsApp", logos: ["whatsapp"] },
  { href: "/social-inbox", label: "TikTok, LinkedIn and Telegram", logos: ["tiktok", "linkedin", "telegram"] },
];

export function Places({ here }: { here: string }) {
  return <nav className="ib-places" aria-label="Inboxes">{PLACES.map((p) => <Link key={p.href} href={p.href} aria-label={p.label} title={p.label} aria-current={p.href === here ? "page" : undefined}>{p.logos.map((l) => <PlatformIcon key={l} id={l} size={17} />)}</Link>)}</nav>;
}

const PATHS = {
  back: "M15 5l-7 7 7 7", refresh: "M20 11a8 8 0 1 0-2.300 6M20 5v6h-6", star: "M12 4l2.400 5 5.600.700-4.100 3.800 1.100 5.500-5-2.800-5 2.800 1.100-5.500L4 9.700 9.600 9z", flag: "M6 21V4M6 5h11l-2 3.500L17 12H6", tag: "M4 4h8l8 8-8 8-8-8zM8.500 8.500h.01", person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c0-3.500 3-6 7-6s7 2.500 7 6",
  note: "M6 4h12v11l-5 5H6zM13 20v-5h5M9 9h6", send: "M5 12h13M12 5l7 7-7 7", smile: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 10h.01M15 10h.01M8.800 14c1.800 2 4.600 2 6.400 0", saved: "M7 4h10v16l-5-4-5 4z", spark: "M12 4l1.800 5.200L19 11l-5.200 1.800L12 18l-1.800-5.200L5 11l5.200-1.800zM18.500 16.500v4M16.500 18.500h4", x: "M6 6l12 12M18 6L6 18", clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.500l3 1.500", out: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5", chat: "M5 5h14v11h-8l-4 4v-4H5z", check: "M5 12.500l4.500 4.500L19 7.500", edit: "M5 19l1-4L16 5l3 3L9 18zM14 7l3 3", plus: "M12 5v14M5 12h14", lead: "M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3.500 20c0-3.500 2.800-6 6.500-6 1.300 0 2.500.3 3.500.9M18 14v6M15 17h6",
} as const;
export function Ico({ n, size = 18, fill }: { n: keyof typeof PATHS; size?: number; fill?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? "none"} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[n]} /></svg>;
}

const TINT = ["#EFE9DC", "#E3EAE4", "#E6E4EE", "#F1E3DD", "#DFE8EE"];
export function Who({ name, size = 44, net }: { name: string; size?: number; net?: PlatformId }) {
  const n = name.replace(/^[@+]/, "") || "?";
  return <span className="ib-who" style={{ width: size, height: size }}><span style={{ background: TINT[n.charCodeAt(0) % TINT.length], fontSize: size * 0.36 }}>{n[0].toUpperCase()}</span>{net && <i><PlatformIcon id={net} size={12} /></i>}</span>;
}

export function short(iso: string | null | undefined, now: number) {
  if (!iso) return "";
  const m = Math.max(0, (now - Date.parse(iso)) / 60_000);
  return m < 1 ? "now" : m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : m < 43_200 ? `${Math.round(m / 1440)}d` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
const LAGOS = "Africa/Lagos";
export const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { timeZone: LAGOS, hour: "numeric", minute: "2-digit", hour12: true }) : "");
export function dayOf(iso: string | null, now: number) {
  if (!iso) return "";
  const d = (t: number) => new Date(t).toLocaleDateString("en-GB", { timeZone: LAGOS, weekday: "long", day: "numeric", month: "long" });
  const it = d(Date.parse(iso));
  return it === d(now) ? "Today" : it === d(now - 86_400_000) ? "Yesterday" : it;
}

export type Media = { kind: "image" | "video" | "audio" | "file" | "link"; url: string; preview?: string };
export type Line = { id: string; text: string; media?: Media[]; mine: boolean; at: string | null; foot?: string };
const SAY = { image: "Open the picture", video: "Open the video", audio: "Voice note", file: "Open the file", link: "See the post they shared" };
function Shown({ x }: { x: Media }) {
  const [bad, setBad] = useState(false);
  if (x.kind === "audio" && !bad) return <audio className="ib-audio" controls preload="none" src={x.url} onError={() => setBad(true)} />;
  const pic = x.preview || (x.kind === "image" ? x.url : "");
  return <a className={pic && !bad ? "ib-pic" : "ib-file"} href={x.url} target="_blank" rel="noopener noreferrer" aria-label={SAY[x.kind]}>{pic && !bad ? <><img src={pic} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />{x.kind === "video" && <i><svg width="18" height="18" viewBox="0 0 24 24" fill="#fff" aria-hidden><path d="M8 5l11 7-11 7z" /></svg></i>}</> : <><Ico n="out" size={16} />{SAY[x.kind]}</>}</a>;
}
/** A conversation: a date when the day changes, and the time only on the last line of a run. */
export function Lines({ items, now, tone = "" }: { items: Line[]; now: number; tone?: string }) {
  return <>{items.map((m, i) => {
    const day = dayOf(m.at, now), next = items[i + 1];
    const last = !next || next.mine !== m.mine || dayOf(next.at, now) !== day || Date.parse(next.at ?? "") - Date.parse(m.at ?? "") > 600_000;
    return <div key={m.id} className="contents">{day && day !== dayOf(items[i - 1]?.at ?? null, now) && <p className="ib-day">{day}</p>}<div className={`ib-msg ${m.mine ? "me" : "them"} ${tone}${last ? " last" : ""}`}>{m.media?.map((x) => <Shown key={x.url} x={x} />)}{m.text && <p>{m.text}</p>}{last && <span>{clock(m.at)}{m.foot ? `, ${m.foot}` : ""}</span>}</div></div>;
  })}</>;
}

export const Nobody = ({ title, text }: { title: string; text: string }) => <div className="ib-none"><span><Ico n="chat" size={22} /></span><b>{title}</b><p>{text}</p></div>;
