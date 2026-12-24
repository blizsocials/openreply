"use client";

import { useState } from "react";

/**
 * Client portal: the Instagram grid as it will look, for clients the team
 * chose to show it to. Coming posts (with their covers) sit above what is
 * already live, in the order they will appear. Tap a coming post to see it
 * and approve it or ask for a change.
 */

type FeedPost = { id: string; caption: string; when: string | Date; status: string; kind: string; media: string[]; cover: string | null; carousel: boolean; story: boolean; platforms: string[]; approval: { status: string; note: string } | null; tileId?: string | null; coverOptions?: Array<{ id: string; url: string }>; coverByClient?: boolean };

/** Crops a photo to the tile shape (4:5 posts, 9:16 video covers) and makes it a JPEG. */
async function cropToJpeg(file: File, tall: boolean): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const w = 1080, h = tall ? 1920 : 1350;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the photo");
  const target = w / h, source = bitmap.width / bitmap.height;
  let sw = bitmap.width, sh = bitmap.height;
  if (source > target) sw = Math.round(bitmap.height * target); else sh = Math.round(bitmap.width / target);
  ctx.drawImage(bitmap, Math.round((bitmap.width - sw) / 2), Math.round((bitmap.height - sh) / 2), sw, sh, 0, 0, w, h);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not convert the photo"))), "image/jpeg", 0.9));
}
type Live = { id: string; image: string | null; permalink: string | null; video: boolean };

const LINE = "#E8E6DF";
const YELLOW = "#FFD701";

export function PortalFeed({ token, username, posts, live, onDecide, onChanged }: {
  token: string;
  username: string;
  posts: FeedPost[];
  live: Live[];
  onDecide: (id: string, status: "APPROVED" | "CHANGES", note: string) => Promise<boolean>;
  /** A post's cover or time changed: the portal updates its copy. */
  onChanged: (id: string, patch: Partial<FeedPost>) => void;
}) {
  const [arranging, setArranging] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function call(path: string, body: unknown) {
    const r = await fetch(`/api/portal/${token}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ success: false }));
    if (!r.success) throw new Error(r.error ?? "That did not go through. Please try again.");
    return r;
  }

  async function swap(aId: string, bId: string) {
    const a = posts.find((p) => p.id === aId), b = posts.find((p) => p.id === bId);
    setPicked(null);
    if (!a || !b || a.id === b.id) return;
    try {
      await call("swap", { a: a.id, b: b.id });
      onChanged(a.id, { when: b.when });
      onChanged(b.id, { when: a.when });
      setToast("Swapped. We have been told about the new order.");
    } catch (e) { setToast(e instanceof Error ? e.message : "That did not go through."); }
    setTimeout(() => setToast(null), 3500);
  }

  async function choose(post: FeedPost, opt: { id: string; url: string }) {
    setBusy(true); setError(null);
    try {
      await call("cover", { postId: post.id, assetId: opt.id });
      const prev = post.tileId ? { id: post.tileId, url: post.kind === "REEL" ? post.cover ?? "" : post.media[0] ?? "" } : null;
      const options = [...(post.coverOptions ?? []), ...(prev && !(post.coverOptions ?? []).some((o) => o.id === prev.id) && prev.url ? [prev] : [])];
      const patch: Partial<FeedPost> = post.kind === "REEL"
        ? { cover: opt.url, tileId: opt.id, coverOptions: options, coverByClient: true }
        : { media: [opt.url, ...post.media.filter((m) => m !== opt.url).slice(post.media.includes(opt.url) ? 0 : 1)], tileId: opt.id, coverOptions: options, coverByClient: true };
      onChanged(post.id, patch);
      setOpen({ ...post, ...patch });
    } catch (e) { setError(e instanceof Error ? e.message : "That did not go through."); }
    finally { setBusy(false); }
  }

  async function upload(post: FeedPost, file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const jpeg = await cropToJpeg(file, post.kind === "REEL");
      const r = await fetch(`/api/portal/${token}/cover?postId=${post.id}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: jpeg }).then((x) => x.json()).catch(() => ({ success: false }));
      if (!r.success) throw new Error(r.error ?? "The upload did not go through.");
      const opt = { id: r.data.id as string, url: r.data.url as string };
      const prev = post.tileId ? { id: post.tileId, url: post.kind === "REEL" ? post.cover ?? "" : post.media[0] ?? "" } : null;
      const options = [...(post.coverOptions ?? []), ...(prev?.url ? [prev] : []), opt].filter((o, i, a) => a.findIndex((x) => x.id === o.id) === i);
      const patch: Partial<FeedPost> = post.kind === "REEL"
        ? { cover: opt.url, tileId: opt.id, coverOptions: options, coverByClient: true }
        : { media: [opt.url, ...post.media.slice(1)], tileId: opt.id, coverOptions: options, coverByClient: true };
      onChanged(post.id, patch);
      setOpen({ ...post, ...patch });
    } catch (e) { setError(e instanceof Error ? e.message : "The upload did not go through."); }
    finally { setBusy(false); }
  }
  const coming = posts
    .filter((p) => p.status === "SCHEDULED" && p.platforms.includes("instagram") && !p.story)
    .sort((a, b) => new Date(b.when).getTime() - new Date(a.when).getTime());
  const [open, setOpen] = useState<FeedPost | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thumb = (p: FeedPost) => p.cover ?? p.media[0] ?? null;

  async function decide(status: "APPROVED" | "CHANGES") {
    if (!open) return;
    if (status === "CHANGES" && !note.trim()) { setError("Tell us what to change, so we get it right."); return; }
    setBusy(true); setError(null);
    const ok = await onDecide(open.id, status, note.trim());
    setBusy(false);
    if (ok) { setOpen(null); setNote(""); } else setError("That did not go through. Please try again.");
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ background: "#fff", borderRadius: 18, border: `1px solid ${LINE}`, overflow: "hidden", maxWidth: 480, width: "100%", margin: "0 auto" }}>
        <div style={{ padding: "14px 16px", borderBottom: `1px solid ${LINE}` }}>
          <p style={{ margin: 0, fontWeight: 700 }}>@{username}</p>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "#71717A", lineHeight: 1.5 }}>
            {arranging ? (picked ? "Now tap the post to swap it with." : "Tap a coming post, then another, to swap their places and dates.") : `How your feed will look. ${coming.length ? `The ${coming.length} coming post${coming.length === 1 ? "" : "s"} with a date sit${coming.length === 1 ? "s" : ""} on top. Tap one to see it, approve it or choose its cover.` : "No posts are scheduled for your feed yet."}`}
          </p>
          {coming.length > 1 && (
            <button type="button" onClick={() => { setArranging((a) => !a); setPicked(null); }} style={{ marginTop: 10, minHeight: 40, borderRadius: 12, padding: "0 14px", border: arranging ? 0 : `1px solid ${LINE}`, background: arranging ? "#0E0E0E" : "#fff", color: arranging ? "#fff" : "#0E0E0E", fontWeight: 700, fontFamily: "inherit", fontSize: 13, cursor: "pointer" }}>{arranging ? "Done rearranging" : "Rearrange my feed"}</button>
          )}
          {toast && <p style={{ margin: "8px 0 0", fontSize: 12.5, fontWeight: 600 }} role="status">{toast}</p>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 2 }}>
          {coming.map((p) => {
            const src = thumb(p);
            const a = p.approval?.status;
            return (
              <button key={p.id} type="button" onClick={() => { if (arranging) { if (!picked) setPicked(p.id); else if (picked === p.id) setPicked(null); else void swap(picked, p.id); return; } setOpen(p); setNote(""); setError(null); }} aria-label={`Post for ${new Date(p.when).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`} style={{ position: "relative", aspectRatio: "4 / 5", border: 0, padding: 0, background: "#111", cursor: "pointer", overflow: "hidden", outline: picked === p.id ? `3px solid ${YELLOW}` : "none", outlineOffset: -3, transform: picked === p.id ? "scale(.94)" : "none", transition: "transform .15s" }}>
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                ) : (
                  <span style={{ color: "#fff", fontSize: 11, padding: 8, display: "flex", height: "100%", alignItems: "center", justifyContent: "center", textAlign: "center" }}>{p.caption.slice(0, 60) || "Video"}</span>
                )}
                <span style={{ position: "absolute", left: 5, top: 5, background: "rgba(14,14,14,.85)", color: YELLOW, fontSize: 10, fontWeight: 700, borderRadius: 6, padding: "2px 6px" }}>{new Date(p.when).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" })}</span>
                {(p.kind === "REEL" || p.carousel) && <span style={{ position: "absolute", right: 5, top: 5, color: "#fff", fontSize: 11, textShadow: "0 1px 3px #000" }}>{p.kind === "REEL" ? "▶" : "❐"}</span>}
                {a && <span style={{ position: "absolute", right: 5, bottom: 5, background: a === "APPROVED" ? "#1F7A3A" : "#B42318", color: "#fff", fontSize: 10, fontWeight: 700, borderRadius: 99, padding: "2px 7px" }}>{a === "APPROVED" ? "✓ Approved" : "Changes"}</span>}
              </button>
            );
          })}
          {live.map((m) => (
            <a key={m.id} href={m.permalink ?? undefined} target="_blank" rel="noopener noreferrer" style={{ position: "relative", aspectRatio: "4 / 5", background: "#EDEAE2", display: "block", overflow: "hidden" }}>
              {m.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.image} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", opacity: 0.92 }} />
              )}
              <span style={{ position: "absolute", left: 5, top: 5, background: "rgba(255,255,255,.92)", fontSize: 10, fontWeight: 600, borderRadius: 6, padding: "2px 6px" }}>Live</span>
            </a>
          ))}
        </div>
      </div>

      {open && (
        <div role="dialog" aria-modal="true" aria-label="Post" style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(14,14,14,.5)" }} onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 520, maxHeight: "92dvh", overflowY: "auto", borderRadius: "22px 22px 0 0", padding: "10px 16px calc(16px + env(safe-area-inset-bottom))" }}>
            <div style={{ display: "flex", justifyContent: "center", padding: "2px 0 10px" }}><span style={{ width: 40, height: 5, borderRadius: 99, background: "#DAD6CB" }} /></div>
            <p style={{ margin: "0 0 10px", fontWeight: 700 }}>{new Date(open.when).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true })}</p>
            {open.media.length > 1 ? (
              <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollSnapType: "x mandatory" }}>
                {open.media.map((m) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={m} src={m} alt="" style={{ width: "80%", flexShrink: 0, aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 14, scrollSnapAlign: "start" }} />
                ))}
              </div>
            ) : thumb(open) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumb(open)!} alt="" style={{ width: "100%", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 14, display: "block" }} />
            ) : null}
            {(open.coverOptions?.length || open.status === "SCHEDULED") && (
              <div style={{ marginTop: 12 }}>
                <p style={{ margin: "0 0 6px", fontWeight: 700, fontSize: 13.5 }}>{open.kind === "REEL" ? "Cover" : "Picture on your feed"}{open.coverByClient ? <span style={{ fontWeight: 600, color: "#1F7A3A" }}> · your choice</span> : null}</p>
                <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
                  {(open.coverOptions ?? []).map((o) => {
                    const on = o.id === open.tileId;
                    return (
                      <button key={o.id} type="button" disabled={busy || on} onClick={() => void choose(open, o)} aria-pressed={on} aria-label={on ? "Current cover" : "Use this cover"} style={{ position: "relative", flexShrink: 0, width: 72, aspectRatio: open.kind === "REEL" ? "9 / 16" : "4 / 5", borderRadius: 10, overflow: "hidden", padding: 0, border: on ? `3px solid ${YELLOW}` : `1px solid ${LINE}`, cursor: on ? "default" : "pointer", background: "#111" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={o.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                        {on && <span style={{ position: "absolute", left: 3, bottom: 3, background: YELLOW, borderRadius: 6, fontSize: 9.5, fontWeight: 800, padding: "1px 5px" }}>Chosen</span>}
                      </button>
                    );
                  })}
                  <label style={{ flexShrink: 0, width: 72, aspectRatio: open.kind === "REEL" ? "9 / 16" : "4 / 5", borderRadius: 10, border: `1.5px dashed #BDB9AE`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, color: "#555", cursor: "pointer", textAlign: "center", padding: 4 }}>
                    <span style={{ fontSize: 20, lineHeight: 1 }}>+</span>Use my own
                    <input type="file" accept="image/*" hidden onChange={(e) => { void upload(open, e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                </div>
                {!open.coverOptions?.length && <p style={{ margin: "4px 0 0", fontSize: 12, color: "#71717A" }}>Have a picture you prefer? Upload it and it goes on your feed for this post.</p>}
              </div>
            )}
            <p style={{ whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.6, margin: "12px 0 0" }}>{open.caption}</p>
            {open.approval?.status === "APPROVED" ? (
              <p style={{ margin: "14px 0 0", fontWeight: 700, color: "#1F7A3A" }}>✓ You approved this post.</p>
            ) : (
              <>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="Anything to change? (only needed if you want a change)" style={{ width: "100%", marginTop: 14, borderRadius: 12, border: `1px solid ${LINE}`, padding: 12, fontFamily: "inherit", fontSize: 14, boxSizing: "border-box" as const }} />
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button type="button" disabled={busy} onClick={() => void decide("APPROVED")} style={{ flex: 2, minHeight: 48, border: 0, borderRadius: 12, background: YELLOW, fontWeight: 700, fontSize: 14, fontFamily: "inherit", cursor: "pointer" }}>{busy ? "Sending…" : "Approve"}</button>
                  <button type="button" disabled={busy} onClick={() => void decide("CHANGES")} style={{ flex: 1, minHeight: 48, border: `1px solid ${LINE}`, borderRadius: 12, background: "#fff", fontWeight: 600, fontSize: 14, fontFamily: "inherit", cursor: "pointer" }}>Ask for a change</button>
                </div>
              </>
            )}
            {error && <p style={{ color: "#B42318", fontSize: 13, fontWeight: 600, margin: "10px 0 0" }}>{error}</p>}
            <button type="button" onClick={() => setOpen(null)} style={{ width: "100%", minHeight: 44, marginTop: 10, border: 0, background: "transparent", fontWeight: 600, fontFamily: "inherit", color: "#71717A", cursor: "pointer" }}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
