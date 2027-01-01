"use client";

import { useEffect, useState } from "react";
import { timeLabel, type Account, type Post } from "./types";

/**
 * Blizsocials Schedule: the client's Instagram grid as it will look. Upcoming
 * posts sit on top in the order they will appear, above what is already live.
 * Tap one post, then another, to swap their times (or drag on a computer).
 */

type Live = { id: string; media_url?: string; thumbnail_url?: string; permalink?: string; caption?: string; media_type?: string };

export default function FeedGrid({ account, posts, onSwapped, onOpen, portalFeed, onPortalFeed }: { account: Account | null; posts: Post[]; onSwapped: () => void; onOpen: (p: Post) => void; portalFeed: boolean; onPortalFeed: (on: boolean) => void }) {
  const [liveFor, setLiveFor] = useState<{ id: string; list: Live[] } | null>(null);
  const live = account && liveFor?.id === account.id ? liveFor.list : null;
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    let alive = true;
    const id = account.id;
    fetch(`/api/instagram/posts?instagramAccountId=${id}&limit=15`)
      .then((r) => r.json())
      .then((p) => alive && setLiveFor({ id, list: p.success ? p.data : [] }))
      .catch(() => alive && setLiveFor({ id, list: [] }));
    return () => { alive = false; };
  }, [account]);

  if (!account) {
    return <p className="rounded-3xl bg-white p-8 text-center text-[13.5px] text-[#5F5F5F] ring-1 ring-[#E6E6E6]">The feed planner shows an Instagram grid. This client has no Instagram account connected.</p>;
  }

  const upcoming = posts
    .filter((p) => p.instagramAccountId === account.id && p.status === "SCHEDULED" && (p.platforms ?? []).includes("instagram"))
    .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));

  async function swap(aId: string, bId: string) {
    const a = upcoming.find((p) => p.id === aId);
    const b = upcoming.find((p) => p.id === bId);
    setPicked(null);
    if (!a || !b || a.id === b.id) return;
    setSaving(true);
    try {
      const res = await Promise.all([
        fetch(`/api/scheduled-posts/${a.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduledAt: b.scheduledAt }) }),
        fetch(`/api/scheduled-posts/${b.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduledAt: a.scheduledAt }) }),
      ]);
      setNote(res.every((r) => r.ok) ? "Swapped. The grid now shows the new order." : "One of the posts could not be moved. Refresh and try again.");
    } finally {
      setSaving(false);
      onSwapped();
      setTimeout(() => setNote(null), 3500);
    }
  }

  const thumb = (p: Post) => {
    const id = p.coverAssetId ?? p.mediaAssetIds[0];
    return id ? `/api/media/${id}` : null;
  };

  return (
    <div className="mx-auto grid w-full max-w-[1000px] gap-6 lg:grid-cols-[minmax(0,440px)_1fr] lg:items-start">
      <div className="overflow-hidden rounded-[28px] bg-white ring-1 ring-[#E6E6E6]">
        <div className="flex items-center gap-4 px-5 pb-4 pt-5">
          {account.profilePictureUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={account.profilePictureUrl} alt="" className="h-16 w-16 rounded-full object-cover ring-2 ring-[#E1306C] ring-offset-2" />
          ) : (
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FFD701] text-[20px] font-bold ring-2 ring-[#E1306C] ring-offset-2" style={{ fontFamily: "var(--font-display)" }}>{account.username.slice(0, 2).toUpperCase()}</span>
          )}
          <div className="min-w-0">
            <b className="block truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>{account.username}</b>
            <span className="text-[12.5px] text-[#5F5F5F]">{upcoming.length} coming up{live ? ` · ${live.length} recent live` : ""}</span>
          </div>
        </div>
        <div className={`border-t border-[#EEEEEE] px-4 py-2 text-[12px] font-semibold ${picked ? "bg-[#FFF6C2] text-[#5C4600]" : "text-[#5F5F5F]"}`} aria-live="polite">
          {saving ? "Saving the new order…" : note ?? (picked ? "Now tap the post to swap it with. Tap it again to cancel." : upcoming.length > 1 ? "Tap a coming post, then another, to swap their times." : "Upcoming Instagram posts appear here first.")}
        </div>
        <div className="grid grid-cols-3 gap-[2px] bg-white">
          {upcoming.map((p) => {
            const src = thumb(p);
            const on = picked === p.id;
            return (
              <button
                key={p.id}
                type="button"
                draggable
                onDragStart={(e) => { e.dataTransfer.setData("text/plain", p.id); setPicked(p.id); }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); void swap(e.dataTransfer.getData("text/plain"), p.id); }}
                onClick={() => (picked ? (picked === p.id ? setPicked(null) : void swap(picked, p.id)) : setPicked(p.id))}
                onDoubleClick={() => onOpen(p)}
                aria-pressed={on}
                aria-label={`Post on ${new Date(p.scheduledAt).toLocaleString("en-NG")}`}
                className={`relative aspect-[4/5] overflow-hidden bg-[#EDEAE2] outline-none transition ${on ? "z-10 scale-[0.94] rounded-lg ring-[3px] ring-[#FFD701]" : picked ? "opacity-90" : ""}`}
              >
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt="" draggable={false} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-[#0E0E0E] p-2 text-center text-[12px] font-semibold leading-snug text-white/80">{p.caption.slice(0, 60) || "Video"}</span>
                )}
                <span className="absolute inset-x-1 top-1 flex items-center justify-between">
                  <span className="rounded-md bg-[#0E0E0E]/85 px-1.5 py-0.5 text-[12.5px] font-bold text-[#FFD701]">{new Date(p.scheduledAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                  {p.mediaKind === "REEL" && <span className="rounded-md bg-black/60 px-1 text-[12.5px] text-white">▶</span>}
                  {p.mediaAssetIds.length > 1 && <span className="rounded-md bg-black/60 px-1 text-[12.5px] text-white">❐</span>}
                </span>
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-4 text-left text-[12.5px] font-semibold text-white">{timeLabel(new Date(p.scheduledAt))}</span>
              </button>
            );
          })}
          {live === null && Array.from({ length: 6 }, (_, i) => <span key={i} className="aspect-[4/5] animate-pulse bg-[#EDEAE2]" />)}
          {live?.map((m) => (
            <a key={m.id} href={m.permalink} target="_blank" rel="noopener noreferrer" className="relative aspect-[4/5] overflow-hidden bg-[#EDEAE2]" title={m.caption ?? ""}>
              {(m.thumbnail_url || m.media_url) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.thumbnail_url || m.media_url} alt="" loading="lazy" className="h-full w-full object-cover" />
              )}
              <span className="absolute left-1 top-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[12.5px] font-semibold">Live</span>
            </a>
          ))}
        </div>
      </div>
      <aside className="order-first flex flex-col gap-3 lg:order-none">
        <label className="flex cursor-pointer items-center gap-3 rounded-3xl bg-white p-4 ring-1 ring-[#E6E6E6] lg:p-5">
          <span className="min-w-0 flex-1">
            <b className="block text-[14px]" style={{ fontFamily: "var(--font-display)" }}>Show this feed to the client</b>
            <span className="mt-0.5 block text-[12.5px] leading-relaxed text-[#5F5F5F]">For clients who care about their grid. Their portal gets a Your feed tab where they see this view and can approve each coming post.</span>
          </span>
          <input type="checkbox" checked={portalFeed} onChange={(e) => onPortalFeed(e.target.checked)} className="peer sr-only" />
          <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition ${portalFeed ? "bg-[#0E0E0E]" : "bg-[#D2D2D2]"} peer-focus-visible:ring-2 peer-focus-visible:ring-[#FFD701]`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full transition-all ${portalFeed ? "left-6 bg-[#FFD701]" : "left-1 bg-white"}`} />
          </span>
        </label>
      </aside>
      <aside className="hidden flex-col gap-3 lg:col-start-2 lg:flex">
        <div className="rounded-3xl bg-white p-5 ring-1 ring-[#E6E6E6]">
          <h3 className="text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>How the grid reads</h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#5F5F5F]">Posts at the top left go out last, so that is where they will sit on the profile. Click one post and then another to swap when they go out, or drag one onto the other. Double-click a post to open it. Published posts are locked because Instagram cannot reorder them.</p>
        </div>
        {upcoming.length === 0 && <p className="rounded-3xl bg-[#FFFBE6] p-5 text-[13px] leading-relaxed ring-1 ring-[#F0DC7A]">Nothing is scheduled to Instagram for {account.username} yet. Plan a few posts and they will appear here in order.</p>}
      </aside>
    </div>
  );
}
