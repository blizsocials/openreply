"use client";

import { PlatformIcon } from "@/components/platform-icon";
import type { SchedulePlatform } from "@/lib/schedule/media-fit";

/**
 * Blizsocials Schedule: how the post will look on each platform. Only the tab
 * in view is drawn, and video previews do not autoplay until hovered.
 */

export type PreviewMedia = {
  images: string[];
  video: string | null;
  cover: string | null;
  vertical: boolean;
};

export type PreviewProps = {
  platform: SchedulePlatform;
  name: string;
  handle?: string | null;
  caption: string;
  media: PreviewMedia;
  youtubeTitle?: string;
  youtubePrivacy?: string;
  isShort?: boolean;
  format?: "POST" | "STORY";
  pinTitle?: string;
  pinLink?: string;
  firstComment?: string;
};

function Avatar({ name, size = 30, ring }: { name: string; size?: number; ring?: string }) {
  const initials = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "B";
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-[#FFD701] font-bold text-[#0E0E0E]" style={{ width: size, height: size, fontSize: size / 2.9, fontFamily: "var(--font-display)", boxShadow: ring ? `0 0 0 2px #fff, 0 0 0 3.5px ${ring}` : undefined }}>
      {initials}
    </span>
  );
}

function Media({ media, fit = "contain", className = "", rounded = "" }: { media: PreviewMedia; fit?: "contain" | "cover"; className?: string; rounded?: string }) {
  if (media.video) {
    return (
      <video
        src={media.video}
        poster={media.cover ?? undefined}
        muted
        loop
        playsInline
        preload="metadata"
        onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
        onMouseLeave={(e) => e.currentTarget.pause()}
        className={`h-full w-full bg-black ${fit === "cover" ? "object-cover" : "object-contain"} ${className} ${rounded}`}
      />
    );
  }
  if (media.images[0]) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={media.images[0]} alt="" className={`h-full w-full object-cover ${className} ${rounded}`} />;
  }
  return null;
}

function Dots({ n }: { n: number }) {
  if (n < 2) return null;
  return (
    <span className="flex justify-center gap-1 py-1.5">
      {Array.from({ length: Math.min(n, 10) }, (_, i) => <i key={i} className="h-1.5 w-1.5 rounded-full" style={{ background: i ? "#C9C6BD" : "#3897F0" }} />)}
    </span>
  );
}

function Caption({ text, lines = 3, name }: { text: string; lines?: number; name?: string }) {
  return (
    <p className="whitespace-pre-line text-[12.5px] leading-[1.45]" style={{ display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
      {name && <b>{name} </b>}
      {text || <span className="text-[#9A988F]">Your caption appears here.</span>}
    </p>
  );
}

function Phone({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[270px] rounded-[30px] bg-[#0E0E0E] p-2">
      <div className="relative aspect-[9/16] overflow-hidden rounded-[23px] bg-black">{children}</div>
    </div>
  );
}

export function Preview(p: PreviewProps) {
  const { media } = p;
  const hasMedia = !!(media.video || media.images.length);
  const handle = p.handle || p.name;

  if (p.format === "STORY" && (p.platform === "instagram" || p.platform === "facebook")) {
    return (
      <Phone>
        {hasMedia ? <Media media={media} fit="cover" /> : <span className="flex h-full items-center justify-center text-[12px] text-white/60">Add an image or a video</span>}
        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/50 to-transparent p-2.5 pb-8">
          <span className="flex gap-1"><i className="h-[2.5px] flex-1 rounded-full bg-white" /></span>
          <span className="mt-2 flex items-center gap-2 text-[12px] font-semibold text-white"><Avatar name={p.name} size={26} ring={p.platform === "instagram" ? "#E1306C" : "#1877F2"} />{handle}<span className="font-normal text-white/70">now</span></span>
        </div>
        <div className="absolute inset-x-3 bottom-3 flex items-center gap-2">
          <span className="flex-1 rounded-full border border-white/60 px-3 py-2 text-[11.5px] text-white/80">Send message</span>
          <span className="text-[16px] text-white">♡</span>
        </div>
      </Phone>
    );
  }
  if (p.platform === "pinterest") {
    const host = (() => { try { return p.pinLink ? new URL(p.pinLink).hostname.replace(/^www\./, "") : ""; } catch { return ""; } })();
    return (
      <div className="mx-auto w-full max-w-[260px]">
        <div className="relative overflow-hidden rounded-[22px] bg-[#EDEAE2]" style={{ aspectRatio: media.video ? "9/16" : "2/3" }}>
          {hasMedia ? <Media media={media} fit="cover" /> : <span className="flex h-full items-center justify-center text-[12px] text-[#9A988F]">Add an image or a video</span>}
          <span className="absolute right-2.5 top-2.5 rounded-full bg-[#E60023] px-3.5 py-2 text-[12px] font-bold text-white">Save</span>
          {media.images.length > 1 && <span className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 gap-1">{media.images.slice(0, 5).map((_, i) => <i key={i} className={`h-1.5 w-1.5 rounded-full ${i ? "bg-white/60" : "bg-white"}`} />)}</span>}
          {host && <span className="absolute bottom-2.5 left-2.5 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold">↗ {host}</span>}
        </div>
        <p className="mt-2 line-clamp-2 px-1 text-[13px] font-semibold leading-snug">{p.pinTitle || <span className="text-[#9A988F]">Add a title so people find it in search</span>}</p>
        <p className="mt-0.5 line-clamp-2 px-1 text-[11.5px] text-[#6B6A66]">{p.caption}</p>
        <span className="mt-1.5 flex items-center gap-1.5 px-1 text-[11.5px] font-semibold"><Avatar name={p.name} size={20} />{handle}</span>
      </div>
    );
  }

  if (p.platform === "instagram" && media.video) {
    return (
      <Phone>
        <Media media={media} />
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 p-3 text-[12px] font-semibold text-white"><span>Reels</span></div>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10 text-white">
          <span className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold"><Avatar name={p.name} size={24} />{handle}</span>
          <p className="line-clamp-2 text-[11.5px] leading-snug text-white/90">{p.caption}</p>
        </div>
      </Phone>
    );
  }
  if (p.platform === "instagram") {
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E4E1D8] bg-white">
        <div className="flex items-center gap-2 px-3 py-2.5 text-[12.5px] font-semibold"><Avatar name={p.name} size={28} ring="#E1306C" />{handle}</div>
        <div className="aspect-[4/5] bg-[#F1EFE8]">{hasMedia ? <Media media={media} fit="cover" /> : <span className="flex h-full items-center justify-center text-[12px] text-[#9A988F]">Add an image</span>}</div>
        <Dots n={media.images.length} />
        <div className="px-3 pb-3 pt-1">
          <Caption text={p.caption} name={handle} />
          {p.firstComment?.trim() && <p className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-[#6B6A66]"><b className="text-[#0E0E0E]">{handle}</b> {p.firstComment}</p>}
        </div>
      </div>
    );
  }
  if (p.platform === "tiktok") {
    return (
      <Phone>
        <Media media={media} />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 flex-col items-center gap-4 text-white">
          <Avatar name={p.name} size={34} />
          {["♥", "💬", "↪"].map((x) => <span key={x} className="text-[18px] drop-shadow">{x}</span>)}
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pr-12 pt-10 text-white">
          <b className="text-[12.5px]">@{handle}</b>
          <p className="mt-1 line-clamp-3 text-[11.5px] leading-snug text-white/90">{p.caption}</p>
        </div>
      </Phone>
    );
  }
  if (p.platform === "youtube") {
    if (p.isShort) {
      return (
        <Phone>
          <Media media={media} />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10 text-white">
            <span className="mb-1 flex items-center gap-2 text-[12px] font-semibold"><Avatar name={p.name} size={24} />@{handle}</span>
            <p className="line-clamp-2 text-[12px] font-semibold">{p.youtubeTitle || p.caption.split("\n")[0]}</p>
          </div>
          <span className="absolute left-3 top-3 rounded bg-white/15 px-1.5 py-0.5 text-[10.5px] font-bold text-white">Shorts</span>
        </Phone>
      );
    }
    return (
      <div className="overflow-hidden rounded-2xl bg-[#0F0F0F] text-white">
        <div className="relative aspect-video bg-black">
          <Media media={media} />
          {!media.video && <span className="absolute inset-0 flex items-center justify-center text-[12px] text-white/60">Add a video</span>}
        </div>
        <div className="p-3">
          <p className="line-clamp-2 text-[14px] font-semibold leading-snug" style={{ fontFamily: "var(--font-display)" }}>{p.youtubeTitle || p.caption.split("\n").find((l) => l.trim()) || "Video title"}</p>
          <div className="mt-2 flex items-center gap-2 text-[12px] text-white/70">
            <Avatar name={p.name} size={26} />{p.name}
            <span className="ml-auto rounded-md bg-white/10 px-2 py-0.5 text-[10.5px] text-white/80">{p.youtubePrivacy === "unlisted" ? "🔗 Unlisted" : p.youtubePrivacy === "private" ? "🔒 Private" : "🌍 Public"}</span>
          </div>
        </div>
      </div>
    );
  }
  if (p.platform === "linkedin" || p.platform === "facebook") {
    const li = p.platform === "linkedin";
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E4E1D8] bg-white">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <Avatar name={p.name} size={36} />
          <span className="text-[12.5px] leading-tight"><b>{p.name}</b><span className="block text-[11px] text-[#6B6A66]">{li ? "Company Page · Now · 🌐" : "Just now · 🌐"}</span></span>
        </div>
        <div className="px-3 pb-2.5"><Caption text={p.caption} lines={li ? 3 : 4} /></div>
        {hasMedia && <div className="aspect-[1.91/1] bg-black"><Media media={media} fit={media.video ? "contain" : "cover"} /></div>}
        <div className="flex justify-around border-t border-[#EEEBE3] py-2 text-[11.5px] font-semibold text-[#6B6A66]">{(li ? ["Like", "Comment", "Repost", "Send"] : ["Like", "Comment", "Share"]).map((x) => <span key={x}>{x}</span>)}</div>
      </div>
    );
  }
  if (p.platform === "threads") {
    return (
      <div className="rounded-2xl border border-[#E4E1D8] bg-white p-3">
        <div className="flex gap-2.5">
          <Avatar name={p.name} size={34} />
          <div className="min-w-0 flex-1">
            <b className="text-[12.5px]">{handle}</b>
            <div className="mt-0.5"><Caption text={p.caption.slice(0, 500)} lines={8} /></div>
            {hasMedia && <div className="mt-2 aspect-[4/5] max-w-[220px] overflow-hidden rounded-xl bg-black"><Media media={media} fit="cover" /></div>}
            <div className="mt-2 flex gap-4 text-[14px] text-[#6B6A66]"><span>♡</span><span>💬</span><span>⟲</span><span>↗</span></div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-[#DDE8F3] p-3">
      <div className="max-w-[85%] overflow-hidden rounded-2xl bg-white shadow-sm">
        {hasMedia && <div className="aspect-[4/3] bg-black"><Media media={media} fit="cover" /></div>}
        <div className="p-2.5"><b className="text-[12px] text-[#2A7FD4]">{p.name}</b><Caption text={p.caption} lines={6} /></div>
      </div>
    </div>
  );
}

export function PlatformTab({ platform, label, state, active, onClick }: { platform: SchedulePlatform; label: string; state: "ok" | "warn" | "block" | "todo"; active: boolean; onClick: () => void }) {
  const badge = state === "ok" ? { t: "✓", bg: "#E7F5EA", c: "#1F7A3A" } : state === "warn" ? { t: "!", bg: "#FFF1D6", c: "#9A5B05" } : state === "todo" ? { t: "1", bg: "#FFF1D6", c: "#9A5B05" } : { t: "✕", bg: "#FDECEA", c: "#B42318" };
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-semibold transition ${active ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#E4E1D8] bg-white hover:border-[#BDB9AE]"}`}
    >
      <PlatformIcon id={platform} size={14} color={active && (platform === "tiktok" || platform === "threads") ? "#fff" : undefined} />
      {label}
      <i className="rounded-full px-1.5 text-[10px] font-extrabold not-italic" style={{ background: badge.bg, color: badge.c }}>{badge.t}</i>
    </button>
  );
}
