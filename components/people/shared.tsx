"use client";

import { useEffect, useState } from "react";
import { STAGES, stageOf, type StageId } from "@/lib/growth/people";

export type Person = { id: string; name: string; email: string | null; phone: string | null; instagramUsername: string | null; instagramAccountId: string | null; tags: string[]; source: string; emailStatus: string; whatsappOptIn: boolean; notes: string; lastActivityAt: string; createdAt: string; said?: string };
export type People = { rows: Person[]; total: number; everyone: number; emailable: number; whatsappable: number; stages: Record<StageId, number>; size: number; tags: { name: string; count: number }[] };
export type Client = { id: string; username: string; name: string | null; label?: string };

export const LOOK: Record<StageId, string> = { new: "bg-[#F1F1F1] text-[#444]", hot: "bg-[#FFD701] text-[#0E0E0E]", warm: "bg-[#FFF3B8] text-[#4A3F00]", follow: "bg-[#E4EEFB] text-[#1D4373]", customer: "bg-[#E0F2E4] text-[#1F5A2E]", cold: "bg-white text-[#777] ring-1 ring-inset ring-[#DDD]" };
const D: Record<string, string> = {
  wa: "M4 20l1.2-3.9A8 8 0 1 1 8.2 19L4 20zM9 9.2c.2 2.8 2.6 5.2 5.6 5.7l1.1-1.5-2-1.1-.9.8c-.9-.4-1.6-1.1-2-2l.8-.9-1-2z",
  call: "M6.5 4h3l1.5 4-2 1.400a11 11 0 0 0 5.6 5.600l1.4-2 4 1.500v3a1.5 1.5 0 0 1-1.6 1.500A15.5 15.5 0 0 1 5 5.6 1.5 1.5 0 0 1 6.5 4z",
  mail: "M4 6.500h16v11H4zM4.5 7l7.5 6 7.5-6", ig: "M7.5 4h9A3.5 3.5 0 0 1 20 7.500v9a3.5 3.5 0 0 1-3.5 3.500h-9A3.5 3.5 0 0 1 4 16.500v-9A3.5 3.5 0 0 1 7.5 4zM12 15.500a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM16.7 7.300h.01",
};
export const Glyph = ({ n, size = 19 }: { n: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d={D[n]} /></svg>;
export const waLink = (p: string) => `https://wa.me/${p.replace(/\D/g, "")}`;

/** The stage, changed in place. A real menu, so it works the same on every phone. */
export function Stage({ tags, onPick, name }: { tags: string[]; onPick: (s: StageId) => void; name: string }) {
  const now = stageOf(tags), s = STAGES.find((x) => x.id === now)!;
  return <span className={`relative inline-flex h-8 items-center gap-1 rounded-lg pl-3 pr-2 text-[13px] font-semibold ${LOOK[now]}`}>{s.label}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 9.500l6 6 6-6" /></svg>
    <select aria-label={`Where ${name} stands`} value={now} onChange={(e) => onPick(e.target.value as StageId)} className="absolute -inset-y-1.5 inset-x-0 w-full cursor-pointer opacity-0">{STAGES.map((x) => <option key={x.id} value={x.id}>{x.label}: {x.about.toLowerCase()}</option>)}</select></span>;
}
export function useWide(min: number) {
  const [wide, setWide] = useState(false);
  useEffect(() => { const m = window.matchMedia(`(min-width:${min}px)`), set = () => setWide(m.matches); queueMicrotask(set); m.addEventListener("change", set); return () => m.removeEventListener("change", set); }, [min]);
  return wide;
}
export const Pick = ({ label, value, onChange, children, on }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode; on?: boolean }) => <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`h-11 min-w-0 cursor-pointer truncate rounded-xl border bg-white px-3 text-[14px] font-medium outline-none hover:border-[#0E0E0E] focus-visible:border-[#0E0E0E] ${on ? "border-[#0E0E0E]" : "border-[#D6D6D6]"}`}>{children}</select>;
