"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onClientChange, readClient, writeClient } from "@/lib/client-selection";
import { PlatformIcon } from "@/components/platform-icon";
import { MonthView, PhoneDay, PhoneMonth, PostThumb, WeekView } from "@/components/schedule/calendar";
import Composer, { type ComposerStart, type HookDraft } from "@/components/schedule/composer";
import FeedGrid from "@/components/schedule/feed-grid";
import Trends from "@/components/schedule/trends";
import { PostMarks } from "@/components/schedule/calendar";
import { COMMON_ZONES, LAGOS, relativeToLagos, zoneName } from "@/lib/schedule/time-zone";
import { whatsWorking } from "@/lib/schedule/insights";
import { shortNumber } from "@/components/schedule/calendar";
import PostSheet, { postLinks } from "@/components/schedule/post-sheet";
import { addDays, POSTABLE, postPlatforms, sameDay, startOfWeek, STATUS, timeLabel, type Account, type BestSlot, type Channel, type Post } from "@/components/schedule/types";
import type { SchedulePlatform } from "@/lib/schedule/media-fit";
import { groupScheduleClients, type ClientLink } from "@/lib/schedule/client-groups";

/**
 * Blizsocials Schedule: plan, draft and publish every client's posts.
 * Calendar first (week and month on computers, a day timeline on phones),
 * a feed planner for the Instagram grid, and a queue of everything in flight.
 */

type View = "calendar" | "feed" | "queue" | "trends" | "drafts";
type Client = ReturnType<typeof groupScheduleClients>[number];

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return phone;
}

function firstLine(text: string) {
  return (text.split("\n").find((l) => l.trim()) ?? "").trim() || "No caption yet";
}

export default function SchedulePage() {
  const phone = useIsPhone();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [links, setLinks] = useState<ClientLink[]>([]);
  const [clientKey, setClientKey] = useState("");
  const [allClients, setAllClients] = useState(false);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [bestFor, setBestFor] = useState<{ id: string; slots: BestSlot[] }>({ id: "", slots: [] });
  const [autoKeywords, setAutoKeywords] = useState<Array<{ keyword: string; name: string; accountId: string }>>([]);
  const [view, setView] = useState<View>("calendar");
  const [mode, setMode] = useState<"week" | "month">("week");
  const [cursor, setCursor] = useState(() => new Date());
  const [phoneMonth, setPhoneMonth] = useState(false);
  const [composer, setComposer] = useState<ComposerStart | null>(null);
  const [sheet, setSheet] = useState<Post | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [zones, setZones] = useState<Record<string, { timeZone: string | null; portalFeed?: boolean }>>({});
  const [zoneOpen, setZoneOpen] = useState(false);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [newTrends, setNewTrends] = useState(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((text: string, undo?: () => void) => {
    setToast({ text, undo });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6000 : 3500);
  }, []);

  // Clients: every Instagram account, plus clients that only have other channels.
  useEffect(() => {
    Promise.all([
      fetch("/api/instagram/accounts").then((r) => r.json()).catch(() => null),
      fetch("/api/connect-links").then((r) => r.json()).catch(() => null),
    ]).then(([a, c]) => {
      const list: Account[] = a?.data?.instagramAccounts ?? [];
      const conns: Channel[] = (c?.success ? c.data.connections : []).filter((x: Channel) => POSTABLE.includes(x.platform as SchedulePlatform));
      setAccounts(list);
      setChannels(conns);
      setLinks(c?.success ? c.data.links ?? [] : []);
      const q = new URLSearchParams(window.location.search).get("client");
      const saved = q ?? readClient();
      const grouped = groupScheduleClients(list, conns, c?.success ? c.data.links ?? [] : []);
      setClientKey((cur) => cur || (saved && grouped.some((item) => item.key === saved) ? saved : grouped[0]?.key ?? ""));
    });
    return onClientChange((id) => {
      if (id === "all") setAllClients(true);
      else { setAllClients(false); setClientKey(id); }
    });
  }, []);

  useEffect(() => {
    fetch("/api/client-settings").then((r) => r.json()).then((p) => p.success && setZones(p.data)).catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/automations").then((r) => r.json()).then((p) => {
      const list = (p?.data?.automations ?? p?.data ?? []) as Array<{ name: string; keywords?: string[]; isActive?: boolean; instagramAccountId?: string }>;
      if (Array.isArray(list)) setAutoKeywords(list.filter((x) => x.isActive !== false).flatMap((x) => (x.keywords ?? []).map((k) => ({ keyword: k, name: x.name, accountId: x.instagramAccountId ?? "" }))));
    }).catch(() => {});
  }, []);

  const loadPosts = useCallback(() => {
    fetch("/api/scheduled-posts").then((r) => r.json()).then((p) => p.success && setPosts(p.data)).catch(() => {});
  }, []);
  useEffect(() => {
    loadPosts();
    const t = setInterval(() => document.visibilityState === "visible" && loadPosts(), 30_000);
    const onShow = () => document.visibilityState === "visible" && loadPosts();
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onShow); };
  }, [loadPosts]);

  const clients = useMemo<Client[]>(() => groupScheduleClients(accounts, channels, links), [accounts, channels, links]);
  const client = clients.find((c) => c.key === clientKey) ?? clients[0] ?? null;
  const channelOf = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const accountOf = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const belongs = useCallback((p: Post, c: Client | null) => {
    if (!c) return false;
    if (c.account && p.instagramAccountId === c.account.id) return true;
    return (p.socialConnectionIds ?? []).some((id) => c.channels.some((ch) => ch.id === id));
  }, []);
  const clientPosts = useMemo(() => (posts ?? []).filter((p) => allClients || belongs(p, client)), [posts, allClients, client, belongs]);
  const allTags = useMemo(() => {
    const count = new Map<string, number>();
    for (const p of clientPosts) for (const t of p.tags ?? []) count.set(t, (count.get(t) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [clientPosts]);
  const activeTag = tagFilter && allTags.includes(tagFilter) ? tagFilter : null;
  const shown = useMemo(() => (activeTag ? clientPosts.filter((p) => (p.tags ?? []).includes(activeTag)) : clientPosts), [clientPosts, activeTag]);
  const zoneOf = useCallback((key: string | null | undefined) => (key && zones[key]?.timeZone) || LAGOS, [zones]);
  const clientZone = allClients ? LAGOS : zoneOf(clientKey);
  // Drafts from an approved plan sit on the calendar at their planned time; other drafts wait in the drafts list.
  const planned = shown.filter((p) => p.status !== "DRAFT" || p.planId);
  const planDrafts = shown.filter((p) => p.status === "DRAFT" && p.planId).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const working = useMemo(() => whatsWorking(clientPosts.filter((p) => p.status === "PUBLISHED" && p.results && (p.results.reach != null || p.results.views != null)).map((p) => ({
    reach: p.results!.reach ?? p.results!.views ?? 0,
    engaged: (p.results!.likes ?? 0) + (p.results!.comments ?? 0) + (p.results!.saves ?? 0) + (p.results!.shares ?? 0),
    tags: p.tags,
    mediaKind: p.mediaKind,
    mediaAssetIds: p.mediaAssetIds,
    story: p.platformSettings?.instagram?.format === "STORY",
  }))), [clientPosts]);
  const drafts = shown.filter((p) => p.status === "DRAFT" && !p.planId).sort((a, b) => (b.updatedAt ?? b.scheduledAt).localeCompare(a.updatedAt ?? a.scheduledAt));

  const whoOf = useCallback((p: Post) => {
    const a = p.instagramAccountId ? accountOf.get(p.instagramAccountId) : undefined;
    if (a) return `@${a.username}`;
    const c = (p.socialConnectionIds ?? []).map((id) => channelOf.get(id)).find(Boolean);
    return c ? c.clientName || c.name : "Client";
  }, [accountOf, channelOf]);

  // The client's best posting times, learned from their Instagram.
  const bestId = allClients ? "" : client?.account?.id ?? "";
  useEffect(() => {
    if (!bestId) return;
    let alive = true;
    fetch(`/api/schedule/best-times?instagramAccountId=${bestId}`).then((r) => r.json()).then((p) => alive && setBestFor({ id: bestId, slots: p?.data?.slots ?? [] })).catch(() => {});
    return () => { alive = false; };
  }, [bestId]);
  const best = bestId && bestFor.id === bestId ? bestFor.slots : [];

  // How many fresh trends wait for this client, for the Trends tab badge.
  useEffect(() => {
    if (!bestId) return;
    let alive = true;
    fetch(`/api/trends?client=${bestId}`).then((r) => r.json()).then((p) => alive && setNewTrends(p.success ? (p.data as Array<{ status: string }>).filter((x) => x.status === "new").length : 0)).catch(() => {});
    return () => { alive = false; };
  }, [bestId]);

  // A Production Suite draft sent here with "Use in Schedule".
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get("draft");
    const c = q.get("client");
    if (!id || !c) return;
    fetch(`/api/production?client=${encodeURIComponent(c)}&draft=${encodeURIComponent(id)}`).then((r) => r.json()).then((p) => {
      const d = p?.data?.draft as HookDraft | undefined;
      if (d) { setClientKey(c); setComposer({ hook: d }); }
    }).catch(() => {});
  }, []);

  // N starts a post; arrows move the calendar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (composer || sheet || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "n" || e.key === "N") { e.preventDefault(); if (allClients) say("Choose a client above before creating a post"); else setComposer({}); }
      if (view === "calendar" && e.key === "ArrowLeft") step(-1);
      if (view === "calendar" && e.key === "ArrowRight") step(1);
      if (view === "calendar" && (e.key === "t" || e.key === "T")) setCursor(new Date());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function step(dir: number) {
    setCursor((c) => {
      if (phone) return phoneMonth ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, dir * 7);
      return mode === "week" ? addDays(c, dir * 7) : new Date(c.getFullYear(), c.getMonth() + dir, 1);
    });
  }

  function pickClient(key: string) {
    if (key === "all") { setAllClients(true); writeClient("all"); return; }
    setAllClients(false);
    setClientKey(key);
    if (!key.startsWith("conn:")) writeClient(key);
  }

  async function patchTime(p: Post, at: Date, quiet = false) {
    const before = p.scheduledAt;
    setPosts((cur) => cur?.map((x) => (x.id === p.id ? { ...x, scheduledAt: at.toISOString() } : x)) ?? cur);
    const res = await fetch(`/api/scheduled-posts/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduledAt: at.toISOString() }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.success) {
      setPosts((cur) => cur?.map((x) => (x.id === p.id ? { ...x, scheduledAt: before } : x)) ?? cur);
      say(body.error ?? "Could not move the post");
      return;
    }
    if (!quiet) say(`Moved to ${at.toLocaleDateString("en-NG", { weekday: "short", day: "numeric" })}, ${timeLabel(at)}`, () => void patchTime({ ...p, scheduledAt: at.toISOString() }, new Date(before), true));
    loadPosts();
  }

  async function scheduleDraft(id: string, at: Date) {
    const d = (posts ?? []).find((p) => p.id === id);
    if (!d) return;
    const res = await fetch(`/api/scheduled-posts/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "SCHEDULED",
        instagramAccountId: d.instagramAccountId,
        caption: d.caption,
        mediaAssetIds: d.mediaAssetIds,
        mediaKind: d.mediaKind ?? "IMAGE",
        videoUrl: d.videoUrl ?? null,
        coverAssetId: d.coverAssetId ?? null,
        scheduledAt: at.toISOString(),
        platforms: d.platforms ?? [],
        socialConnectionIds: d.socialConnectionIds ?? [],
        youtubePrivacy: d.youtubePrivacy ?? null,
        youtubeTitle: d.youtubeTitle ?? null,
        tiktokSettings: d.tiktokSettings ?? null,
        platformSettings: d.platformSettings ?? null,
        tags: d.tags ?? [],
        teamNote: d.teamNote ?? null,
        repeatEveryDays: d.repeatEveryDays ?? null,
        repeatUntil: d.repeatUntil ?? null,
        baseUpdatedAt: d.updatedAt ?? null,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.success) {
      // Not ready to go out yet: open it so the missing piece can be filled in.
      say(body.error ? `${body.error}. Opening the draft to finish it.` : "Opening the draft to finish it.");
      setComposer({ post: d, at });
      return;
    }
    say(`Scheduled for ${at.toLocaleDateString("en-NG", { weekday: "short", day: "numeric" })}, ${timeLabel(at)}`);
    loadPosts();
  }

  async function remove(p: Post) {
    await fetch(`/api/scheduled-posts/${p.id}`, { method: "DELETE" });
    setSheet(null);
    say(p.status === "DRAFT" ? "Draft deleted" : "Post cancelled");
    loadPosts();
  }

  async function stopRepeat(p: Post) {
    const res = await fetch(`/api/scheduled-posts/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stopRepeat: true }) });
    say(res.ok ? "This post will not repeat again" : "Could not stop the repeat. Try again.");
    setSheet(null);
    loadPosts();
  }

  async function saveZone(tz: string) {
    if (!clientKey || allClients) return;
    const res = await fetch("/api/client-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientKey, timeZone: tz }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.success) { say(body.error ?? "Could not save the time zone"); return; }
    setZones((z) => ({ ...z, [clientKey]: { ...z[clientKey], timeZone: body.data.timeZone } }));
    setZoneOpen(false);
    say(tz === LAGOS ? "Times for this client are in Lagos time" : `Times for this client are now in ${zoneName(tz)} time`);
  }

  async function setPortalFeed(on: boolean) {
    if (!clientKey || allClients) return;
    setZones((z) => ({ ...z, [clientKey]: { timeZone: z[clientKey]?.timeZone ?? null, portalFeed: on } }));
    const res = await fetch("/api/client-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientKey, portalFeed: on }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.success) {
      setZones((z) => ({ ...z, [clientKey]: { timeZone: z[clientKey]?.timeZone ?? null, portalFeed: !on } }));
      say(body.error ?? "Could not change that. Try again.");
      return;
    }
    say(on ? `${client?.label} can now see their feed in their portal` : `${client?.label}'s portal no longer shows the feed`);
  }

  async function retry(p: Post) {
    const res = await fetch(`/api/scheduled-posts/${p.id}`, { method: "POST" });
    setSheet(null);
    say(res.ok ? "Trying again now" : "Could not retry. Open the post to fix it.");
    loadPosts();
  }

  const onOpen = (p: Post) => setSheet(p);
  const onCreate = (at: Date) => allClients ? say("Choose a client above before creating a post") : setComposer({ at });

  // Header range label.
  const weekStart = startOfWeek(cursor);
  const rangeLabel = (() => {
    if (phone || mode === "month") return cursor.toLocaleDateString("en-NG", { month: "long", year: "numeric" });
    const end = addDays(weekStart, 6);
    return weekStart.getMonth() === end.getMonth()
      ? `${weekStart.getDate()} to ${end.getDate()} ${end.toLocaleDateString("en-NG", { month: "long" })}`
      : `${weekStart.toLocaleDateString("en-NG", { day: "numeric", month: "short" })} to ${end.toLocaleDateString("en-NG", { day: "numeric", month: "short" })}`;
  })();

  const now = new Date();
  const thisWeek = planned.filter((p) => { const d = new Date(p.scheduledAt); return d >= weekStart && d < addDays(weekStart, 7); });
  const failed = planned.filter((p) => p.status === "FAILED");
  const upcoming = planned.filter((p) => p.status === "SCHEDULED" && new Date(p.scheduledAt) > now).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const nextUp = upcoming[0];
  const composerClient = composer?.post || composer?.copy ? clients.find((c) => belongs((composer.post ?? composer.copy)!, c)) ?? client : client;

  const tabs: Array<{ id: View; label: string; count?: number }> = [
    { id: "calendar", label: "Calendar" },
    { id: "feed", label: phone ? "Feed" : "Feed planner" },
    { id: "queue", label: "Queue", count: failed.length || undefined },
    ...(client?.account && !allClients ? [{ id: "trends" as View, label: "Trends", count: newTrends || undefined }] : []),
    ...(phone ? [{ id: "drafts" as View, label: "Drafts", count: drafts.length + planDrafts.length || undefined }] : []),
  ];

  return (
    <div className="flex flex-col gap-4 lg:-mt-1">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3">
          <h1 className="sr-only">Schedule</h1>
          <label className="relative min-w-0 flex-1 lg:flex-none">
            <span className="sr-only">Client</span>
            <select
              value={allClients ? "all" : clientKey}
              onChange={(e) => pickClient(e.target.value)}
              className="h-11 w-full appearance-none lg:h-10 lg:max-w-[260px] truncate rounded-full border border-[#E4E1D8] bg-white pl-4 pr-9 text-[13.5px] font-semibold shadow-[0_1px_2px_#0000000d] lg:w-auto"
            >
              <option value="all">All clients</option>
              {clients.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <span aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px]">▼</span>
          </label>
          {!allClients && client && (
            <div className="relative shrink-0">
              <button type="button" onClick={() => setZoneOpen((o) => !o)} aria-expanded={zoneOpen} aria-label={`Client time zone: ${zoneName(clientZone)}`} className={`flex h-11 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold lg:h-10 ${clientZone !== LAGOS ? "border-[#0E0E0E] bg-[#FFF6C2]" : "border-[#E4E1D8] bg-white"}`}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                <span className="max-w-[90px] truncate">{zoneName(clientZone)}</span>
              </button>
              {zoneOpen && (
                <div className="absolute left-0 top-full z-40 mt-2 w-[280px] rounded-2xl bg-white p-3 shadow-[0_20px_50px_-15px_#0006] ring-1 ring-[#E4E1D8] max-lg:-left-24">
                  <p className="text-[13px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{client.label}&apos;s time zone</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#6B6A66]">Post times for this client are set on their clock. The calendar stays in Lagos time.</p>
                  <select value={clientZone} onChange={(e) => void saveZone(e.target.value)} aria-label="Time zone" className="mt-2.5 h-11 w-full rounded-xl border border-[#E4E1D8] bg-white px-2.5 text-[13px] font-semibold">
                    <optgroup label="Common">{COMMON_ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}</optgroup>
                    <optgroup label="All time zones">{(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []).filter((z) => !COMMON_ZONES.some((c) => c.id === z)).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</optgroup>
                  </select>
                  {clientZone !== LAGOS && <p className="mt-2 text-[11.5px] font-semibold text-[#7A6300]">{zoneName(clientZone)} is {relativeToLagos(clientZone)} right now.</p>}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:ml-2 lg:rounded-full lg:bg-[#ECEAE3] lg:p-1 lg:px-1" role="tablist" aria-label="Schedule views">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={view === t.id}
              onClick={() => setView(t.id)}
              className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition ${view === t.id ? "bg-[#0E0E0E] text-white lg:bg-white lg:text-[#0E0E0E] lg:shadow-[0_1px_3px_#0000001f]" : "bg-white text-[#555] ring-1 ring-[#E4E1D8] lg:bg-transparent lg:ring-0"}`}
            >
              {t.label}
              {t.count ? <span className={`rounded-full px-1.5 text-[10.5px] font-bold ${t.id === "queue" ? "bg-[#B42318] text-white" : "bg-[#FFD701] text-[#0E0E0E]"}`}>{t.count}</span> : null}
            </button>
          ))}
        </div>

        <button type="button" onClick={() => allClients ? say("Choose a client above before creating a post") : setComposer({})} className="ml-auto hidden h-11 items-center gap-2 rounded-xl bg-[#0E0E0E] px-5 text-[14px] font-bold text-white shadow-[0_8px_20px_-10px_#000a] transition hover:-translate-y-px lg:flex" style={{ fontFamily: "var(--font-display)" }}>
          <span className="text-[18px] leading-none text-[#FFD701]">+</span> {allClients ? "Choose client to post" : "Create post"} <kbd className="ml-1 rounded bg-white/15 px-1.5 text-[10.5px] font-semibold text-white/80">N</kbd>
        </button>
      </div>

      {posts === null ? (
        <div className="grid gap-3 lg:grid-cols-[250px_1fr]">
          <div className="hidden h-[420px] animate-pulse rounded-[18px] bg-[#ECEAE3] lg:block" />
          <div className="h-[520px] animate-pulse rounded-[18px] bg-[#ECEAE3]" />
        </div>
      ) : view === "calendar" ? (
        <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
          {/* Side: the week at a glance and drafts (computers) */}
          <aside className="hidden flex-col gap-3 lg:flex">
            <div className="grid grid-cols-2 gap-2">
              {[
                { n: thisWeek.filter((p) => p.status === "SCHEDULED").length, label: "Scheduled this week" },
                { n: thisWeek.filter((p) => p.status === "PUBLISHED").length, label: "Published this week" },
                { n: drafts.length, label: "Drafts" },
                { n: failed.length, label: "Need attention", warn: failed.length > 0 },
              ].map((s) => (
                <button key={s.label} type="button" onClick={() => s.warn && setView("queue")} className={`rounded-2xl p-3 text-left ring-1 ${s.warn ? "bg-[#FDECEA] ring-[#F3C2BC]" : "bg-white ring-[#E4E1D8]"}`}>
                  <b className="block text-[22px] leading-none" style={{ fontFamily: "var(--font-display)", color: s.warn ? "#B42318" : undefined }}>{s.n}</b>
                  <span className="mt-1 block text-[11px] font-semibold leading-tight text-[#6B6A66]">{s.label}</span>
                </button>
              ))}
            </div>
            {nextUp && (
              <button type="button" onClick={() => onOpen(nextUp)} className="flex items-center gap-2.5 rounded-2xl bg-[#0E0E0E] p-3 text-left text-white">
                <PostThumb post={nextUp} size={40} />
                <span className="min-w-0"><span className="block text-[10.5px] font-semibold text-[#FFD701]">Next up · {nextUp.scheduledAt.slice(0, 10) === now.toISOString().slice(0, 10) ? "today" : new Date(nextUp.scheduledAt).toLocaleDateString("en-NG", { weekday: "short" })}, {timeLabel(new Date(nextUp.scheduledAt))}</span><span className="block truncate text-[12.5px] font-semibold">{firstLine(nextUp.caption)}</span></span>
              </button>
            )}
            <section className="flex min-h-0 flex-col rounded-[18px] bg-white p-3 ring-1 ring-[#E4E1D8]">
              <div className="mb-2 flex items-baseline justify-between px-1">
                <h2 className="text-[14px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>Drafts</h2>
                <span className="text-[11px] text-[#6B6A66]">Drag onto the calendar</span>
              </div>
              {drafts.length ? (
                <div className="-mx-1 flex max-h-[380px] flex-col gap-1.5 overflow-y-auto px-1">
                  {drafts.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", `draft:${d.id}`); e.dataTransfer.effectAllowed = "move"; }}
                      onClick={() => setComposer({ post: d })}
                      className="flex cursor-grab items-center gap-2.5 rounded-xl border border-dashed border-[#D6D2C7] bg-[#FAF9F6] p-2 text-left transition hover:border-[#0E0E0E] active:cursor-grabbing"
                    >
                      <PostThumb post={d} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[11.5px] font-semibold leading-tight">{firstLine(d.caption)}</span>
                        <span className="mt-0.5 flex items-center gap-1">{postPlatforms(d, channelOf).map((pl) => <PlatformIcon key={pl} id={pl} size={11} />)}{allClients && <span className="truncate text-[10px] text-[#6B6A66]">{whoOf(d)}</span>}</span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="px-1 pb-1 text-[12px] leading-relaxed text-[#6B6A66]">Posts you start save here as drafts until they are scheduled.</p>
              )}
            </section>
            {!allClients && <WorkingPanel working={working} onTag={(t) => setTagFilter(t)} />}
            <div className="flex flex-wrap gap-x-3 gap-y-1.5 px-1 text-[11px] font-semibold text-[#6B6A66]">
              {(["SCHEDULED", "PUBLISHED", "FAILED", "DRAFT"] as const).map((k) => <span key={k} className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: STATUS[k].color }} />{STATUS[k].label}</span>)}
              {best.length > 0 && <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-sm bg-[repeating-linear-gradient(135deg,#FFD70066_0_3px,transparent_3px_6px)]" />Best time</span>}
            </div>
          </aside>

          <div className="flex min-w-0 flex-col gap-3">
            {phone ? (
              <div className="flex items-center gap-1.5">
                <h2 className="min-w-0 flex-1 text-[19px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
                  {cursor.toLocaleDateString("en-NG", { month: "long" })} <span className="text-[#9A988F]">{cursor.getFullYear()}</span>
                </h2>
                {!sameDay(startOfWeek(cursor), startOfWeek(now)) && <button type="button" onClick={() => setCursor(new Date())} className="h-9 rounded-full bg-white px-3 text-[12.5px] font-bold ring-1 ring-[#E4E1D8] active:scale-95">Today</button>}
                <button type="button" aria-label={phoneMonth ? "Previous month" : "Previous week"} onClick={() => step(-1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[18px] ring-1 ring-[#E4E1D8] active:scale-95">‹</button>
                <button type="button" aria-label={phoneMonth ? "Next month" : "Next week"} onClick={() => step(1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[18px] ring-1 ring-[#E4E1D8] active:scale-95">›</button>
                <button type="button" aria-pressed={phoneMonth} aria-label={phoneMonth ? "Show day" : "Show month"} onClick={() => setPhoneMonth((m) => !m)} className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold ring-1 active:scale-95 ${phoneMonth ? "bg-[#0E0E0E] text-white ring-[#0E0E0E]" : "bg-white ring-[#E4E1D8]"}`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>Month
                </button>
              </div>
            ) : (
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-full bg-white ring-1 ring-[#E4E1D8]">
                <button type="button" aria-label="Previous" onClick={() => step(-1)} className="flex h-10 w-10 items-center justify-center rounded-full text-[18px] hover:bg-[#F4F3EF]">‹</button>
                <button type="button" onClick={() => setCursor(new Date())} className="h-10 px-2 text-[13px] font-bold">Today</button>
                <button type="button" aria-label="Next" onClick={() => step(1)} className="flex h-10 w-10 items-center justify-center rounded-full text-[18px] hover:bg-[#F4F3EF]">›</button>
              </div>
              <h2 className="min-w-0 truncate text-[16px] font-semibold sm:text-[18px]" style={{ fontFamily: "var(--font-display)" }}>{rangeLabel}</h2>
              <div className="ml-auto flex rounded-full bg-[#ECEAE3] p-1">
                {(["week", "month"] as const).map((m) => {
                  const on = mode === m;
                  return (
                    <button key={m} type="button" aria-pressed={on} onClick={() => setMode(m)} className={`h-8 rounded-full px-3 text-[12.5px] font-semibold capitalize ${on ? "bg-white shadow-[0_1px_3px_#0000001f]" : "text-[#555]"}`}>{m}</button>
                  );
                })}
              </div>
            </div>
            )}


            {allTags.length > 0 && (
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label="Filter by tag">
                <button type="button" aria-pressed={!activeTag} onClick={() => setTagFilter(null)} className={`h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold ${!activeTag ? "bg-[#0E0E0E] text-white" : "bg-white ring-1 ring-[#E4E1D8]"}`}>All posts</button>
                {allTags.map((t) => (
                  <button key={t} type="button" aria-pressed={activeTag === t} onClick={() => setTagFilter(activeTag === t ? null : t)} className={`h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold ${activeTag === t ? "bg-[#0E0E0E] text-white" : "bg-white ring-1 ring-[#E4E1D8]"}`}>{t}</button>
                ))}
              </div>
            )}
            {clientZone !== LAGOS && (
              <p className="flex items-center gap-1.5 text-[12px] text-[#6B6A66]"><span className="h-1.5 w-1.5 rounded-full bg-[#E0B400]" />The calendar is in Lagos time. {client?.label} is in {zoneName(clientZone)}, {relativeToLagos(clientZone)}.</p>
            )}
            {phone ? (
              <>
                {phoneMonth && <PhoneMonth month={cursor} posts={planned} selected={cursor} onPick={(d) => { setCursor(d); setPhoneMonth(false); }} />}
                {!phoneMonth && <PhoneDay day={cursor} onDay={setCursor} posts={planned} channelOf={channelOf} best={allClients ? [] : best} onOpen={onOpen} onCreate={onCreate} />}
                {!phoneMonth && drafts.length > 0 && (
                  <button type="button" onClick={() => setView("drafts")} className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left ring-1 ring-[#E4E1D8]">
                    <span className="flex -space-x-3">{drafts.slice(0, 3).map((d) => <span key={d.id} className="rounded-[9px] ring-2 ring-white"><PostThumb post={d} size={34} /></span>)}</span>
                    <span className="flex-1 text-[13px] font-semibold">{drafts.length} draft{drafts.length > 1 ? "s" : ""} waiting<span className="block text-[11.5px] font-medium text-[#6B6A66]">Tap to finish and schedule</span></span>
                    <span className="text-[18px]">›</span>
                  </button>
                )}
                {!phoneMonth && !allClients && <WorkingPanel working={working} onTag={(t) => setTagFilter(t)} />}
              </>
            ) : mode === "week" ? (
              <div className="flex h-[calc(100dvh-190px)] min-h-[560px] flex-col">
              <WeekView weekStart={weekStart} posts={planned} channelOf={channelOf} best={allClients ? [] : best} onOpen={onOpen} onCreate={onCreate} onMove={(p, at) => void patchTime(p, at)} onDropDraft={(id, at) => void scheduleDraft(id, at)} />
              </div>
            ) : (
              <div className="flex h-[calc(100dvh-190px)] min-h-[560px] flex-col">
                <MonthView month={cursor} posts={planned} channelOf={channelOf} onOpen={onOpen} onCreate={onCreate} onMove={(p, at) => void patchTime(p, at)} onDropDraft={(id, at) => void scheduleDraft(id, at)} />
              </div>
            )}
          </div>
        </div>
      ) : view === "feed" ? (
        allClients ? <p className="rounded-3xl bg-white p-8 text-center text-[13.5px] text-[#6B6A66] ring-1 ring-[#E4E1D8]">Choose one client to plan their Instagram grid.</p> : <FeedGrid account={client?.account ?? null} posts={shown} onSwapped={loadPosts} onOpen={onOpen} portalFeed={!!zones[clientKey]?.portalFeed} onPortalFeed={setPortalFeed} />
      ) : view === "trends" && client?.account && !allClients ? (
        <Trends key={client.key} clientId={client.account.id} clientLabel={client.label} onCount={setNewTrends} onDrafted={loadPosts} />
      ) : view === "drafts" ? (
        <div className="flex flex-col gap-5">
          <DraftList drafts={drafts} channelOf={channelOf} who={allClients ? whoOf : null} onOpen={(d) => setComposer({ post: d })} />
          {planDrafts.length > 0 && (
            <section>
              <h2 className="mb-2 px-1 text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>From approved plans · {planDrafts.length}</h2>
              <p className="mb-2.5 px-1 text-[12.5px] text-[#6B6A66]">Already on the calendar at their planned times. Add the media and schedule each one.</p>
              <DraftList drafts={planDrafts} channelOf={channelOf} who={allClients ? whoOf : null} onOpen={(d) => setComposer({ post: d })} />
            </section>
          )}
        </div>
      ) : (
        <Queue posts={planned} channelOf={channelOf} whoOf={whoOf} showWho={allClients} onOpen={onOpen} onRetry={(p) => void retry(p)} />
      )}

      <div aria-hidden className="h-16 lg:hidden" />
      {/* Phones: a big button to start a post, sitting above the tab bar. */}
      {!composer && !sheet && (
        <button
          type="button"
          onClick={() => allClients ? say("Choose a client above before creating a post") : setComposer(view === "calendar" && cursor > now && !sameDay(cursor, now) ? { at: (() => { const t = new Date(cursor); t.setHours(10, 0, 0, 0); return t; })() } : {})}
          aria-label="Create post"
          className="fixed right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-[#0E0E0E] pl-4 pr-5 text-[14.5px] font-bold text-white shadow-[0_14px_30px_-10px_#000c] active:scale-95 lg:hidden"
          style={{ bottom: "calc(76px + env(safe-area-inset-bottom))", fontFamily: "var(--font-display)" }}
        >
          <span className="text-[24px] leading-none text-[#FFD701]">+</span> {allClients ? "Choose client" : "Post"}
        </button>
      )}

      {toast && (
        <div role="status" className="fixed left-1/2 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-4 rounded-2xl bg-[#0E0E0E] px-4 py-3 text-[13px] font-semibold text-white shadow-[0_16px_40px_-12px_#000c] lg:bottom-6" style={{ bottom: "calc(140px + env(safe-area-inset-bottom))" }}>
          {toast.text}
          {toast.undo && <button type="button" onClick={() => { toast.undo?.(); setToast(null); }} className="font-bold text-[#FFD701]">Undo</button>}
        </div>
      )}

      {sheet && (
        <PostSheet
          key={sheet.id}
          post={(posts ?? []).find((p) => p.id === sheet.id) ?? sheet}
          who={whoOf(sheet)}
          channelOf={channelOf}
          best={best}
          timeZone={zoneOf(clients.find((c) => belongs(sheet, c))?.key)}
          onClose={() => setSheet(null)}
          onEdit={() => { setComposer({ post: sheet }); setSheet(null); }}
          onDuplicate={() => { setComposer({ copy: { ...sheet, status: "DRAFT" } }); setSheet(null); }}
          onMove={async (at) => { await patchTime(sheet, at); setSheet(null); }}
          onRetry={() => retry(sheet)}
          onDelete={() => remove(sheet)}
          onStopRepeat={() => stopRepeat(sheet)}
        />
      )}

      {composer && (
        <Composer
          key={composer.post ? `${composer.post.id}:${composer.post.updatedAt ?? ""}` : composer.copy?.id ?? composer.hook?.id ?? composer.at?.toISOString() ?? "new"}
          start={composer}
          account={composerClient?.account ?? null}
          channels={composerClient?.channels ?? []}
          best={composerClient?.account?.id === client?.account?.id ? best : []}
          autoKeywords={autoKeywords.filter((k) => !k.accountId || k.accountId === composerClient?.account?.id)}
          timeZone={zoneOf(composerClient?.key)}
          allTags={allTags}
          onReload={(p) => { loadPosts(); setComposer({ post: p }); }}
          onClose={() => { setComposer(null); loadPosts(); }}
          onSaved={(p, how) => {
            setComposer(null);
            loadPosts();
            if (how === "draft") say("Saved to drafts");
            else if (how === "now") say("Posting now. It will show as published in a minute.");
            else { const at = new Date(p.scheduledAt); setCursor(at); say(`Scheduled for ${at.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })}, ${timeLabel(at)}`); }
          }}
        />
      )}
    </div>
  );
}

function DraftList({ drafts, channelOf, who, onOpen }: { drafts: Post[]; channelOf: Map<string, Channel>; who: ((p: Post) => string) | null; onOpen: (p: Post) => void }) {
  if (!drafts.length) {
    return (
      <div className="flex flex-col items-center rounded-3xl bg-white px-6 py-12 text-center ring-1 ring-[#E4E1D8]">
        <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F4F3EF] text-[24px]">📝</span>
        <b className="text-[15px]" style={{ fontFamily: "var(--font-display)" }}>No drafts</b>
        <p className="mt-1 max-w-[260px] text-[12.5px] leading-relaxed text-[#6B6A66]">Anything you start saves here on its own, so you can finish it later on any device.</p>
      </div>
    );
  }
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {drafts.map((d) => (
        <button key={d.id} type="button" onClick={() => onOpen(d)} className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left ring-1 ring-[#E4E1D8] active:scale-[0.99]">
          <PostThumb post={d} size={56} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug">{firstLine(d.caption)}</span>
            <span className="mt-1 flex items-center gap-1.5 text-[11.5px] text-[#6B6A66]">
              {postPlatforms(d, channelOf).map((pl) => <PlatformIcon key={pl} id={pl} size={13} />)}
              <span className="truncate">{who ? `${who(d)} · ` : ""}Edited {new Date(d.updatedAt ?? d.scheduledAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</span>
            </span>
          </span>
          <span className="text-[18px] text-[#9A988F]">›</span>
        </button>
      ))}
    </div>
  );
}

function Queue({ posts, channelOf, whoOf, showWho, onOpen, onRetry }: { posts: Post[]; channelOf: Map<string, Channel>; whoOf: (p: Post) => string; showWho: boolean; onOpen: (p: Post) => void; onRetry: (p: Post) => void }) {
  const now = new Date();
  const failed = posts.filter((p) => p.status === "FAILED").sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
  const coming = posts.filter((p) => p.status === "SCHEDULED" || p.status === "PUBLISHING").sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const done = posts.filter((p) => p.status === "PUBLISHED").sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt)).slice(0, 30);

  const groups = new Map<string, Post[]>();
  for (const p of coming) {
    const d = new Date(p.scheduledAt);
    const key = sameDay(d, now) ? "Today" : sameDay(d, addDays(now, 1)) ? "Tomorrow" : d.toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" });
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }

  const Row = ({ p, retry }: { p: Post; retry?: boolean }) => {
    const s = STATUS[p.status] ?? STATUS.SCHEDULED;
    const links = postLinks(p, channelOf);
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-white p-2.5 pr-3 ring-1 ring-[#E9E6DD]">
        <button type="button" onClick={() => onOpen(p)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <PostThumb post={p} size={52} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-1 text-[13.5px] font-semibold">{firstLine(p.caption)}</span>
            <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#6B6A66]">
              <b className="text-[#0E0E0E]">{timeLabel(new Date(p.scheduledAt))}</b>
              {postPlatforms(p, channelOf).map((pl) => <PlatformIcon key={pl} id={pl} size={13} />)}
              <PostMarks post={p} size={12} />
              {showWho && <span className="truncate">{whoOf(p)}</span>}
            </span>
          </span>
        </button>
        {retry ? (
          <button type="button" onClick={() => onRetry(p)} className="h-10 shrink-0 rounded-xl bg-[#0E0E0E] px-3.5 text-[12.5px] font-bold text-[#FFD701]">Retry</button>
        ) : links[0] ? (
          <a href={links[0].href} target="_blank" rel="noopener noreferrer" className="hidden h-9 shrink-0 items-center rounded-xl border border-[#E4E1D8] px-3 text-[12px] font-bold sm:flex">View ↗</a>
        ) : (
          <span className="hidden shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold sm:inline" style={{ background: s.bg, color: s.color }}>{s.label}</span>
        )}
      </div>
    );
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        {failed.length > 0 && (
          <section className="rounded-3xl bg-[#FDECEA] p-3.5 ring-1 ring-[#F3C2BC]">
            <h2 className="mb-2.5 px-1 text-[15px] font-semibold text-[#8A1C1C]" style={{ fontFamily: "var(--font-display)" }}>Needs attention · {failed.length}</h2>
            <div className="flex flex-col gap-2">{failed.map((p) => <Row key={p.id} p={p} retry />)}</div>
          </section>
        )}
        <section>
          <h2 className="mb-2.5 px-1 text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>Coming up</h2>
          {coming.length ? (
            <div className="flex flex-col gap-4">
              {[...groups].map(([day, list]) => (
                <div key={day}>
                  <p className="mb-1.5 px-1 text-[12px] font-bold text-[#6B6A66]">{day}</p>
                  <div className="flex flex-col gap-2">{list.map((p) => <Row key={p.id} p={p} />)}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-2xl bg-white p-5 text-[13px] text-[#6B6A66] ring-1 ring-[#E4E1D8]">Nothing is scheduled yet.</p>
          )}
        </section>
      </div>
      <section>
        <h2 className="mb-2.5 px-1 text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>Published</h2>
        {done.length ? <div className="flex flex-col gap-2">{done.map((p) => <Row key={p.id} p={p} />)}</div> : <p className="rounded-2xl bg-white p-5 text-[13px] text-[#6B6A66] ring-1 ring-[#E4E1D8]">Published posts appear here with links to them.</p>}
      </section>
    </div>
  );
}

function WorkingPanel({ working, onTag }: { working: ReturnType<typeof whatsWorking>; onTag: (t: string) => void }) {
  if (working.measured < 4) {
    return working.measured ? <p className="rounded-2xl bg-white p-3 text-[12px] leading-relaxed text-[#6B6A66] ring-1 ring-[#E4E1D8]">What&apos;s working appears once {4 - working.measured} more published post{4 - working.measured === 1 ? " has" : "s have"} results. Results are measured once a day.</p> : null;
  }
  return (
    <section className="rounded-[18px] bg-white p-3.5 ring-1 ring-[#E4E1D8]">
      <h2 className="text-[14px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>What&apos;s working</h2>
      <p className="mt-0.5 text-[11.5px] text-[#6B6A66]">From {working.measured} published posts, average reach {shortNumber(working.average)}.</p>
      {working.best.length ? (
        <ul className="mt-2.5 flex flex-col gap-1.5">
          {working.best.map((b) => (
            <li key={`${b.kind}:${b.label}`}>
              <button type="button" disabled={b.kind !== "tag"} onClick={() => onTag(b.label)} className="flex w-full items-center gap-2 rounded-xl bg-[#E7F5EA] px-2.5 py-2 text-left disabled:cursor-default">
                <b className="text-[15px] text-[#1F7A3A]" style={{ fontFamily: "var(--font-display)" }}>{b.vsAverage}×</b>
                <span className="min-w-0 flex-1 text-[12px] leading-tight"><b>{b.label}</b><span className="block text-[11px] text-[#3D6B4B]">{b.posts} posts · {shortNumber(b.avgReach)} reach · {b.engagementRate}% engaged</span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-[12px] text-[#6B6A66]">No tag or format clearly beats the average yet. Tag posts by pillar to see what wins.</p>}
      {working.weakest && <p className="mt-2 text-[11.5px] leading-relaxed text-[#6B6A66]"><b className="text-[#0E0E0E]">{working.weakest.label}</b> reach {working.weakest.vsAverage}× the average. Worth rethinking.</p>}
    </section>
  );
}
