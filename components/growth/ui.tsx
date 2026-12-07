"use client";

/** Shared pieces for the growth suite screens (Contacts, Email, WhatsApp, Portal, Competitors). */

import { useCallback, useEffect, useState } from "react";

export async function api<T>(url: string, body?: unknown, method?: string): Promise<T> {
  const r = await fetch(url, body === undefined && !method ? undefined : { method: method ?? "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const p = await r.json().catch(() => ({}));
  if (!p.success) throw new Error(p.error || "Something went wrong");
  return p.data as T;
}

export function useLoad<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    void Promise.resolve().then(() => setError(null));
    api<T>(url)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not load"));
    return () => {
      live = false;
    };
  }, [url, tick]);
  return { data, error, reload: useCallback(() => setTick((t) => t + 1), []) };
}

export type Client = { id: string; username: string; name: string | null };
export function useClients() {
  const [clients, setClients] = useState<Client[]>([]);
  useEffect(() => {
    fetch("/api/instagram/accounts").then((r) => r.json()).then((p) => setClients(p?.data?.instagramAccounts ?? [])).catch(() => {});
  }, []);
  return clients;
}

export const Box = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-2xl border border-border bg-white p-4 ${className}`}>{children}</div>;
export const Msg = ({ error, text }: { error?: string | null; text?: string }) => (error ? <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p> : <p className="p-6 text-sm text-muted">{text ?? "Loading…"}</p>);

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly (readonly [T, string])[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-[#F4F2EC] p-1">
      {tabs.map(([id, label]) => (
        <button key={id} type="button" onClick={() => onChange(id)} className="h-8 rounded-lg px-3 text-xs font-semibold" style={value === id ? { background: "#0E0E0E", color: "#fff" } : undefined}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function ClientSelect({ clients, value, onChange, all = "All clients" }: { clients: Client[]; value: string; onChange: (v: string) => void; all?: string | null }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="h-9 rounded-lg border border-border bg-white px-3 text-sm font-semibold">
      {all !== null && <option value="">{all}</option>}
      {clients.map((c) => <option key={c.id} value={c.id}>@{c.username}</option>)}
    </select>
  );
}

export const Stat = ({ label, value, dark }: { label: string; value: React.ReactNode; dark?: boolean }) => (
  <div className="rounded-xl border border-border p-4" style={dark ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { background: "#fff" }}>
    <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: dark ? "#FFD701" : undefined }}>{label}</p>
    <p className="mt-1 text-xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>{value}</p>
  </div>
);

export const Yellow = ({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...p} className={`h-9 rounded-lg px-4 text-sm font-bold disabled:opacity-50 ${p.className ?? ""}`} style={{ background: "#FFD701", color: "#0E0E0E" }}>{children}</button>
);
export const Ghost = ({ children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...p} className={`h-9 rounded-lg border border-border bg-white px-3 text-sm font-semibold disabled:opacity-50 ${p.className ?? ""}`}>{children}</button>
);

export const when = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) : "");
