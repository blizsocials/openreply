"use client";

import { useEffect, useState } from "react";
import { lagosToday } from "@/lib/studio/types";
import { Face, useFast, usePictures } from "./kit";

/** Which client these pages are about. Remembered, so moving between tabs never asks twice. */
type Client = { id: string; username: string; label: string };
export function useWho() {
  const { data } = useFast<{ clients: Client[] }>(`/api/studio?month=${lagosToday().slice(0, 7)}`);
  const [id, setId] = useState("");
  useEffect(() => { queueMicrotask(() => { const q = new URLSearchParams(window.location.search).get("client"); let kept = ""; try { kept = window.localStorage.getItem("bliz.studio") ?? ""; } catch { /* none */ } setId(q || kept); }); }, []);
  const clients = data?.clients ?? [], me = clients.find((c) => c.id === id) ?? clients[0];
  const pick = (v: string) => { setId(v); try { window.localStorage.setItem("bliz.studio", v); } catch { /* not remembered */ } const u = new URL(window.location.href); u.searchParams.set("client", v); window.history.replaceState(null, "", u); };
  return { clients, me, pick };
}
export function Who({ clients, me, pick }: ReturnType<typeof useWho>) {
  const pics = usePictures();
  return <label className="relative inline-flex h-12 min-w-0 items-center gap-2.5 rounded-xl border border-[#D6D6D6] bg-white pl-2 pr-9 hover:border-[#0E0E0E]"><Face src={me ? pics[me.id] : null} name={me?.username ?? ""} size={32} /><span className="truncate text-[15px] font-semibold">{me?.label ?? "Loading"}</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pointer-events-none absolute right-3.5" aria-hidden><path d="M6 9.5l6 6 6-6" /></svg>
    <select aria-label="Client" value={me?.id ?? ""} onChange={(e) => pick(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">{clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>;
}
