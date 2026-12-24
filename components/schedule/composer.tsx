"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { upload as blobUpload } from "@vercel/blob/client";
import { PlatformIcon } from "@/components/platform-icon";
import { TiktokPostPanel, TiktokDeclaration, tiktokBlock, EMPTY_TIKTOK, type TiktokSettings } from "@/components/tiktok-post-panel";
import { CAPTION_LIMIT, describeMedia, durationLabel, fitFor, mediaKindOf, ratioLabel, shapeOf, sizeLabel, type Fit, type MediaFacts, type SchedulePlatform, type VideoFacts } from "@/lib/schedule/media-fit";
import { Preview, PlatformTab } from "./previews";
import { PLATFORM_LABEL, POSTABLE, timeLabel, toLocalInput, upcomingBest, type Account, type BestSlot, type Channel, type Post } from "./types";

/**
 * Blizsocials Schedule composer. One caption and one set of media for every
 * chosen account; the format is worked out from the media; each platform's
 * own settings sit under its preview. New posts and drafts save themselves.
 */

type Upload = { id: string; preview: string };
type Video = { url: string; preview: string; facts: VideoFacts };
export type HookDraft = { id: string; hook: { spoken: string; onScreen: string; type: string }; script: { title: string; caption: string } | null };

export type ComposerStart = { post?: Post | null; at?: Date | null; copy?: Post | null; hook?: HookDraft | null };

const SHAPES = [
  { id: "portrait", label: "Portrait 4:5", w: 1080, h: 1350 },
  { id: "square", label: "Square 1:1", w: 1080, h: 1080 },
  { id: "landscape", label: "Landscape 1.91:1", w: 1080, h: 566 },
  { id: "tall", label: "Tall 9:16", w: 1080, h: 1920 },
] as const;
type ShapeId = (typeof SHAPES)[number]["id"];

// Centre-crops to the chosen shape so every platform accepts the image.
async function toJpeg(file: File, shape: ShapeId): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const size = SHAPES.find((s) => s.id === shape) ?? SHAPES[0];
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the image");
  const target = size.w / size.h;
  const source = bitmap.width / bitmap.height;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (source > target) sw = Math.round(bitmap.height * target);
  else sh = Math.round(bitmap.width / target);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, Math.round((bitmap.width - sw) / 2), Math.round((bitmap.height - sh) / 2), sw, sh, 0, 0, size.w, size.h);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not convert image"))), "image/jpeg", 0.9));
}

async function uploadImage(blob: Blob): Promise<string> {
  const res = await fetch("/api/media", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
  const p = await res.json();
  if (!p.success) throw new Error(p.error ?? "Upload failed");
  return p.data.id as string;
}

function probeVideo(src: string, bytes: number): Promise<VideoFacts> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => resolve({ seconds: Number.isFinite(v.duration) ? v.duration : null, width: v.videoWidth, height: v.videoHeight, bytes });
    v.onerror = () => resolve({ seconds: null, width: 0, height: 0, bytes });
    v.src = src;
  });
}

type Dest = { key: string; platform: SchedulePlatform; name: string; handle?: string | null; connectionId?: string };

export default function Composer({
  start,
  account,
  channels,
  best,
  autoKeywords,
  onClose,
  onSaved,
}: {
  start: ComposerStart;
  account: Account | null;
  channels: Channel[];
  best: BestSlot[];
  autoKeywords: Array<{ keyword: string; name: string }>;
  onClose: () => void;
  onSaved: (post: Post, how: "draft" | "scheduled" | "now") => void;
}) {
  const source = start.post ?? start.copy ?? null;
  const editing = !!start.post;
  const [postId, setPostId] = useState<string | null>(start.post?.id ?? null);
  const [status, setStatus] = useState<string>(start.post?.status ?? "DRAFT");

  // Who can receive this post: the client's Instagram (and its Facebook Page) and its other channels.
  const dests = useMemo<Dest[]>(() => {
    const list: Dest[] = [];
    if (account) {
      list.push({ key: "instagram", platform: "instagram", name: account.username, handle: account.username });
      list.push({ key: "facebook", platform: "facebook", name: account.name || account.username });
    }
    for (const c of channels) {
      if (!POSTABLE.includes(c.platform as SchedulePlatform) || c.platform === "instagram" || c.platform === "facebook") continue;
      list.push({ key: c.id, platform: c.platform as SchedulePlatform, name: c.name, handle: c.handle, connectionId: c.id });
    }
    return list;
  }, [account, channels]);

  const [chosen, setChosen] = useState<Set<string>>(() => {
    if (source) return new Set([...(source.platforms ?? []), ...(source.socialConnectionIds ?? [])].filter((k) => k === "instagram" || k === "facebook" || channels.some((c) => c.id === k)));
    return new Set(account ? ["instagram"] : channels.filter((c) => POSTABLE.includes(c.platform as SchedulePlatform)).slice(0, 1).map((c) => c.id));
  });
  const [images, setImages] = useState<Upload[]>(() => (source && source.mediaKind !== "REEL" ? source.mediaAssetIds.map((id) => ({ id, preview: `/api/media/${id}` })) : []));
  const [video, setVideo] = useState<Video | null>(null);
  const [cover, setCover] = useState<Upload | null>(() => (source?.coverAssetId ? { id: source.coverAssetId, preview: `/api/media/${source.coverAssetId}` } : null));
  const [shape, setShape] = useState<ShapeId>("portrait");
  const [caption, setCaption] = useState(source?.caption ?? start.hook?.script?.caption ?? "");
  const [ytTitle, setYtTitle] = useState(source?.youtubeTitle ?? "");
  const [ytPrivacy, setYtPrivacy] = useState<"public" | "unlisted" | "private">((source?.youtubePrivacy as "public" | "unlisted" | "private") ?? "public");
  const [tiktok, setTiktok] = useState<TiktokSettings>(source?.tiktokSettings ?? EMPTY_TIKTOK);
  const [tiktokState, setTiktokState] = useState<{ ready: boolean; durationProblem: string | null }>({ ready: false, durationProblem: null });
  const onTiktokReady = useCallback((ready: boolean, durationProblem: string | null) => setTiktokState({ ready, durationProblem }), []);

  const initialAt = start.at ?? (start.post ? new Date(start.post.scheduledAt) : null);
  const [mode, setMode] = useState<"now" | "schedule">("schedule");
  const [when, setWhen] = useState<string>(() => toLocalInput(initialAt && initialAt.getTime() > Date.now() ? initialAt : upcomingBest(best)[0] ?? new Date(Math.ceil((Date.now() + 3600_000) / 3600_000) * 3600_000)));

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Date | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  const [phoneView, setPhoneView] = useState<"edit" | "preview">("edit");
  const [rewrites, setRewrites] = useState<string[] | null>(null);
  const [rewriting, setRewriting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const captionRef = useRef<HTMLTextAreaElement>(null);

  // An existing video: read its shape and length from the stored file.
  useEffect(() => {
    if (source?.mediaKind !== "REEL" || !source.videoUrl) return;
    let live = true;
    void probeVideo(source.videoUrl, 0).then((facts) => live && setVideo({ url: source.videoUrl!, preview: source.videoUrl!, facts }));
    return () => { live = false; };
  }, [source?.mediaKind, source?.videoUrl]);

  const facts: MediaFacts = { kind: mediaKindOf(images.length, !!video), images: images.length, video: video?.facts ?? null, captionLength: caption.length };
  const chosenDests = dests.filter((d) => chosen.has(d.key));
  const tiktokIds = chosenDests.filter((d) => d.platform === "tiktok").map((d) => d.connectionId!);
  const fits = new Map<string, Fit>(dests.map((d) => [d.key, fitFor(d.platform, facts)]));
  const tiktokProblem = tiktokIds.length ? tiktokBlock(tiktok, tiktokState.ready, tiktokState.durationProblem) : null;

  const platformsShown = useMemo(() => {
    const seen = new Set<string>();
    return chosenDests.filter((d) => (seen.has(d.platform) ? false : (seen.add(d.platform), true)));
  }, [chosenDests]);
  const activeTab = tab && platformsShown.some((d) => d.platform === tab) ? tab : platformsShown[0]?.platform ?? null;
  const activeDest = platformsShown.find((d) => d.platform === activeTab) ?? null;

  const started = !!(images.length || video || caption.trim());
  const shownState = (f: Fit): "ok" | "warn" | "block" | "todo" => (f.state === "block" && !started ? "todo" : f.state);
  const blocks = chosenDests.map((d) => ({ d, f: fits.get(d.key)! })).filter((x) => x.f.state === "block");
  const problem = !chosenDests.length ? "Choose where to post" : progress != null || busy ? null : blocks[0] ? blocks[0].f.detail : tiktokProblem;
  const hasContent = !!(caption.trim() || images.length || video);
  const canEdit = !editing || status === "DRAFT" || status === "SCHEDULED";

  function payload(next: "DRAFT" | "SCHEDULED", now = false) {
    const isVideo = !!video;
    const platforms = chosenDests.filter((d) => d.platform === "instagram" || d.platform === "facebook").map((d) => d.platform);
    const socialConnectionIds = chosenDests.filter((d) => d.connectionId).map((d) => d.connectionId!);
    return {
      status: next,
      instagramAccountId: account && platforms.length ? account.id : account?.id ?? null,
      caption,
      mediaAssetIds: isVideo ? [] : images.map((i) => i.id),
      mediaKind: isVideo ? "REEL" : "IMAGE",
      videoUrl: video?.url ?? null,
      coverAssetId: isVideo ? cover?.id ?? null : null,
      scheduledAt: now ? new Date().toISOString() : new Date(when).toISOString(),
      platforms,
      socialConnectionIds,
      youtubePrivacy: chosenDests.some((d) => d.platform === "youtube") ? ytPrivacy : null,
      youtubeTitle: chosenDests.some((d) => d.platform === "youtube") ? ytTitle.trim() || null : null,
      tiktokSettings: tiktokIds.length ? tiktok : null,
      draftId: start.hook?.id ?? null,
    };
  }

  async function save(next: "DRAFT" | "SCHEDULED", now = false): Promise<Post | null> {
    const res = await fetch(postId ? `/api/scheduled-posts/${postId}` : "/api/scheduled-posts", {
      method: postId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload(next, now)),
    });
    const p = await res.json().catch(() => ({}));
    if (!res.ok || !p.success) throw new Error(p.error ?? "Could not save");
    setPostId(p.data.id);
    setStatus(p.data.status);
    return p.data as Post;
  }

  // Drafts save themselves a moment after each change.
  const autosave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    if (status !== "DRAFT" || !hasContent || progress != null) return;
    if (autosave.current) clearTimeout(autosave.current);
    autosave.current = setTimeout(() => {
      void save("DRAFT").then(() => setSaved(new Date())).catch(() => {});
    }, 1500);
    return () => { if (autosave.current) clearTimeout(autosave.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caption, images, video, cover, chosen, ytTitle, ytPrivacy, tiktok, when]);

  async function submit(now: boolean) {
    setError(null);
    if (problem) return setError(problem);
    if (!now && new Date(when).getTime() < Date.now() + 60_000) return setError("Pick a time at least a minute from now, or choose Now");
    setBusy(true);
    try {
      if (autosave.current) clearTimeout(autosave.current);
      const post = await save("SCHEDULED", now);
      if (post) onSaved(post, now ? "now" : "scheduled");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not schedule");
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    setError(null);
    if (!hasContent) return setError("Add a caption or media first");
    setBusy(true);
    try {
      const post = await save("DRAFT");
      if (post) onSaved(post, "draft");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the draft");
    } finally {
      setBusy(false);
    }
  }

  async function addFiles(list: FileList | File[] | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    setError(null);
    const vids = files.filter((f) => f.type.startsWith("video/"));
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (vids.length && imgs.length) return setError("Add images or one video, not both together");
    if (vids.length > 1) return setError("One video per post");
    if (vids.length) {
      const file = vids[0];
      if (file.size > 300 * 1024 * 1024) return setError("Videos must be under 300 MB");
      setProgress(0);
      try {
        const preview = URL.createObjectURL(file);
        const factsPromise = probeVideo(preview, file.size);
        const result = await blobUpload(`videos/${file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`, file, {
          access: "public",
          handleUploadUrl: "/api/blob-upload",
          contentType: file.type || "video/mp4",
          onUploadProgress: (e) => setProgress(Math.round(e.percentage)),
        });
        setImages([]);
        setVideo({ url: result.url, preview, facts: await factsPromise });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Video upload failed");
      } finally {
        setProgress(null);
      }
      return;
    }
    if (video) return setError("Remove the video first to post images");
    const room = 10 - images.length;
    if (room <= 0) return setError("Up to 10 images per post");
    setBusy(true);
    try {
      for (const file of imgs.slice(0, room)) {
        const jpeg = await toJpeg(file, shape);
        const id = await uploadImage(jpeg);
        setImages((cur) => [...cur, { id, preview: URL.createObjectURL(jpeg) }]);
      }
      if (imgs.length > room) setError(`Only the first ${room} images were added (10 is the most)`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function addCover(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const jpeg = await toJpeg(file, "tall");
      setCover({ id: await uploadImage(jpeg), preview: URL.createObjectURL(jpeg) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cover upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function rewrite() {
    setRewriting(true);
    setRewrites(null);
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: "rewrite", caption, instagramAccountId: account?.id ?? null }) });
      const p = await r.json();
      if (!p.success) throw new Error(p.error ?? "Could not rewrite");
      setRewrites((p.data.captions as string[]).filter(Boolean).slice(0, 3));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rewrite");
    } finally {
      setRewriting(false);
    }
  }

  // Esc closes; Ctrl or Cmd + Enter schedules.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void submit(mode === "now");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, when, caption, chosen, images, video, tiktok]);

  const keywordHit = autoKeywords.find((k) => new RegExp(`\\b${k.keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(caption));
  const strictest = chosenDests.length ? Math.min(...chosenDests.map((d) => CAPTION_LIMIT[d.platform])) : 2200;
  const slots = upcomingBest(best, new Date(), 3);
  const count = chosenDests.length;
  const whenDate = new Date(when);
  const previewMedia = { images: images.map((i) => i.preview), video: video?.preview ?? null, cover: cover?.preview ?? null, vertical: video ? shapeOf(video.facts.width, video.facts.height) === "vertical" : false };
  const ytFit = fits.get(chosenDests.find((d) => d.platform === "youtube")?.key ?? "");

  const toggle = (d: Dest) => {
    setChosen((cur) => {
      const next = new Set(cur);
      if (next.has(d.key)) next.delete(d.key);
      else next.add(d.key);
      return next;
    });
  };

  const field = "w-full rounded-xl border border-[#E4E1D8] bg-white px-3 py-2.5 text-[14px] outline-none transition focus:border-[#0E0E0E] focus:ring-2 focus:ring-[#FFD701]/60";

  const form = (
    <div className="flex flex-col gap-6">
      {start.hook && (
        <div className="rounded-2xl border border-[#F0DC7A] bg-[#FFFBE6] p-3 text-[13px] leading-relaxed">
          <b>From the Production Suite:</b> {start.hook.script?.title ?? "Saved hook"}, {start.hook.hook.type} hook. Open with <b>“{start.hook.hook.spoken}”</b>{start.hook.hook.onScreen ? <> and put “{start.hook.hook.onScreen}” on screen</> : null}. Results will be measured against this hook.
        </div>
      )}

      <section>
        <h3 className="mb-2.5 text-[12px] font-bold text-[#444]">Post to</h3>
        {dests.length ? (
          <div className="flex flex-wrap gap-2">
            {dests.map((d) => {
              const on = chosen.has(d.key);
              const f = fits.get(d.key)!;
              const off = !on && started && f.state === "block";
              return (
                <button
                  key={d.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(d)}
                  title={f.state === "block" ? f.detail : `${PLATFORM_LABEL[d.platform]}: ${d.name}`}
                  className={`flex min-h-11 items-center gap-2 rounded-full border-[1.5px] py-1 pl-1 pr-3.5 text-[13px] font-semibold transition active:scale-[0.98] ${on ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : off ? "border-dashed border-[#D6D2C7] text-[#9A988F]" : "border-[#E4E1D8] bg-white hover:border-[#9A988F]"}`}
                >
                  <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F3EF] text-[10px] font-bold text-[#0E0E0E]">
                    {d.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase()}
                    <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-[2px]"><PlatformIcon id={d.platform} size={12} /></span>
                  </span>
                  <span className="max-w-[150px] truncate">{d.platform === "facebook" ? "Facebook Page" : d.name}</span>
                  {on && started && f.state === "block" && <span className="text-[11px] font-bold text-[#FFB4AB]">{f.label.toLowerCase()}</span>}
                  {off && <span className="text-[11px] font-medium">· {f.label.toLowerCase()}</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-[#D6D2C7] p-3 text-[13px] text-[#6B6A66]">No accounts are connected for this client yet. Connect them from Clients.</p>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <h3 className="text-[12px] font-bold text-[#444]">Media</h3>
          {!video && (
            <div className="ml-auto flex items-center gap-1" role="group" aria-label="Crop new images to">
              <span className="mr-1 hidden text-[11.5px] font-semibold text-[#6B6A66] sm:inline">Crop to</span>
              {SHAPES.map((s) => (
                <button key={s.id} type="button" aria-pressed={shape === s.id} title={s.label} onClick={() => setShape(s.id)} className={`flex h-8 items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-bold transition ${shape === s.id ? "bg-[#0E0E0E] text-white" : "text-[#555] hover:bg-[#F1EFE8]"}`}>
                  <i className={`block rounded-[2px] border-[1.5px] ${shape === s.id ? "border-[#FFD701]" : "border-current"}`} style={{ width: s.w > s.h ? 13 : Math.round(13 * (s.w / s.h)), height: s.w > s.h ? Math.round(13 * (s.h / s.w)) : 13 }} />
                  {s.label.split(" ")[1]}
                </button>
              ))}
            </div>
          )}
        </div>
        {video ? (
          <div className="grid gap-3 rounded-2xl border border-[#E4E1D8] p-2.5 sm:grid-cols-[180px_1fr] sm:items-center">
            <div className="relative overflow-hidden rounded-xl bg-black" style={{ aspectRatio: video.facts.width && video.facts.height ? `${video.facts.width}/${video.facts.height}` : "16/9", maxHeight: 220 }}>
              <video src={video.preview} poster={cover?.preview} muted playsInline preload="metadata" className="h-full w-full object-contain" />
              {video.facts.seconds != null && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 text-[10.5px] font-bold text-white">{durationLabel(video.facts.seconds)}</span>}
            </div>
            <div>
              <p className="text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{describeMedia(facts)}</p>
              <div className="my-2 flex flex-wrap gap-1.5">
                {[ratioLabel(video.facts.width, video.facts.height), durationLabel(video.facts.seconds), video.facts.width ? `${video.facts.width} × ${video.facts.height}` : "", sizeLabel(video.facts.bytes)].filter(Boolean).map((t) => (
                  <span key={t} className="rounded-full border border-[#E4E1D8] bg-[#FAF9F6] px-2 py-0.5 text-[11.5px] font-semibold">{t}</span>
                ))}
                <span className="rounded-full border border-[#CFE9D6] bg-[#E7F5EA] px-2 py-0.5 text-[11.5px] font-semibold text-[#1F7A3A]">Uploaded</span>
              </div>
              <div className="flex flex-wrap gap-4 text-[13px] font-semibold">
                <button type="button" className="underline underline-offset-4" onClick={() => fileInput.current?.click()}>Replace</button>
                <button type="button" className="underline underline-offset-4" onClick={() => coverInput.current?.click()}>{cover ? "Change cover" : "Add cover"}</button>
                <button type="button" className="text-[#B42318] underline underline-offset-4" onClick={() => { setVideo(null); setCover(null); }}>Remove</button>
              </div>
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void addFiles(e.dataTransfer.files); }}
            className={`rounded-2xl border-[1.5px] border-dashed p-3 transition ${dragging ? "border-[#0E0E0E] bg-[#FFFBE6]" : "border-[#D6D2C7] bg-[#FAF9F6]"}`}
          >
            {images.length ? (
              <div className="flex flex-wrap gap-2">
                {images.map((img, i) => (
                  <div key={img.id} className="group relative h-24 w-[76px] overflow-hidden rounded-xl bg-[#111]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.preview} alt={`Image ${i + 1}`} className="h-full w-full object-cover" />
                    <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] font-bold text-white">{i + 1}</span>
                    <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 p-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                      <button type="button" aria-label="Move left" disabled={!i} onClick={() => setImages((c) => { const n = [...c]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className="h-6 w-6 text-white disabled:opacity-30">‹</button>
                      <button type="button" aria-label="Remove image" onClick={() => setImages((c) => c.filter((x) => x.id !== img.id))} className="h-6 w-6 text-white">✕</button>
                      <button type="button" aria-label="Move right" disabled={i === images.length - 1} onClick={() => setImages((c) => { const n = [...c]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} className="h-6 w-6 text-white disabled:opacity-30">›</button>
                    </div>
                  </div>
                ))}
                {images.length < 10 && (
                  <button type="button" onClick={() => fileInput.current?.click()} className="flex h-24 w-[76px] flex-col items-center justify-center rounded-xl border-[1.5px] border-dashed border-[#BDB9AE] text-[22px] text-[#6B6A66]">+<span className="text-[10.5px] font-semibold">Add</span></button>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => fileInput.current?.click()} className="flex w-full flex-col items-center gap-1 py-6 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0E0E0E] text-[22px] text-[#FFD701]">+</span>
                <b className="mt-1 text-[14px]">Add images or a video</b>
                <span className="max-w-[320px] text-[12px] text-[#6B6A66]">1 image makes a post, 2 to 10 make a carousel, one video makes a video. Drop files here or tap to choose.</span>
              </button>
            )}
            {(progress != null || busy) && (
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-[#E4E1D8]"><div className="h-full rounded-full bg-[#0E0E0E] transition-all" style={{ width: `${progress ?? 60}%` }} /></div>
                <p className="mt-1 text-[11.5px] font-semibold text-[#6B6A66]">{progress != null ? `Uploading video, ${progress}%` : "Uploading…"}</p>
              </div>
            )}
          </div>
        )}
        <input ref={fileInput} type="file" accept="image/*,video/mp4,video/quicktime" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
        <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => { void addCover(e.target.files?.[0]); e.target.value = ""; }} />
      </section>

      <section>
        <div className="mb-2.5 flex items-center gap-2">
          <h3 className="text-[12px] font-bold text-[#444]">Caption</h3>
          <span className="text-[11.5px] text-[#6B6A66]">One caption for every account</span>
        </div>
        <div className="rounded-2xl border border-[#E4E1D8] bg-white transition focus-within:border-[#0E0E0E] focus-within:ring-2 focus-within:ring-[#FFD701]/60">
          <textarea
            ref={captionRef}
            value={caption}
            onChange={(e) => { setCaption(e.target.value); e.currentTarget.style.height = "auto"; e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 360)}px`; }}
            rows={5}
            placeholder="Write the caption, hashtags included"
            className="block w-full resize-none rounded-2xl bg-transparent px-4 pt-3 text-[14px] leading-relaxed outline-none"
          />
          <div className="flex flex-wrap items-center gap-2 border-t border-[#F0EEE8] px-3 py-2 text-[12px] font-semibold text-[#6B6A66]">
            <button type="button" disabled={!caption.trim() || rewriting} onClick={() => void rewrite()} className="rounded-full bg-[#FFF6C2] px-3 py-1.5 text-[#0E0E0E] disabled:opacity-40">{rewriting ? "Rewriting…" : "✦ Rewrite in our voice"}</button>
            <span className={`ml-auto ${caption.length > strictest ? "text-[#B42318]" : ""}`}>{caption.length.toLocaleString("en-NG")} / {strictest.toLocaleString("en-NG")}</span>
          </div>
        </div>
        {keywordHit && <p className="mt-2 text-[12px] text-[#6B6A66]">The word <b className="text-[#0E0E0E]">{keywordHit.keyword.toUpperCase()}</b> triggers your “{keywordHit.name}” automation.</p>}
        {rewrites && (
          <div className="mt-3 flex flex-col gap-2">
            {rewrites.map((r, i) => (
              <div key={i} className="rounded-xl border border-[#E4E1D8] bg-[#FAF9F6] p-3 text-[13px] leading-relaxed">
                <p className="whitespace-pre-line">{r}</p>
                <div className="mt-2 flex gap-3 text-[12px] font-bold"><button type="button" onClick={() => { setCaption(r); setRewrites(null); }} className="underline underline-offset-4">Use this</button></div>
              </div>
            ))}
            <button type="button" onClick={() => setRewrites(null)} className="self-start text-[12px] font-semibold text-[#6B6A66] underline">Keep mine</button>
          </div>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex items-center gap-2"><h3 className="text-[12px] font-bold text-[#444]">When</h3><span className="text-[11.5px] text-[#6B6A66]">Lagos time</span></div>
        <div className="flex flex-col gap-3">
          <div className="flex w-full max-w-[260px] rounded-xl bg-[#F1EFE8] p-1" role="group" aria-label="When to post">
            {(["now", "schedule"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`h-10 flex-1 rounded-lg text-[13px] font-semibold transition ${mode === m ? "bg-white shadow-[0_1px_2px_#0002]" : "text-[#555]"}`}>{m === "now" ? "Now" : "Schedule"}</button>
            ))}
          </div>
          {mode === "schedule" && (
            <div className="flex flex-wrap gap-2">
              {slots.map((s) => {
                const on = Math.abs(s.getTime() - whenDate.getTime()) < 60_000;
                return (
                  <button key={s.toISOString()} type="button" onClick={() => setWhen(toLocalInput(s))} className={`min-h-11 rounded-xl border px-3 py-1.5 text-left text-[12.5px] font-semibold leading-tight transition ${on ? "border-[#0E0E0E] bg-[#FFF6C2] shadow-[inset_0_0_0_1px_#0E0E0E]" : "border-[#E4E1D8] bg-white"}`}>
                    {s.toLocaleDateString("en-NG", { weekday: "short", day: "numeric" })}, {timeLabel(s)}
                    <span className="block text-[10.5px] font-medium text-[#7A6300]">★ Best time</span>
                  </button>
                );
              })}
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" className="min-h-11 rounded-xl border border-[#E4E1D8] bg-white px-3 text-[13px] font-semibold" />
            </div>
          )}
          {mode === "schedule" && !slots.length && <p className="text-[11.5px] text-[#6B6A66]">Best times appear once this client has at least 8 Instagram posts to learn from.</p>}
        </div>
      </section>
    </div>
  );

  const preview = (
    <div className="flex flex-col gap-3">
      {platformsShown.length ? (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Preview per platform">
          {platformsShown.map((d) => {
            const f = fits.get(d.key)!;
            const state = d.platform === "tiktok" && tiktokProblem ? "todo" : shownState(f);
            return <PlatformTab key={d.platform} platform={d.platform} label={d.platform === "instagram" && video ? "Reel" : PLATFORM_LABEL[d.platform]} state={state} active={activeTab === d.platform} onClick={() => setTab(d.platform)} />;
          })}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-[#D6D2C7] p-6 text-center text-[13px] text-[#6B6A66]">Choose an account to see how the post will look.</p>
      )}
      {activeDest && (
        <>
          <Preview
            platform={activeDest.platform}
            name={activeDest.name}
            handle={activeDest.handle}
            caption={caption}
            media={previewMedia}
            youtubeTitle={ytTitle}
            youtubePrivacy={ytPrivacy}
            isShort={fits.get(activeDest.key)?.label === "Short"}
          />
          {(() => {
            const f = fits.get(activeDest.key)!;
            const st = shownState(f);
            const tone = st === "ok" ? "bg-[#E7F5EA] text-[#1F5A2E]" : st === "warn" || st === "todo" ? "bg-[#F4F3EF] text-[#444]" : "bg-[#FDECEA] text-[#8A1C1C]";
            if (st === "todo") return null;
            return f.detail ? <p className={`rounded-xl px-3 py-2 text-[12px] leading-snug ${tone}`}><b>{f.label}.</b> {f.detail}</p> : null;
          })()}
          {activeDest.platform === "youtube" && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#E4E1D8] bg-white p-3.5">
              <p className="flex items-center gap-2 text-[13px] font-semibold" style={{ fontFamily: "var(--font-display)" }}><PlatformIcon id="youtube" size={15} />YouTube settings</p>
              <label className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                <span className="flex justify-between">Title <span className="font-medium text-[#9A988F]">{(ytTitle || caption.split("\n")[0]).length} / 100</span></span>
                <input value={ytTitle} maxLength={100} onChange={(e) => setYtTitle(e.target.value)} placeholder={caption.split("\n").find((l) => l.trim())?.slice(0, 100) || "Video title"} className={field} />
              </label>
              <div className="flex items-center justify-between gap-2 text-[12px] font-bold text-[#444]">
                Visibility
                <div className="flex rounded-xl bg-[#F1EFE8] p-1">
                  {(["public", "unlisted", "private"] as const).map((v) => (
                    <button key={v} type="button" aria-pressed={ytPrivacy === v} onClick={() => setYtPrivacy(v)} className={`h-9 rounded-lg px-3 text-[12.5px] font-semibold capitalize ${ytPrivacy === v ? "bg-white shadow-[0_1px_2px_#0002]" : "text-[#555]"}`}>{v}</button>
                  ))}
                </div>
              </div>
              {ytFit?.state === "ok" && <p className="text-[11.5px] text-[#6B6A66]">Posts as a <b>{ytFit.label.toLowerCase()}</b>. Unlisted means only people with the link can watch.</p>}
            </div>
          )}
          {activeDest.platform === "tiktok" && video && (
            <TiktokPostPanel connectionIds={tiktokIds} videoSeconds={video.facts.seconds} value={tiktok} onChange={setTiktok} onReady={onTiktokReady} />
          )}
          {activeDest.platform === "instagram" && video && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E4E1D8] bg-white p-3.5 text-[12.5px]">
              <span><b>Reel cover</b><span className="block text-[11.5px] text-[#6B6A66]">{cover ? "Used on Instagram and Facebook." : "Optional. Without one, Instagram picks a frame."}</span></span>
              <button type="button" onClick={() => coverInput.current?.click()} className="rounded-xl border border-[#E4E1D8] px-3 py-2 font-semibold">{cover ? "Change" : "Add cover"}</button>
            </div>
          )}
        </>
      )}
    </div>
  );

  const chips = chosenDests.map((d) => {
    const f = fits.get(d.key)!;
    const todo = d.platform === "tiktok" && tiktokProblem;
    const state = todo ? "warn" : shownState(f) === "todo" ? "warn" : f.state;
    const style = state === "ok" ? "bg-[#E7F5EA] text-[#1F7A3A]" : state === "warn" ? "bg-[#FFF1D6] text-[#9A5B05]" : "bg-[#FDECEA] text-[#B42318]";
    return (
      <button key={d.key} type="button" onClick={() => { setTab(d.platform); setPhoneView("preview"); }} className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${style}`}>
        <PlatformIcon id={d.platform} size={12} color={state === "ok" ? "#1F7A3A" : state === "warn" ? "#9A5B05" : "#B42318"} />
        {todo ? "Choose who can view" : f.state === "ok" ? "Ready" : !started ? PLATFORM_LABEL[d.platform] : f.label}
      </button>
    );
  });

  const primaryLabel = mode === "now" ? `Post now${count > 1 ? ` to ${count}` : ""}` : editing && status === "SCHEDULED" ? "Save changes" : `Schedule${count > 1 ? ` ${count} posts` : ""}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={editing ? "Edit post" : "New post"}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 hidden bg-[#0E0E0E]/45 backdrop-blur-[1px] sm:block" />
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-white sm:m-3 sm:h-[calc(100%-24px)] sm:max-w-[1120px] sm:rounded-[22px] sm:shadow-[0_30px_80px_-20px_#0008]">
        <header className="flex items-center gap-3 border-b border-[#E4E1D8] px-4 py-3 sm:px-6 sm:py-4" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E4E1D8] text-[16px] sm:order-last sm:ml-auto">✕</button>
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold" style={{ fontFamily: "var(--font-display)" }}>{editing ? (status === "DRAFT" ? "Edit draft" : "Edit post") : start.copy ? "Duplicate post" : "New post"}</h2>
            <p className="flex items-center gap-1.5 text-[11.5px] text-[#6B6A66]">
              {status === "DRAFT" && saved ? <><i className="h-1.5 w-1.5 rounded-full bg-[#1F7A3A]" />Draft saved {timeLabel(saved)}</> : status === "DRAFT" ? "Saves as a draft as you work" : `Scheduled for ${new Date(source?.scheduledAt ?? when).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`}
            </p>
          </div>
        </header>

        {!canEdit ? (
          <div className="p-6 text-[14px]">This post is already {status.toLowerCase()} and can no longer be changed. Duplicate it to post again.</div>
        ) : (
          <>
            <div className="flex border-b border-[#E4E1D8] p-2 lg:hidden" role="tablist">
              {(["edit", "preview"] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={phoneView === v} onClick={() => setPhoneView(v)} className={`h-10 flex-1 rounded-xl text-[13.5px] font-bold transition ${phoneView === v ? "bg-[#0E0E0E] text-white" : "text-[#555]"}`}>
                  {v === "edit" ? "Edit" : `Preview${platformsShown.length ? ` · ${platformsShown.length}` : ""}`}
                </button>
              ))}
            </div>
            <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_430px]">
              <div className={`min-h-0 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 ${phoneView === "edit" ? "block" : "hidden"} lg:block`}>{form}</div>
              <aside className={`min-h-0 overflow-y-auto overscroll-contain border-[#E4E1D8] bg-[#FAF9F6] px-4 py-5 sm:px-5 lg:border-l ${phoneView === "preview" ? "block" : "hidden"} lg:block`}>{preview}</aside>
            </div>
          </>
        )}

        {canEdit && (
          <footer className="border-t border-[#E4E1D8] bg-white px-4 pt-3 sm:px-6" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
            {error && <p className="mb-2 rounded-xl bg-[#FDECEA] px-3 py-2 text-[12.5px] font-semibold text-[#8A1C1C]" role="alert">{error}</p>}
            {tiktokIds.length > 0 && <div className="mb-2"><TiktokDeclaration s={tiktok} /></div>}
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <div className="-mx-1 flex w-full min-w-0 gap-1.5 overflow-x-auto px-1 pb-1 sm:w-auto sm:flex-1 sm:pb-0">{chips}</div>
              {(status === "DRAFT" || !editing) && (
                <button type="button" disabled={busy || progress != null} onClick={() => void saveDraft()} className="h-12 flex-1 rounded-xl border border-[#E4E1D8] px-4 text-[13.5px] font-bold disabled:opacity-50 sm:h-11 sm:flex-none">Save draft</button>
              )}
              <button
                type="button"
                disabled={busy || progress != null || !!problem}
                title={problem ?? undefined}
                onClick={() => void submit(mode === "now")}
                className="flex h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-[#0E0E0E] px-5 text-[14px] font-bold text-white transition disabled:opacity-40 sm:h-11 sm:flex-none"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {busy ? "Saving…" : primaryLabel}
                {mode === "schedule" && !busy && <span className="text-[12px] font-medium text-[#FFD701]">{whenDate.toLocaleDateString("en-NG", { weekday: "short", day: "numeric" })}, {timeLabel(whenDate)}</span>}
              </button>
            </div>
            {problem && !error && started && !blocks.length && <p className="mt-1.5 text-[11.5px] text-[#6B6A66]">{problem}</p>}
          </footer>
        )}
      </div>
    </div>
  );
}
