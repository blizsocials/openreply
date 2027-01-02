"use client";

import { useEffect, useRef, useState } from "react";
import type { Block } from "@/lib/growth/email-render";

export type Campaign = { id: string; name: string; subject: string; preheader: string; status: string; instagramAccountId: string | null; senderId: string | null; audienceTags: string[]; blocks: Block[]; total: number; sent: number; failed: number; opens: number; clicks: number; unsubscribes: number; scheduledAt: string | null; sentAt: string | null; createdAt: string; updatedAt: string; pausedReason?: string | null };
export type Row = Omit<Campaign, "blocks"> & { gaps: number; untouched: boolean };
export type List = { campaigns: Row[]; agreed: number; senders: number };
export type Sender = { id: string; label: string; fromName: string; fromEmail: string; provider: string; dailyLimit: number; sentToday: number; sentDay: string; instagramAccountId: string | null };
export type Client = { id: string; username: string; name: string | null; label?: string };
export const share = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "0%");
export const at = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "");
export const Label = ({ children }: { children: React.ReactNode }) => <span className="w-[74px] shrink-0 text-[14px] text-[#666]">{children}</span>;
/** Shows an email the way a phone does: a 600 wide design is made smaller to fit, never cut off. */
export function Frame({ title, html, src, design, height }: { title: string; html?: string; src?: string; design: boolean; height: string }) {
  const box = useRef<HTMLDivElement>(null), [k, setK] = useState(1);
  useEffect(() => { const b = box.current; if (!b || !design) return; const w = new ResizeObserver(() => setK(Math.min(1, b.clientWidth / 640))); w.observe(b); return () => w.disconnect(); }, [design]);
  return <div ref={box} className="overflow-hidden bg-white" style={{ height }}><iframe title={title} sandbox="" {...(src ? { src } : { srcDoc: html })} className="block origin-top-left border-0 bg-white" style={k < 1 ? { width: 640, height: `calc(100% / ${k})`, transform: `scale(${k})` } : { width: "100%", height: "100%" }} /></div>;
}
/** A picture for an email: no wider than it is ever shown, so it opens fast on data. */
export async function emailPicture(file: File): Promise<string> {
  const b = await createImageBitmap(file), k = Math.min(1, 1200 / b.width), c = document.createElement("canvas");
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
  if (!blob) throw new Error("That picture could not be read.");
  const r = await fetch("/api/media", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob }).then((z) => z.json()).catch(() => null);
  if (!r?.success) throw new Error(r?.error ?? "The picture did not upload. Try again.");
  return r.data.url as string;
}
