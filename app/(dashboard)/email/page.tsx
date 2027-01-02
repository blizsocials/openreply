"use client";

/**
 * Email: pick a design, write on it, send it to people who agreed. Opens,
 * clicks and unsubscribes come back here. Parts live in components/email.
 */

import { useCallback, useEffect, useState } from "react";
import { Designs } from "@/components/email/designs";
import { Editor } from "@/components/email/editor";
import { Emails } from "@/components/email/list";
import { Links, Sending } from "@/components/email/setup";
import type { Client } from "@/components/email/shared";
import { Pick } from "@/components/people/shared";
import { Btn, Icon, Switcher, useFast } from "@/components/studio/kit";

const TABS = [["emails", "Emails"], ["designs", "Designs"], ["links", "Signup links"], ["sending", "Sending"]] as const;
type Tab = (typeof TABS)[number][0];
/** Links saved from the old page still work. */
const OLD: Record<string, Tab> = { campaigns: "emails", templates: "designs", senders: "sending", forms: "links" };
const read = () => { const q = new URLSearchParams(window.location.search), t = q.get("tab") ?? ""; return { tab: (TABS.find(([k]) => k === t)?.[0] ?? OLD[t] ?? "emails") as Tab, id: q.get("id"), client: q.get("client") }; };

export default function EmailPage() {
  const { data } = useFast<{ instagramAccounts: Client[] }>("/api/instagram/accounts"), clients = data?.instagramAccounts ?? [];
  const [tab, setTab] = useState<Tab | null>(null), [id, setId] = useState<string | null>(null), [client, setClient] = useState("");
  useEffect(() => { const sync = () => { const r = read(); setTab(r.tab); setId(r.id); if (r.client) setClient(r.client); }; queueMicrotask(sync); window.addEventListener("popstate", sync); return () => window.removeEventListener("popstate", sync); }, []);
  // The address follows, so Back works and a link opens the same place.
  const go = useCallback((t: Tab, open: string | null = null) => { setTab(t); setId(open); const u = new URL(window.location.href); u.search = ""; if (t !== "emails") u.searchParams.set("tab", t); if (open) u.searchParams.set("id", open); window.history.pushState(null, "", u); document.querySelector("main")?.scrollTo({ top: 0 }); }, []);
  if (!tab) return <div className="h-[420px] animate-pulse rounded-[20px] bg-white" aria-label="Loading" />;
  if (id) return <Editor key={id} id={id} clients={clients} onBack={() => go("emails")} onTab={(t) => go(t)} />;
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    <header className="flex flex-wrap items-center gap-3"><h1 className="mr-auto text-[28px] font-semibold tracking-[-.03em]">Email</h1><div className="flex gap-2 max-sm:w-full"><div className="grid min-w-0 flex-1"><Pick label="Client" value={client} on={!!client} onChange={setClient}><option value="">Every client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.label ?? c.username}</option>)}</Pick></div>{tab !== "designs" && <Btn skin="black" onClick={() => go("designs")}><Icon n="plus" size={16} w={2.2} />New email</Btn>}</div></header>
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"><div className="w-max"><Switcher label="Email" value={tab} onChange={(t) => go(t)} items={TABS} /></div></div>
    {tab === "emails" ? <Emails clients={clients} client={client} onOpen={(x) => go("emails", x)} onNew={() => go("designs")} onTab={go} /> : tab === "designs" ? <Designs client={client} onOpen={(x) => go("emails", x)} /> : tab === "links" ? <Links clients={clients} client={client} /> : <Sending clients={clients} client={client} />}
  </div>;
}
