"use client";

/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { useLoad } from "@/components/flows/ui";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";

export type State = "ok" | "out" | "none" | "unknown";
export type Account = { id: string; username: string; name: string | null };
export type Connection = { id: string; clientName: string; instagramAccountId: string | null; platform: string; name: string; handle: string | null };
export type ConnectLink = { id: string; clientName: string; instagramAccountId: string | null; url: string; expiresAt: string };
export type Spot = { id: PlatformId; state: State; who: string };
export type Client = Account & { picture: string | null; followers: number | null; spots: Spot[]; on: number; broken: Spot[] };
type Health = { clients: { id: string; picture: string | null; followers: number | null; instagram: State; facebook: State; facebookName: string | null }[]; connections: { id: string; state: State }[] };

export const PLATFORMS: PlatformId[] = ["instagram", "facebook", "youtube", "tiktok", "linkedin", "pinterest", "threads", "telegram"];
export const LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", linkedin: "LinkedIn", pinterest: "Pinterest", threads: "Threads", telegram: "Telegram", whatsapp: "WhatsApp" };
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function useClientList() {
  const a = useLoad<{ instagramAccounts: Account[] }>("/api/instagram/accounts");
  const c = useLoad<{ links: ConnectLink[]; connections: Connection[] }>("/api/connect-links");
  const h = useLoad<Health>("/api/clients/health");
  const accounts = a.data?.instagramAccounts ?? [], saved = (c.data?.connections ?? []).filter((x) => x.platform !== "meta_ads");
  const owner = (x: Connection) => x.instagramAccountId ?? accounts.find((y) => plain(y.username) === plain(x.clientName))?.id ?? null;
  const clients: Client[] = accounts.map((x) => {
    const live = h.data?.clients.find((y) => y.id === x.id), mine = saved.filter((y) => owner(y) === x.id);
    const spots = [...PLATFORMS, ...(mine.some((y) => y.platform === "whatsapp") ? (["whatsapp"] as PlatformId[]) : [])].map((id): Spot => {
      if (id === "instagram") return { id, state: live?.instagram ?? "unknown", who: `@${x.username}` };
      if (id === "facebook") return { id, state: live?.facebook ?? "unknown", who: live?.facebookName ?? "" };
      const hit = mine.filter((y) => y.platform === id);
      if (!hit.length) return { id, state: "none", who: "" };
      return { id, state: hit.some((y) => h.data?.connections.find((z) => z.id === y.id)?.state === "out") ? "out" : "ok", who: hit.map((y) => y.name || y.handle).filter(Boolean).join(", ") };
    });
    return { ...x, picture: live?.picture ?? null, followers: live?.followers ?? null, spots, on: spots.filter((s) => s.state === "ok" || s.state === "unknown").length, broken: spots.filter((s) => s.state === "out") };
  });
  return { clients, loose: saved.filter((x) => !owner(x)), links: c.data?.links ?? [], ready: !!a.data && !!c.data, checked: !!h.data, error: a.error || c.error, reload: () => { a.reload(); c.reload(); h.reload(); } };
}

export function Face({ c, size = 48 }: { c: { username: string; picture: string | null }; size?: number }) {
  const [bad, setBad] = useState(false);
  return <span className="cl-face" style={{ width: size, height: size, fontSize: size * 0.34 }}>{c.picture && !bad ? <img src={c.picture} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : c.username.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase()}</span>;
}

export function Dot({ s, size = 18 }: { s: Spot; size?: number }) {
  const say = s.state === "ok" ? "connected" : s.state === "out" ? "signed out" : s.state === "none" ? "not connected" : "checking";
  return <span className={`cl-dot ${s.state}`} title={`${LABEL[s.id]}, ${say}`}><PlatformIcon id={s.id} size={size} color={s.state === "none" ? "#9A9A9A" : undefined} />{s.state === "out" && <i aria-hidden>!</i>}</span>;
}
export const many = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".0", "")}m` : n >= 1e4 ? `${Math.round(n / 1000)}k` : n.toLocaleString("en-NG");
