"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import InstagramAutomations from "@/components/instagram-automations";
import type { AccountOption } from "@/components/account-select";
import TelegramAutomationStudio from "@/components/telegram-automation-studio";
import WhatsAppPage from "@/app/(dashboard)/whatsapp/page";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";
import AutomationChannelGuide from "@/components/automation-channel-guide";
import FacebookAutomationStudio from "@/components/facebook-automation-studio";
import { onClientChange, readClient } from "@/lib/client-selection";

type Channel = "instagram" | "facebook" | "whatsapp" | "telegram" | "linkedin" | "youtube" | "pinterest" | "tiktok" | "threads" | "snapchat" | "x";
type Connection = { id: string; platform: string; instagramAccountId: string | null; clientName: string; name: string | null; handle: string | null };

const channels: Array<{ id: Channel; name: string; purpose: string; next: string; action: string; href: string; capability: string }> = [
  { id: "instagram", name: "Instagram", purpose: "Turn comments into conversations", next: "Choose a post, trigger and reply path", action: "Build an Instagram automation", href: "/campaigns/new", capability: "Comment to DM" },
  { id: "facebook", name: "Facebook", purpose: "Design Page comment and Messenger keyword replies", next: "Prepare a draft; activation is held until Meta publishes the app, its Page webhook is ready and a Blizsocials test passes", action: "Prepare a Facebook rule", href: "/campaigns?platform=facebook#facebook-studio", capability: "Comment and Messenger reply drafts; sending held" },
  { id: "whatsapp", name: "WhatsApp", purpose: "Serve customers in chat", next: "Choose a Business number, then review chats or approved templates", action: "Open WhatsApp workspace", href: "/whatsapp", capability: "Chats + template broadcasts" },
  { id: "telegram", name: "Telegram", purpose: "Reply to private bot messages using keyword rules", next: "Connect a bot, test sample text, then review and activate the saved reply", action: "Build a Telegram rule", href: "/campaigns?platform=telegram", capability: "Private-message keyword reply; live bot test pending" },
  { id: "linkedin", name: "LinkedIn", purpose: "Prepare Company Page engagement", next: "Page publishing works; comment automation awaits Community Management access", action: "Review LinkedIn connection", href: "/clients", capability: "Publishing + reporting; automation pending" },
  { id: "youtube", name: "YouTube", purpose: "Prepare a response workflow for video comments", next: "The connected channel can publish and report; comment replies need the youtube.force-ssl scope, approval and a tested action", action: "Open YouTube results", href: "/results", capability: "Publishing + reporting; comment automation pending" },
  { id: "pinterest", name: "Pinterest", purpose: "Prepare Pins for the right boards", next: "Board choice and reporting work; production publishing awaits Standard access", action: "Review Pinterest connection", href: "/clients", capability: "Drafts + reporting; publish gated" },
  { id: "tiktok", name: "TikTok", purpose: "Prepare short video publishing", next: "Fix Login Kit and connect Blizsocials before a private test", action: "Review TikTok connection", href: "/clients", capability: "Connection + review pending" },
  { id: "threads", name: "Threads", purpose: "Publish and measure text posts", next: "Blizsocials text publishing works; validate every client connection before wider use", action: "Open Threads schedule", href: "/schedule", capability: "Text publishing + insights" },
  { id: "snapchat", name: "Snapchat", purpose: "Manage Public Profile content", next: "Obtain Snapchat Public Profile API partner access", action: "Review connection setup", href: "/clients", capability: "Partner API access needed" },
  { id: "x", name: "X", purpose: "Publish and respond on X", next: "Configure X developer access and account authorization", action: "Review connection setup", href: "/clients", capability: "Developer API access needed" },
];

export default function AutomationsPage() {
  const [selected, setSelected] = useState<Channel>("instagram");
  const [connections, setConnections] = useState<Connection[]>([]);
  const [instagramAccounts, setInstagramAccounts] = useState<AccountOption[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [facebookPages, setFacebookPages] = useState<number | null>(null);
  const [facebookPageAccounts, setFacebookPageAccounts] = useState<string[]>([]);
  const [selectedClient, setSelectedClient] = useState("all");

  useEffect(() => {
    const saved = readClient();
    if (saved) queueMicrotask(() => setSelectedClient(saved));
    return onClientChange(setSelectedClient);
  }, []);

  useEffect(() => {
    const saved = new URLSearchParams(window.location.search).get("platform");
    if (channels.some((item) => item.id === saved)) queueMicrotask(() => setSelected(saved as Channel));
    let live = true;
    fetch("/api/connect-links", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!live) return;
        if (!data.success) throw new Error("Could not load connections");
        setConnections(data.data.connections ?? []);
        setLoadState("loaded");
      })
      .catch(() => { if (live) setLoadState("error"); });
    return () => { live = false; };
  }, []);

  // Reuse the builder's one Page query for the connection count. This avoids
  // a second simultaneous database read on Aiven Free.
  const receiveFacebookPages = useCallback((ids: string[]) => {
    setFacebookPages(ids.length);
    setFacebookPageAccounts(ids);
  }, []);

  const channel = channels.find((item) => item.id === selected)!;
  const connected = useMemo(() => connections.filter((item) => item.platform === selected && (selectedClient === "all" || item.instagramAccountId === selectedClient)), [connections, selected, selectedClient]);
  const visibleFacebookPages = selectedClient === "all" ? facebookPages : facebookPageAccounts.filter((id) => id === selectedClient).length;
  const visibleInstagramAccounts = instagramAccounts.filter((account) => selectedClient === "all" || account.id === selectedClient).length;
  const visibleCount = selected === "instagram" ? visibleInstagramAccounts : connected.length;
  const select = (id: Channel) => {
    setSelected(id);
    window.history.replaceState(null, "", id === "instagram" ? "/campaigns" : `/campaigns?platform=${id}`);
  };

  return (
    <div className="space-y-6 pb-12">
      <header className="overflow-hidden rounded-[28px] bg-[#10130F] px-6 py-8 text-white sm:px-9 sm:py-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFD701]">Blizsocials / Automations</p>
        <div className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">One studio. Every channel.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-white/70">Choose a platform, see its connected clients, and work with actions that platform actually supports.</p></div>
          <Link href="/clients" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#FFD701] px-5 text-sm font-bold text-[#10130F] transition hover:bg-[#ffe75e]">Connect a client <span aria-hidden className="ml-2">↗</span></Link>
        </div>
      </header>

      <nav aria-label="Automation platforms" className="flex gap-2 overflow-x-auto rounded-2xl border border-[#E8E5DE] bg-white p-2 sm:flex-wrap">
        {channels.map((item) => {
          const count = item.id === "facebook" ? visibleFacebookPages ?? 0 : item.id === "instagram" ? visibleInstagramAccounts : connections.filter((c) => c.platform === item.id && (selectedClient === "all" || c.instagramAccountId === selectedClient)).length;
          return <button key={item.id} type="button" onClick={() => select(item.id)} aria-current={selected === item.id ? "page" : undefined} className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111] ${selected === item.id ? "bg-[#10130F] text-white shadow-sm" : "text-[#333] hover:bg-[#F4F2EB]"}`}><PlatformIcon id={item.id as PlatformId} size={18} />{item.name}{count > 0 && <span className={`rounded-full px-1.5 text-[11px] ${selected === item.id ? "bg-white/20" : "bg-[#EEECE5]"}`}>{count}</span>}</button>;
        })}
      </nav>

      <section aria-live="polite" className="overflow-hidden rounded-[28px] border border-[#E8E5DE] bg-white">
        <div className="grid gap-7 p-6 sm:p-8 lg:grid-cols-[1fr_18rem] lg:gap-10">
          <div>
            <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F6F4ED]"><PlatformIcon id={channel.id as PlatformId} size={25} /></span><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#777]">Selected platform</p><h2 className="text-2xl font-bold tracking-tight">{channel.name}</h2></div></div>
            <p className="mt-5 text-lg font-medium">{channel.purpose}</p>
            <p className="mt-2 text-sm leading-6 text-[#666]">{channel.next}.</p>
            <div className="mt-6 flex flex-wrap gap-3"><Link href={channel.href} className="inline-flex min-h-11 items-center rounded-xl bg-[#FFD701] px-5 text-sm font-bold text-[#151515] hover:bg-[#ffe66a]">{channel.action} <span aria-hidden className="ml-2">↗</span></Link>{selected !== "instagram" && <Link href="/clients" className="inline-flex min-h-11 items-center rounded-xl border border-[#D6D4CD] px-5 text-sm font-semibold hover:bg-[#F7F6F2]">Manage connections</Link>}</div>
          </div>
          <aside className="rounded-2xl bg-[#F7F6F2] p-5"><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#777]">Workflow scope</p><p className="mt-2 text-sm font-semibold">{channel.capability}</p><div className="my-5 h-px bg-[#DDDAD0]" /><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#777]">{selected === "facebook" ? "Linked Facebook Pages" : "Client connections"}</p><p className="mt-2 text-2xl font-bold">{selected === "facebook" ? visibleFacebookPages ?? "—" : selected === "instagram" ? visibleInstagramAccounts : loadState === "loaded" ? connected.length : "—"}</p><p className="mt-1 text-xs leading-5 text-[#666]">{selected === "facebook" ? "Pages linked through Meta appear in the Facebook rule studio below." : selected === "instagram" ? visibleInstagramAccounts ? instagramAccounts.filter((account) => selectedClient === "all" || account.id === selectedClient).map((account) => `@${account.username}`).join(", ") : "No Instagram account linked to this client." : loadState === "error" ? "Could not load connections. Reload this page to try again." : loadState === "loading" ? "Checking this client's connections…" : connected.length ? connected.map((c) => c.clientName || c.name || c.handle).join(", ") : selectedClient === "all" ? "No connected account on this platform yet." : "No account linked to the selected client. Check Clients to assign one."}</p></aside>
        </div>
      </section>

      {selected === "instagram" ? <section aria-label="Instagram automations"><InstagramAutomations onAccountsLoaded={setInstagramAccounts} /></section> : selected === "facebook" ? <div id="facebook-studio"><FacebookAutomationStudio selectedClient={selectedClient} onPagesLoaded={receiveFacebookPages} /></div> : selected === "telegram" ? <TelegramAutomationStudio connections={connected} /> : selected === "whatsapp" ? <section className="rounded-[24px] border border-[#E8E5DE] bg-white p-6 sm:p-8" aria-label="WhatsApp workspace"><WhatsAppPage /></section> : null}
      <AutomationChannelGuide platform={selected} connected={selected === "facebook" ? visibleFacebookPages ?? 0 : visibleCount} />
    </div>
  );
}
