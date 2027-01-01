"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { addDays, BLACK, postPlatforms, postThumb, sameDay, STATUS, STATUS_BAR, timeLabel, type BestSlot, type Channel, type Post } from "./types";

/**
 * Blizsocials Schedule: the week and month calendars and the phone agenda.
 * Scheduled posts can be dragged to a new time; drafts can be dragged in from
 * the side to schedule them; clicking an empty slot starts a post at that time.
 */

const FIRST_HOUR = 6;
const LAST_HOUR = 23;
const ROW = 64;

type Handlers = {
  onOpen: (p: Post) => void;
  onCreate: (at: Date) => void;
  onMove: (p: Post, at: Date) => void;
  onDropDraft: (draftId: string, at: Date) => void;
};

export function PostThumb({ post, size = 34, fill }: { post: Post; size?: number; /** Take the size of the box around it. */ fill?: boolean }) {
  const src = postThumb(post);
  return (
    <span className="relative block shrink-0 overflow-hidden rounded-[8px] bg-[#111]" style={fill ? { width: "100%", height: "100%" } : { width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : post.mediaKind === "REEL" ? (
        <span className="flex h-full w-full items-center justify-center text-white"><svg width={size / 2.6} height={size / 2.6} viewBox="0 0 24 24"><path fill="currentColor" d="M8 5v14l11-7z" /></svg></span>
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-[#EEEEEE] font-bold text-[#999]" style={{ fontSize: size / 2.8 }}>Aa</span>
      )}
    </span>
  );
}

/** Small signs on a post: the client's answer, a repeat, a team note, a Story. */
export function PostMarks({ post, size = 11, onPicture }: { post: Post; size?: number; /** The card writes TRIAL on the picture when it is wide enough to show one. */ onPicture?: boolean }) {
  const a = post.approval?.status;
  const story = post.platformSettings?.instagram?.format === "STORY" || post.platformSettings?.facebook?.format === "STORY";
  return (
    <>
      {a === "APPROVED" && <span title="Client approved" className="font-bold text-[#1F7A3A]" style={{ fontSize: size }}>✓</span>}
      {a === "CHANGES" && (size <= 11
        ? <span title="Client asked for changes" aria-label="Client asked for changes" className="flex shrink-0 items-center justify-center rounded-full font-extrabold text-white" style={{ width: size + 3, height: size + 3, fontSize: size - 2, background: "#B42318" }}>!</span>
        : <span title="Client asked for changes" className="rounded px-1 font-bold text-white" style={{ fontSize: size - 1.5, background: "#B42318" }}>Changes</span>)}
      {story && <span title="Story" className="rounded border border-current px-[3px] font-bold leading-none" style={{ fontSize: size - 2.5 }}>STORY</span>}
      {post.platformSettings?.instagram?.trial && <span title="Trial reel" className={`rounded border border-current px-[3px] font-bold leading-none ${onPicture ? "@[104px]:hidden" : ""}`} style={{ fontSize: size - 2.5 }}>TRIAL</span>}
      {post.repeatEveryDays ? <span title={`Repeats every ${post.repeatEveryDays} days`} style={{ fontSize: size }}>↻</span> : null}
      {post.teamNote ? <span title={`Team note: ${post.teamNote}`} style={{ fontSize: size }}>✎</span> : null}
    </>
  );
}

function firstLine(text: string) {
  return (text.split("\n").find((l) => l.trim()) ?? "").trim() || "No caption yet";
}

function Card({ post, channelOf, onOpen, compact, who }: { who?: string; post: Post; channelOf: Map<string, Channel>; onOpen: (p: Post) => void; compact?: boolean }) {
  const at = new Date(post.scheduledAt);
  const movable = post.status === "SCHEDULED" || post.status === "DRAFT";
  const draft = post.status === "DRAFT";
  const reach = post.status === "PUBLISHED" ? post.results?.reach ?? post.results?.views ?? null : null;
  const label = post.status === "FAILED" ? "Failed" : post.status === "PUBLISHED" ? (reach != null ? `${shortNumber(reach)} reach` : "Published") : post.status === "PUBLISHING" ? "Publishing" : draft ? `Draft · ${timeLabel(at)}` : timeLabel(at);
  const nets = postPlatforms(post, channelOf);
  return (
    <button
      type="button"
      draggable={movable}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", `post:${post.id}`); e.dataTransfer.effectAllowed = "move"; }}
      onClick={(e) => { e.stopPropagation(); onOpen(post); }}
      title={`${STATUS[post.status]?.label ?? post.status}: ${firstLine(post.caption)}`}
      className={`group relative flex w-full items-center gap-1.5 overflow-hidden rounded-[11px] @[132px]:gap-2 border border-[#E6E6E6] bg-white p-1 pl-2 text-left @[132px]:p-1.5 @[132px]:pl-2.5 shadow-[0_1px_2px_#0000000d,0_4px_12px_-6px_#00000026] transition hover:-translate-y-px hover:shadow-[0_2px_4px_#0000000f,0_8px_18px_-8px_#00000040] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0E0E0E] ${movable ? "cursor-grab active:cursor-grabbing" : ""} ${post.status === "FAILED" ? "bg-[#FFF6F5]" : ""} ${draft ? "border-dashed border-[#BDBDBD] bg-[#FAFAFA] shadow-none" : ""}`}
    >
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: STATUS_BAR[post.status] ?? "#999" }} />
      {!compact && <span className="relative hidden h-[36px] w-[30px] shrink-0 overflow-hidden rounded-lg @[104px]:block @[132px]:h-[34px] @[132px]:w-[34px]"><PostThumb post={post} fill />{post.platformSettings?.instagram?.trial && <span title="Trial reel" className="absolute inset-x-0 bottom-0 bg-[#FFD701] py-[2px] text-center text-[8.5px] font-bold leading-none text-[#0E0E0E]">TRIAL</span>}</span>}
      <span className="min-w-0 flex-1">
        <span className={`${who ? "line-clamp-1" : "line-clamp-2"} text-[12px] font-semibold leading-[1.25]`}>{firstLine(post.caption)}</span>
        <span className="mt-0.5 flex items-center gap-[3px] overflow-hidden whitespace-nowrap text-[12px] font-semibold text-[#5F5F5F] @[132px]:text-[12.5px]">
          {nets.map((pl, i) => <span key={pl} className={`shrink-0 ${i > 1 ? "hidden @[170px]:block" : ""}`}><PlatformIcon id={pl} size={11} /></span>)}
          <span className={`ml-0.5 ${who ? "shrink-0" : "truncate"}`} style={post.status === "FAILED" ? { color: "#B42318" } : undefined}>{reach != null ? <>{shortNumber(reach)}<span className={nets.length > 1 || reach >= 100 ? "hidden @[132px]:inline" : ""}> reach</span></> : label}</span>
          <span className="hidden items-center gap-[3px] @[132px]:flex"><PostMarks post={post} size={10.5} onPicture={!compact} /></span>
        </span>
        {who && <span className="block truncate text-[11.5px] leading-[1.25] text-[#5F5F5F]">{who}</span>}
      </span>
    </button>
  );
}

/** One line in the month: when, and the first words. */
function MonthPost({ post, onOpen, who }: { who?: string; post: Post; onOpen: (p: Post) => void }) {
  const movable = post.status === "SCHEDULED" || post.status === "DRAFT";
  return <button type="button" draggable={movable} onDragStart={(e) => { e.dataTransfer.setData("text/plain", `post:${post.id}`); e.dataTransfer.effectAllowed = "move"; }} onClick={(e) => { e.stopPropagation(); onOpen(post); }} title={`${who ? `${who}, ` : ""}${STATUS[post.status]?.label ?? post.status}: ${firstLine(post.caption)}`} className={`flex w-full shrink-0 items-center gap-1.5 rounded-md px-1.5 py-[3px] text-left text-[12px] hover:bg-[#F1F1F1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0E0E0E] ${post.status === "FAILED" ? "bg-[#FFF1EF] text-[#B42318]" : "bg-[#F7F7F7]"} ${movable ? "cursor-grab" : ""}`}>
    <i aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: STATUS_BAR[post.status] ?? "#999" }} /><span className="shrink-0 font-medium">{timeLabel(new Date(post.scheduledAt)).replace(":00", "").replace(/\s/g, "")}</span><span className="truncate">{who ?? firstLine(post.caption)}</span>
  </button>;
}

/** 1234 → "1.2k", 1500000 → "1.5M". */
export function shortNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return String(n);
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function dropTarget(e: React.DragEvent): { kind: "post" | "draft"; id: string } | null {
  const raw = e.dataTransfer.getData("text/plain");
  const [kind, id] = raw.split(":");
  return (kind === "post" || kind === "draft") && id ? { kind, id } : null;
}

export function WeekView({ weekStart, posts, channelOf, best, whoOf, ...h }: Handlers & { /** Set while all clients are showing. */ whoOf?: (p: Post) => string; weekStart: Date; posts: Post[]; channelOf: Map<string, Channel>; best: BestSlot[] }) {
  const now = useNow();
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ day: number; minutes: number } | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = (Math.max(FIRST_HOUR, Math.min(now.getHours() - 2, 15)) - FIRST_HOUR) * ROW;
    // Scroll once per week shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart]);

  const minutesAt = (e: React.MouseEvent | React.DragEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - rect.top;
    const m = Math.round(((y / ROW) * 60) / 30) * 30 + FIRST_HOUR * 60;
    return Math.max(FIRST_HOUR * 60, Math.min(LAST_HOUR * 60 + 30, m));
  };
  const at = (day: Date, minutes: number) => {
    const d = new Date(day);
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return d;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px] border border-[#E6E6E6] bg-white">
      <div className="overflow-hidden border-b border-[#E6E6E6] [scrollbar-gutter:stable]"><div className="grid" style={{ gridTemplateColumns: "50px repeat(7, minmax(0,1fr))" }}>
        <div />
        {days.map((d) => {
          const today = sameDay(d, now);
          return (
            <div key={d.toISOString()} className="flex items-center gap-2 border-l border-[#E6E6E6] px-2.5 py-1.5">
              <p className="text-[13px] font-medium text-[#5F5F5F]">{d.toLocaleDateString("en-NG", { weekday: "short" })}</p>
              <p className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1 text-[17px] font-semibold ${today ? "bg-[#0E0E0E] text-[#FFD701]" : ""}`} style={{ fontFamily: "var(--font-display)" }}>{d.getDate()}</p>
            </div>
          );
        })}
      </div></div>
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        <div className="relative grid" style={{ gridTemplateColumns: "50px repeat(7, minmax(0,1fr))", height: (LAST_HOUR - FIRST_HOUR + 1) * ROW }}>
          <div>
            {Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => (
              <div key={i} className="pr-2 pt-0.5 text-right text-[12.5px] text-[#858585]" style={{ height: ROW }}>
                {(() => { const h = FIRST_HOUR + i; return h === 12 ? "12 pm" : h > 12 ? `${h - 12} pm` : `${h} am`; })()}
              </div>
            ))}
          </div>
          {days.map((day, di) => {
            const dayPosts = posts.filter((p) => sameDay(new Date(p.scheduledAt), day)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
            // Posts that start within the same hour sit side by side.
            const lanes = new Map<string, { lane: number; of: number }>();
            const byHour = new Map<number, Post[]>();
            for (const p of dayPosts) {
              const hr = new Date(p.scheduledAt).getHours();
              byHour.set(hr, [...(byHour.get(hr) ?? []), p]);
            }
            for (const list of byHour.values()) list.forEach((p, i) => lanes.set(p.id, { lane: i, of: list.length }));
            const past = day.getTime() + 86_400_000 < now.getTime();
            return (
              <div
                key={day.toISOString()}
                className={`relative border-l border-[#E6E6E6] ${dragOver === di ? "bg-[#FFFBE6]" : past ? "bg-[#FBFBFB]" : ""}`}
                style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${ROW - 1}px, #F0F0F0 ${ROW - 1}px ${ROW}px)` }}
                onMouseMove={(e) => { if ((e.target as HTMLElement) === e.currentTarget) setHover({ day: di, minutes: minutesAt(e) }); }}
                onMouseLeave={() => setHover(null)}
                onClick={(e) => { if ((e.target as HTMLElement) === e.currentTarget || (e.target as HTMLElement).dataset.slot) { const t = at(day, minutesAt(e)); if (t.getTime() > now.getTime()) h.onCreate(t); } }}
                onDragOver={(e) => { e.preventDefault(); setDragOver(di); }}
                onDragLeave={() => setDragOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(null);
                  const target = dropTarget(e);
                  if (!target) return;
                  const t = at(day, minutesAt(e));
                  if (t.getTime() < now.getTime()) return;
                  if (target.kind === "draft") h.onDropDraft(target.id, t);
                  else { const p = byId.get(target.id); if (p) h.onMove(p, t); }
                }}
              >
                {best.filter((s) => s.weekday === day.getDay() && s.hour >= FIRST_HOUR && s.hour <= LAST_HOUR).map((s) => (
                  <div key={s.hour} data-slot="1" className="absolute inset-x-[3px] rounded-[10px] border border-dashed border-[#E8CF55]" style={{ top: (s.hour - FIRST_HOUR) * ROW + 2, height: ROW - 4, background: "repeating-linear-gradient(135deg,#FFF9DA 0 6px,#FFF3B8 6px 12px)" }}>
                    <span data-slot="1" className="absolute left-1.5 top-1 text-[12px] font-bold text-[#7A6300]">★ Best time</span>
                  </div>
                ))}
                {hover?.day === di && at(day, hover.minutes).getTime() > now.getTime() && (
                  <div data-slot="1" className="pointer-events-none absolute inset-x-[3px] flex items-center justify-center rounded-[10px] border-[1.5px] border-dashed border-[#0E0E0E] bg-white/85 text-[12px] font-bold" style={{ top: ((hover.minutes - FIRST_HOUR * 60) / 60) * ROW + 2, height: ROW / 2 + 12 }}>
                    + Post at {timeLabel(at(day, hover.minutes))}
                  </div>
                )}
                {dayPosts.map((p) => {
                  const t = new Date(p.scheduledAt);
                  const top = Math.max(0, ((t.getHours() * 60 + t.getMinutes() - FIRST_HOUR * 60) / 60) * ROW) + 2;
                  const lane = lanes.get(p.id) ?? { lane: 0, of: 1 };
                  return (
                    <div key={p.id} className="absolute z-[2] @container" style={{ top, left: `calc(${(lane.lane / lane.of) * 100}% + 3px)`, width: `calc(${100 / lane.of}% - 6px)` }}>
                      <Card post={p} channelOf={channelOf} onOpen={h.onOpen} compact={lane.of > 2} who={whoOf?.(p)} />
                    </div>
                  );
                })}
                {sameDay(day, now) && now.getHours() >= FIRST_HOUR && now.getHours() <= LAST_HOUR && (
                  <div className="pointer-events-none absolute inset-x-0 z-[1] h-[2px]" style={{ top: ((now.getHours() * 60 + now.getMinutes() - FIRST_HOUR * 60) / 60) * ROW, background: BLACK }}>
                    <span className="absolute -left-[5px] -top-[4px] h-[10px] w-[10px] rounded-full border-2 border-[#0E0E0E] bg-[#FFD701]" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function MonthView({ month, posts, whoOf, ...h }: Handlers & { whoOf?: (p: Post) => string; month: Date; posts: Post[]; channelOf: Map<string, Channel> }) {
  const now = useNow();
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  // Only the weeks this month touches, so no row of next month takes up room.
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const byId = new Map(posts.map((p) => [p.id, p]));
  const [over, setOver] = useState<number | null>(null);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px] border border-[#E6E6E6] bg-white">
      <div className="grid grid-cols-7 overflow-hidden border-b border-[#E6E6E6] [scrollbar-gutter:stable]">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <p key={d} className="px-3 py-2 text-[12px] font-semibold text-[#5F5F5F]">{d}</p>)}
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-[minmax(112px,1fr)] grid-cols-7 overflow-y-auto [scrollbar-gutter:stable]">
        {cells.map((d, i) => {
          const list = posts.filter((p) => sameDay(new Date(p.scheduledAt), d)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
          const inMonth = d.getMonth() === month.getMonth();
          const today = sameDay(d, now);
          return (
            <div
              key={i}
              className={`group relative flex min-h-0 flex-col gap-1 overflow-hidden border-b border-l border-[#EEEEEE] p-1.5 ${inMonth ? "" : "bg-[#FAFAFA]"} ${over === i ? "bg-[#FFFBE6]" : ""}`}
              onClick={() => { const t = new Date(d); t.setHours(10, 0, 0, 0); if (t.getTime() > now.getTime()) h.onCreate(t); }}
              onDragOver={(e) => { e.preventDefault(); setOver(i); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const target = dropTarget(e);
                if (!target) return;
                if (target.kind === "draft") { const t = new Date(d); t.setHours(10, 0, 0, 0); if (t > now) h.onDropDraft(target.id, t); return; }
                const p = byId.get(target.id);
                if (!p) return;
                const old = new Date(p.scheduledAt);
                const t = new Date(d);
                t.setHours(old.getHours(), old.getMinutes(), 0, 0);
                if (t > now) h.onMove(p, t);
              }}
            >
              <span className={`text-[12px] font-semibold ${inMonth ? "" : "text-[#A8A8A8]"} ${today ? "inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#0E0E0E] text-[#FFD701]" : ""}`}>{d.getDate()}</span>
              {list.slice(0, list.length > 3 ? 2 : 3).map((p) => <MonthPost key={p.id} post={p} onOpen={h.onOpen} who={whoOf?.(p)} />)}
              {list.length > 3 && <span className="px-1.5 text-[12px] font-medium text-[#5F5F5F]">{list.length - 2} more</span>}
              {!list.length && inMonth && d > now && <span className="pointer-events-none mt-auto hidden text-center text-[12.5px] font-bold text-[#5F5F5F] group-hover:block">+ Add post</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Phones: a week strip of days with a timeline for the chosen day. Swipe sideways to change day. */
export function PhoneDay({ day, onDay, posts, channelOf, best, onOpen, onCreate }: Pick<Handlers, "onOpen" | "onCreate"> & { day: Date; onDay: (d: Date) => void; posts: Post[]; channelOf: Map<string, Channel>; best: BestSlot[] }) {
  const now = useNow();
  const weekStart = useMemo(() => {
    const x = new Date(day);
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }, [day]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const list = posts.filter((p) => sameDay(new Date(p.scheduledAt), day)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const touch = useRef<{ x: number; y: number } | null>(null);

  // Best-time openings on this day that nothing is planned near yet.
  const openings = best
    .filter((b) => b.weekday === day.getDay())
    .map((b) => { const t = new Date(day); t.setHours(b.hour, 0, 0, 0); return t; })
    .filter((t) => t.getTime() > now.getTime() + 15 * 60_000 && !list.some((p) => Math.abs(new Date(p.scheduledAt).getTime() - t.getTime()) < 90 * 60_000));
  const rows: Array<{ at: Date; post?: Post }> = [...list.map((p) => ({ at: new Date(p.scheduledAt), post: p })), ...openings.map((at) => ({ at }))].sort((a, b) => a.at.getTime() - b.at.getTime());
  const future = day.getTime() + 86_400_000 > now.getTime();
  const nextHour = () => { const t = new Date(day); t.setHours(sameDay(day, now) ? Math.min(now.getHours() + 1, 23) : 10, 0, 0, 0); return t; };

  return (
    <div
      className="flex flex-col"
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x;
        const dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) onDay(addDays(day, dx < 0 ? 1 : -1));
      }}
    >
      <div className="sticky top-0 z-10 -mx-4 bg-[#F5F5F5]/95 px-4 pb-3 pt-1 backdrop-blur">
        <div className="grid grid-cols-7 gap-1" role="tablist" aria-label="Days of the week">
          {days.map((d) => {
            const on = sameDay(d, day);
            const today = sameDay(d, now);
            const dayPosts = posts.filter((p) => sameDay(new Date(p.scheduledAt), d));
            return (
              <button
                key={d.toISOString()}
                type="button"
                role="tab"
                aria-selected={on}
                aria-label={`${d.toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" })}, ${dayPosts.length} posts`}
                onClick={() => onDay(d)}
                className={`flex flex-col items-center gap-1 rounded-2xl py-2 transition active:scale-95 ${on ? "bg-[#0E0E0E] text-white shadow-[0_8px_18px_-8px_#0009]" : ""}`}
              >
                <span className={`text-[12.5px] font-semibold ${on ? "text-white/70" : "text-[#5F5F5F]"}`}>{d.toLocaleDateString("en-NG", { weekday: "short" }).slice(0, 3)}</span>
                <span className={`text-[17px] font-semibold leading-none ${on ? "text-[#FFD701]" : today ? "text-[#0E0E0E] underline decoration-[#FFD701] decoration-[3px] underline-offset-4" : ""}`} style={{ fontFamily: "var(--font-display)" }}>{d.getDate()}</span>
                <span className="flex h-1.5 gap-[3px]">
                  {dayPosts.slice(0, 3).map((p) => <i key={p.id} className="h-1.5 w-1.5 rounded-full" style={{ background: on && p.status === "SCHEDULED" ? "#FFD701" : STATUS_BAR[p.status] ?? "#999" }} />)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
            {sameDay(day, now) ? "Today" : sameDay(day, addDays(now, 1)) ? "Tomorrow" : day.toLocaleDateString("en-NG", { weekday: "long" })}
          </h2>
          <p className="text-[12.5px] text-[#5F5F5F]">{day.toLocaleDateString("en-NG", { day: "numeric", month: "long" })} · {list.length ? `${list.length} post${list.length > 1 ? "s" : ""}` : "nothing planned"}</p>
        </div>
        {future && <button type="button" onClick={() => onCreate(nextHour())} className="h-10 rounded-full bg-white px-4 text-[13px] font-bold shadow-[0_1px_2px_#0000001a] ring-1 ring-[#E6E6E6] active:scale-95">+ Add</button>}
      </div>

      {rows.length ? (
        <ol className="relative flex flex-col gap-2.5 pl-[62px]">
          <span aria-hidden className="absolute bottom-3 left-[52px] top-3 w-px bg-[#DDD9CE]" />
          {rows.map((r, i) => {
            const past = r.at.getTime() < now.getTime();
            return (
              <li key={r.post?.id ?? `open-${i}`} className="relative">
                <span className={`absolute -left-[62px] top-3 w-[44px] text-right text-[12.5px] font-bold leading-tight ${past ? "text-[#858585]" : ""}`}>{timeLabel(r.at).replace(/\s?(am|pm)$/i, "")}<span className="block text-[12.5px] font-semibold text-[#858585]">{r.at.getHours() < 12 ? "am" : "pm"}</span></span>
                <span aria-hidden className="absolute -left-[13.5px] top-[17px] h-[9px] w-[9px] rounded-full ring-[3px] ring-[#F5F5F5]" style={{ background: r.post ? STATUS_BAR[r.post.status] ?? "#999" : "#FFD701" }} />
                {r.post ? (
                  <PhoneCard post={r.post} channelOf={channelOf} onOpen={onOpen} />
                ) : (
                  <button type="button" onClick={() => onCreate(r.at)} className="flex w-full items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-[#E6CF5A] bg-[#FFFBE6] px-3.5 py-3 text-left active:scale-[0.99]">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFD701] text-[17px] text-[#0E0E0E]">★</span>
                    <span className="min-w-0 flex-1"><b className="block text-[13.5px]">Best time to post</b><span className="text-[12px] text-[#7A6300]">This client&apos;s audience is most active now. Tap to plan a post.</span></span>
                    <span className="text-[20px] text-[#7A6300]">+</span>
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="flex flex-col items-center rounded-3xl border border-[#E6E6E6] bg-white px-6 py-10 text-center">
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5F5F5] text-[24px]">🗓️</span>
          <b className="text-[15px]" style={{ fontFamily: "var(--font-display)" }}>{future ? "A free day" : "Nothing went out this day"}</b>
          <p className="mt-1 max-w-[250px] text-[12.5px] leading-relaxed text-[#5F5F5F]">{future ? "Plan something so the client keeps showing up for their audience." : "Swipe or tap another day to see its posts."}</p>
          {future && <button type="button" onClick={() => onCreate(nextHour())} className="mt-4 h-11 rounded-xl bg-[#0E0E0E] px-5 text-[13.5px] font-bold text-white active:scale-95">Plan a post</button>}
        </div>
      )}
    </div>
  );
}

/** A post on the phone timeline: a big, easy-to-tap card. */
function PhoneCard({ post, channelOf, onOpen }: { post: Post; channelOf: Map<string, Channel>; onOpen: (p: Post) => void }) {
  const s = STATUS[post.status] ?? STATUS.SCHEDULED;
  return (
    <button type="button" onClick={() => onOpen(post)} className={`flex w-full items-center gap-3 rounded-2xl p-2.5 pr-3 text-left transition active:scale-[0.99] ${post.status === "DRAFT" ? "border-[1.5px] border-dashed border-[#C9C5BA] bg-[#FAFAFA]" : "bg-white shadow-[0_1px_2px_#0000000f,0_6px_16px_-10px_#0000004d] ring-1 ring-[#EAEAEA]"} ${post.status === "FAILED" ? "ring-[#F3C2BC]" : ""}`}>
      <span className="relative">
        <PostThumb post={post} size={58} />
        {post.mediaKind === "REEL" && postThumb(post) && <span className="absolute bottom-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white"><svg width="7" height="7" viewBox="0 0 24 24"><path fill="currentColor" d="M6 4v16l14-8z" /></svg></span>}
        {post.mediaAssetIds.length > 1 && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[12px] font-bold text-white">1/{post.mediaAssetIds.length}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug">{firstLine(post.caption)}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className="flex items-center gap-1">{postPlatforms(post, channelOf).map((pl) => <PlatformIcon key={pl} id={pl} size={14} />)}</span>
          <span className="flex items-center gap-1 text-[#5F5F5F]"><PostMarks post={post} size={12} /></span>
          {post.status === "PUBLISHED" && post.results && (post.results.reach != null || post.results.views != null)
            ? <span className="ml-auto text-[12.5px] font-bold text-[#1F7A3A]">{shortNumber(post.results.reach ?? post.results.views ?? 0)} reach · {shortNumber((post.results.likes ?? 0) + (post.results.comments ?? 0) + (post.results.saves ?? 0) + (post.results.shares ?? 0))} engaged</span>
            : <span className="ml-auto rounded-full px-2 py-0.5 text-[12.5px] font-bold" style={{ background: s.bg, color: s.color }}>{post.status === "DRAFT" && post.planId ? "Planned" : s.label}</span>}
        </span>
      </span>
    </button>
  );
}

/** Phones: the month as dots; tapping a day opens it. */
export function PhoneMonth({ month, posts, selected, onPick }: { month: Date; posts: Post[]; selected: Date; onPick: (d: Date) => void }) {
  const now = useNow();
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return (
    <div className="rounded-3xl bg-white p-3 ring-1 ring-[#E6E6E6]">
      <div className="mb-1 grid grid-cols-7 text-center text-[12.5px] font-semibold text-[#5F5F5F]">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-y-1">
        {cells.map((d) => {
          const list = posts.filter((p) => sameDay(new Date(p.scheduledAt), d));
          const inMonth = d.getMonth() === month.getMonth();
          const on = sameDay(d, selected);
          const today = sameDay(d, now);
          return (
            <button key={d.toISOString()} type="button" onClick={() => onPick(d)} aria-label={`${d.toDateString()}, ${list.length} posts`} className={`mx-auto flex h-12 w-11 flex-col items-center justify-center gap-1 rounded-xl text-[14px] font-semibold active:scale-95 ${on ? "bg-[#0E0E0E] text-[#FFD701]" : today ? "bg-[#FFF6C2]" : ""} ${inMonth ? "" : "text-[#C4C1B8]"}`}>
              {d.getDate()}
              <span className="flex h-1.5 gap-[2px]">{list.slice(0, 3).map((p) => <i key={p.id} className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_BAR[p.status] ?? "#999" }} />)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
