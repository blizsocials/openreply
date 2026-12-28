"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import InstagramAutomations from "@/components/instagram-automations";
import TelegramAutomationStudio from "@/components/telegram-automation-studio";
import WhatsAppPage from "@/app/(dashboard)/whatsapp/page";
import { PlatformIcon, type PlatformId } from "@/components/platform-icon";

type Channel = "instagram" | "facebook" | "whatsapp" | "telegram" | "linkedin" | "youtube" | "pinterest" | "tiktok" | "threads" | "snapchat" | "x";
type Connection = { id: string; platform: string; clientName: string; name: string | null; handle: string | null };

const channels: Array<{ id: Channel; name: string; purpose: string; next: string; action: string; href: string; capability: string }> = [
  { id: "instagram", name: "Instagram", purpose: "Turn comments into conversations", next: "Choose a post, trigger and reply path", action: "Build an Instagram automation", href: "/campaigns/new", capability: "Comment to DM" },
  { id: "facebook", name: "Facebook", purpose: "Handle Page conversations", next: "Connect a Page and verify messaging access", action: "Review connected Pages", href: "/clients", capability: "Page inbox" },
  { id: "whatsapp", name: "WhatsApp", purpose: "Serve customers in chat", next: "Choose a Business number, then review chats or approved templates", action: "Open WhatsApp workspace", href: "/whatsapp", capability: "Chats + template broadcasts" },
  { id: "telegram", name: "Telegram", purpose: "Reply and publish from one desk", next: "Connect a bot, then review incoming chats", action: "Open Telegram inbox", href: "/inbox", capability: "Inbox + publishing" },
  { id: "linkedin", name: "LinkedIn", purpose: "Manage company conversations", next: "Complete Community Management API review", action: "Open LinkedIn inbox", href: "/inbox", capability: "Company comments" },
  { id: "youtube", name: "YouTube", purpose: "Keep up with video comments", next: "Complete Data API access review", action: "Open YouTube results", href: "/results", capability: "Video engagement" },
  { id: "pinterest", name: "Pinterest", purpose: "Publish Pins to the right boards", next: "Select a board and schedule a Pin", action: "Schedule a Pin", href: "/schedule", capability: "Pin publishing" },
  { id: "tiktok", name: "TikTok", purpose: "Plan and publish short video", next: "Complete app review, then test a private post", action: "Open TikTok schedule", href: "/schedule", capability: "Video publishing" },
  { id: "threads", name: "Threads", purpose: "Publish text and visual stories", next: "Complete Meta app review and connect the client profile", action: "Open Threads schedule", href: "/schedule", capability: "Publishing + insights" },
  { id: "snapchat", name: "Snapchat", purpose: "Manage Public Profile content", next: "Obtain Snapchat Public Profile API partner access", action: "Review connection setup", href: "/clients", capability: "Partner API access needed" },
  { id: "x", name: "X", purpose: "Publish and respond on X", next: "Configure X developer access and account authorization", action: "Review connection setup", href: "/clients", capability: "Developer API access needed" },
];

export default function AutomationsPage() {
  const [selected, setSelected] = useState<Channel>("instagram");
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");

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

  const channel = channels.find((item) => item.id === selected)!;
  const connected = useMemo(() => connections.filter((item) => item.platform === selected), [connections, selected]);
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
          const count = connections.filter((c) => c.platform === item.id).length;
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
          <aside className="rounded-2xl bg-[#F7F6F2] p-5"><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#777]">Workflow scope</p><p className="mt-2 text-sm font-semibold">{channel.capability}</p><div className="my-5 h-px bg-[#DDDAD0]" /><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#777]">Client connections</p><p className="mt-2 text-2xl font-bold">{loadState === "loaded" ? connected.length : "—"}</p><p className="mt-1 text-xs leading-5 text-[#666]">{loadState === "error" ? "Could not load. Refresh to try again." : connected.length ? connected.map((c) => c.clientName || c.name || c.handle).join(", ") : "No connected client on this platform yet."}</p></aside>
        </div>
      </section>

      {selected === "instagram" ? <section aria-label="Instagram automations"><InstagramAutomations /></section> : selected === "telegram" ? <TelegramAutomationStudio connections={connected} /> : selected === "whatsapp" ? <section className="rounded-[24px] border border-[#E8E5DE] bg-white p-6 sm:p-8" aria-label="WhatsApp workspace"><WhatsAppPage /></section> : <section className="rounded-[24px] border border-[#E8E5DE] bg-white p-6 sm:p-8"><div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#8B7A00]">{channel.name} workspace</p><h3 className="mt-1 text-xl font-bold">Start with the real connection</h3></div><span className="w-fit rounded-full bg-[#F6F1D2] px-3 py-1 text-xs font-semibold text-[#5C4D00]">{connected.length ? `${connected.length} connected` : "Connection needed"}</span></div><p className="mt-3 max-w-2xl text-sm leading-6 text-[#666]">{selected === "pinterest" || selected === "tiktok" || selected === "threads" ? "Use Schedule for this platform's publishing flow. Review connection and approval status before relying on automatic publishing." : "This platform requires developer access before its connection and workflow can be activated."}</p><div className="mt-6 grid gap-3 sm:grid-cols-3">{["Connect", "Configure", "Test and activate"].map((step, i) => <div key={step} className="rounded-2xl border border-[#E8E5DE] p-4"><span className="text-xs font-bold text-[#8B7A00]">0{i + 1}</span><p className="mt-2 text-sm font-semibold">{step}</p><p className="mt-1 text-xs leading-5 text-[#777]">{i === 0 ? "Authorize the right client account" : i === 1 ? `Choose a ${channel.name} action and audience` : "Verify a real result before going live"}</p></div>)}</div></section>}
    </div>
  );
}
