"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { TiktokPostPanel, TiktokDeclaration, tiktokBlock, EMPTY_TIKTOK, type TiktokSettings } from "@/components/tiktok-post-panel";
import { CAPTION_LIMIT, describeMedia, durationLabel, fitFor, mediaKindOf, ratioLabel, shapeOf, sizeLabel, type Fit, type MediaFacts, type SchedulePlatform, type VideoFacts } from "@/lib/schedule/media-fit";
import { captionFor, formatFor, type PlatformSettings, type PostFormat } from "@/lib/schedule/platform-settings";
import { uploadVideo } from "@/lib/schedule/upload-video";
import { dateToZonedInput, LAGOS, relativeToLagos, zonedInputToDate, zonedTimeLabel, zoneName } from "@/lib/schedule/time-zone";
import { Preview, PlatformTab } from "./previews";
import { PLATFORM_LABEL, POSTABLE, timeLabel, upcomingBest, type Account, type BestSlot, type Channel, type Post } from "./types";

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
  timeZone = LAGOS,
  allTags = [],
  onClose,
  onSaved,
  onReload,
}: {
  start: ComposerStart;
  account: Account | null;
  channels: Channel[];
  best: BestSlot[];
  autoKeywords: Array<{ keyword: string; name: string }>;
  /** The client's time zone: post times are read and written on their clock. */
  timeZone?: string;
  /** Tags already used, offered as suggestions. */
  allTags?: string[];
  onClose: () => void;
  onSaved: (post: Post, how: "draft" | "scheduled" | "now") => void;
  /** Reopen the editor on someone else's newer version of this post. */
  onReload?: (post: Post) => void;
}) {
  const tz = timeZone || LAGOS;
  const abroad = tz !== LAGOS;
  const source = start.post ?? start.copy ?? null;
  const editing = !!start.post;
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
  const [settings, setSettings] = useState<PlatformSettings>(() => (source?.platformSettings as PlatformSettings | null) ?? {});
  const [tags, setTags] = useState<string[]>(source?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [teamNote, setTeamNote] = useState(source?.teamNote ?? "");
  const [repeatEvery, setRepeatEvery] = useState<number | null>(source?.repeatEveryDays ?? null);
  const [repeatUntil, setRepeatUntil] = useState<string>(() => (source?.repeatUntil ? dateToZonedInput(new Date(source.repeatUntil), timeZone || LAGOS).slice(0, 10) : ""));
  const [conflict, setConflict] = useState<Post | null>(null);
  const [boards, setBoards] = useState<{ forId: string; list: Array<{ id: string; name: string }>; error?: string } | null>(null);
  const patch = (fn: (s: PlatformSettings) => void) => setSettings((cur) => { const next = structuredClone(cur); fn(next); return next; });
  const onTiktokReady = useCallback((ready: boolean, durationProblem: string | null) => setTiktokState({ ready, durationProblem }), []);

  const initialAt = start.at ?? (start.post ? new Date(start.post.scheduledAt) : null);
  const [mode, setMode] = useState<"now" | "schedule">("schedule");
  // The time as the client's clock shows it ("2026-12-24T19:00").
  const [when, setWhen] = useState<string>(() => dateToZonedInput(initialAt && initialAt.getTime() > Date.now() ? initialAt : upcomingBest(best)[0] ?? new Date(Math.ceil((Date.now() + 3600_000) / 3600_000) * 3600_000), timeZone || LAGOS));

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Date | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  const [phoneView, setPhoneView] = useState<"edit" | "preview">("edit");
  const [boardJump, setBoardJump] = useState(0);
  const boardSelect = useRef<HTMLSelectElement>(null);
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

  // The chosen Pinterest account's boards, for the board picker.
  const pinConnId = dests.find((d) => d.platform === "pinterest" && chosen.has(d.key))?.connectionId ?? null;
  useEffect(() => {
    if (!pinConnId || boards?.forId === pinConnId) return;
    let live = true;
    fetch(`/api/pinterest/boards?connectionId=${encodeURIComponent(pinConnId)}`).then(async (r) => {
      const p = await r.json().catch(() => null);
      if (!p) throw new Error("The board list returned an unexpected response. Try again.");
      return p;
    }).then((p) => {
      if (live) setBoards({ forId: pinConnId, list: p.success ? p.data : [], error: p.success ? undefined : p.error ?? "Pinterest did not answer" });
    }).catch((e) => live && setBoards({ forId: pinConnId, list: [], error: e instanceof Error ? e.message : "Pinterest did not answer" }));
    return () => { live = false; };
  }, [pinConnId, boards?.forId]);

  useEffect(() => {
    if (!boardJump || tab !== "pinterest") return;
    const frame = requestAnimationFrame(() => {
      boardSelect.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      boardSelect.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [boardJump, tab, phoneView]);

  const facts: MediaFacts = { kind: mediaKindOf(images.length, !!video), images: images.length, video: video?.facts ?? null, captionLength: caption.length };
  const chosenDests = dests.filter((d) => chosen.has(d.key));
  const tiktokIds = chosenDests.filter((d) => d.platform === "tiktok").map((d) => d.connectionId!);
  // Each platform is judged on its own caption and format (a Story, say).
  const fits = new Map<string, Fit>(dests.map((d) => [d.key, fitFor(d.platform, { ...facts, captionLength: captionFor(caption, settings, d.platform).length }, formatFor(settings, d.platform))]));
  const pinDest = chosenDests.find((d) => d.platform === "pinterest");
  const pinProblem = pinDest && !settings.pinterest?.boardId ? "Choose a Pinterest board" : pinDest && settings.pinterest?.link && !/^https?:\/\/\S+\.\S+/.test(settings.pinterest.link) ? "The Pinterest link must start with https://" : null;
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
  const problem = !chosenDests.length ? "Choose where to post" : progress != null || busy ? null : blocks[0] ? blocks[0].f.detail : tiktokProblem ?? pinProblem;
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
      scheduledAt: now ? new Date().toISOString() : zonedInputToDate(when, tz).toISOString(),
      platforms,
      socialConnectionIds,
      youtubePrivacy: chosenDests.some((d) => d.platform === "youtube") ? ytPrivacy : null,
      youtubeTitle: chosenDests.some((d) => d.platform === "youtube") ? ytTitle.trim() || null : null,
      tiktokSettings: tiktokIds.length ? tiktok : null,
      draftId: start.hook?.id ?? null,
      platformSettings: settings,
      tags,
      teamNote: teamNote.trim() || null,
      repeatEveryDays: repeatEvery,
      repeatUntil: repeatEvery && repeatUntil ? zonedInputToDate(`${repeatUntil}T23:59`, tz).toISOString() : null,
    };
  }

  // Saves run one at a time, each reading the latest post id and version, so an
  // automatic draft save and a press of Schedule can never create the post twice
  // or mistake our own earlier save for someone else's change.
  const idRef = useRef<string | null>(start.post?.id ?? null);
  const baseRef = useRef<string | null>(start.post?.updatedAt ?? null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  function save(next: "DRAFT" | "SCHEDULED", now = false, overwrite = false): Promise<Post | null> {
    const body = payload(next, now);
    const run = queue.current.catch(() => {}).then(() => send(body, overwrite));
    queue.current = run;
    return run;
  }

  async function send(body: ReturnType<typeof payload>, overwrite: boolean): Promise<Post | null> {
    if (conflict && !overwrite) throw new Error("Someone else changed this post. Choose which version to keep first.");
    const id = idRef.current;
    const res = await fetch(id ? `/api/scheduled-posts/${id}` : "/api/scheduled-posts", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, baseUpdatedAt: baseRef.current, overwrite }),
    });
    const p = await res.json().catch(() => ({}));
    if (res.status === 409 && p.code === "CHANGED") {
      setConflict(p.data as Post);
      throw new Error("Someone else changed this post while you were editing");
    }
    if (!res.ok || !p.success) throw new Error(p.error ?? "Could not save");
    idRef.current = p.data.id;
    baseRef.current = p.data.updatedAt ?? null;
    setStatus(p.data.status);
    setConflict(null);
    return p.data as Post;
  }

  async function keepMine() {
    setBusy(true);
    setError(null);
    try {
      await save(status === "SCHEDULED" ? "SCHEDULED" : "DRAFT", false, true);
      setSaved(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  // Drafts save themselves a moment after each change.
  const autosave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    if (status !== "DRAFT" || !hasContent || progress != null || conflict) return;
    if (autosave.current) clearTimeout(autosave.current);
    autosave.current = setTimeout(() => {
      void save("DRAFT").then(() => setSaved(new Date())).catch(() => {});
    }, 1500);
    return () => { if (autosave.current) clearTimeout(autosave.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caption, images, video, cover, chosen, ytTitle, ytPrivacy, tiktok, when, settings, tags, teamNote, repeatEvery, repeatUntil]);

  async function submit(now: boolean) {
    setError(null);
    if (problem) return setError(problem);
    if (!now && zonedInputToDate(when, tz).getTime() < Date.now() + 60_000) return setError("Pick a time at least a minute from now, or choose Now");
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
        const url = await uploadVideo(file, { instagramAccountId: account?.id ?? null, onProgress: setProgress });
        setImages([]);
        setVideo({ url, preview, facts: await factsPromise });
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

  // Cover choices for clients who like to pick (shown in their portal's feed).
  async function addCoverOptions(list: FileList | null) {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    const room = 6 - (settings.instagram?.coverOptions?.length ?? 0);
    if (!files.length || room <= 0) return;
    setBusy(true); setError(null);
    try {
      const ids: string[] = [];
      for (const f of files.slice(0, room)) ids.push(await uploadImage(await toJpeg(f, video ? "tall" : shape)));
      patch((x) => { x.instagram = { ...(x.instagram ?? {}), coverOptions: [...(x.instagram?.coverOptions ?? []), ...ids] }; });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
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
  }, [mode, when, caption, chosen, images, video, tiktok, settings, tags, teamNote, repeatEvery, repeatUntil, conflict]);

  const keywordHit = autoKeywords.find((k) => new RegExp(`\\b${k.keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(caption));
  const strictest = chosenDests.length ? Math.min(...chosenDests.map((d) => CAPTION_LIMIT[d.platform])) : 2200;
  const slots = upcomingBest(best, new Date(), 3);
  const count = chosenDests.length;
  const whenDate = zonedInputToDate(when, tz);
  const previewMedia = { images: images.map((i) => i.preview), video: video?.preview ?? null, cover: cover?.preview ?? null, vertical: video ? shapeOf(video.facts.width, video.facts.height) === "vertical" : false };
  const ytFit = fits.get(chosenDests.find((d) => d.platform === "youtube")?.key ?? "");

  function addTag(raw: string) {
    const t = raw.trim().replace(/\s+/g, " ").slice(0, 30);
    setTagDraft("");
    if (!t) return;
    setTags((c) => (c.some((x) => x.toLowerCase() === t.toLowerCase()) || c.length >= 10 ? c : [...c, t]));
  }

  const toggle = (d: Dest) => {
    setChosen((cur) => {
      const next = new Set(cur);
      if (next.has(d.key)) next.delete(d.key);
      else next.add(d.key);
      return next;
    });
  };

  const field = "w-full rounded-xl border border-[#E6E6E6] bg-white px-3 py-2.5 text-[14px] outline-none transition focus:border-[#0E0E0E] focus:ring-2 focus:ring-[#FFD701]/60";

  const approval = start.post?.approval ?? null;
  const form = (
    <div className="flex flex-col gap-6">
      {conflict && (
        <div className="rounded-2xl border border-[#E0B400] bg-[#FFF6C2] p-3.5 text-[13px] leading-relaxed" role="alert">
          <b>Someone else changed this post while you were editing.</b> Nothing of yours has been saved over their work. Choose which version to keep.
          <div className="mt-2.5 flex flex-wrap gap-2">
            {onReload && <button type="button" onClick={() => onReload(conflict)} className="h-10 rounded-xl bg-[#0E0E0E] px-4 text-[13px] font-bold text-white">Open their version</button>}
            <button type="button" disabled={busy} onClick={() => void keepMine()} className="h-10 rounded-xl border border-[#0E0E0E] bg-white px-4 text-[13px] font-bold disabled:opacity-50">Keep mine</button>
          </div>
        </div>
      )}
      {approval && approval.status === "CHANGES" && (
        <div className="rounded-2xl border border-[#F3C2BC] bg-[#FDECEA] p-3.5 text-[13px] leading-relaxed text-[#5C1414]">
          <b>The client asked for changes{approval.decidedAt ? ` on ${new Date(approval.decidedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}` : ""}.</b>{approval.note ? <> They said: “{approval.note}”</> : null} Once you change the post, it goes back to them for approval.
        </div>
      )}
      {approval && approval.status === "APPROVED" && (
        <div className="rounded-2xl border border-[#CFE9D6] bg-[#E7F5EA] p-3.5 text-[13px] leading-relaxed text-[#1F5A2E]">
          <b>The client approved this post.</b> Changing the caption or media sends it back to them for approval.
        </div>
      )}
      {start.hook && (
        <div className="rounded-2xl border border-[#F0DC7A] bg-[#FFFBE6] p-3 text-[13px] leading-relaxed">
          <b>From the Production Suite:</b> {start.hook.script?.title ?? "Saved hook"}, {start.hook.hook.type} hook. Open with <b>“{start.hook.hook.spoken}”</b>{start.hook.hook.onScreen ? <> and put “{start.hook.hook.onScreen}” on screen</> : null}. Results will be measured against this hook.
        </div>
      )}

      <section>
        <h3 className="mb-2.5 text-[12px] font-bold text-[#444]">Post to</h3>
        {dests.length ? (
          <div className="flex flex-wrap gap-2" aria-label="Connected channels for this client">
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
                  className={`flex min-h-11 items-center gap-2 rounded-full border-[1.5px] py-1 pl-1 pr-3.5 text-[13px] font-semibold transition active:scale-[0.98] ${on ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : off ? "border-dashed border-[#D2D2D2] text-[#858585]" : "border-[#E6E6E6] bg-white hover:border-[#858585]"}`}
                >
                  <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#F5F5F5] text-[12.5px] font-bold text-[#0E0E0E]">
                    {d.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase()}
                    <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-[2px]"><PlatformIcon id={d.platform} size={12} /></span>
                  </span>
                  <span className="max-w-[150px] truncate">{d.platform === "facebook" ? "Facebook Page" : d.name}</span>
                  {on && started && f.state === "block" && <span className="text-[12px] font-bold text-[#FFB4AB]">{f.label.toLowerCase()}</span>}
                  {off && <span className="text-[12px] font-medium">· {f.label.toLowerCase()}</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-[#D2D2D2] p-3 text-[13px] text-[#5F5F5F]">No accounts are connected for this client yet. Connect them from Clients.</p>
        )}
        <div className="mt-2 flex items-center gap-2 rounded-xl border border-dashed border-[#D2D2D2] bg-[#F8F7F3] px-3 py-2 text-[12px] text-[#555]" role="note">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white font-bold text-[#4285F4]">G</span>
          <span className="flex-1"><b>Google Business Profile</b> · Posting setup awaits Google API access.</span>
          <span className="rounded-full bg-[#FFF3C4] px-2 py-0.5 text-[12.5px] font-bold text-[#6B5A00]">Pending</span>
        </div>
        {started && dests.some((d) => fits.get(d.key)?.state !== "ok") && (
          <div className="mt-3 grid gap-1.5" role="status">
            {dests.filter((d) => fits.get(d.key)?.state !== "ok").map((d) => {
              const fit = fits.get(d.key)!;
              return <p key={d.key} className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${fit.state === "block" ? "bg-[#FFF1ED] text-[#8D271A]" : "bg-[#FFF8DA] text-[#655000]"}`}>
                <b>{PLATFORM_LABEL[d.platform]} · {fit.label}:</b> {fit.detail}
              </p>;
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <h3 className="text-[12px] font-bold text-[#444]">Media</h3>
          {!video && (
            <div className="ml-auto flex items-center gap-1" role="group" aria-label="Crop new images to">
              <span className="mr-1 hidden text-[12.5px] font-semibold text-[#5F5F5F] sm:inline">Crop to</span>
              {SHAPES.map((s) => (
                <button key={s.id} type="button" aria-pressed={shape === s.id} title={s.label} onClick={() => setShape(s.id)} className={`flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-bold transition ${shape === s.id ? "bg-[#0E0E0E] text-white" : "text-[#555] hover:bg-[#EEEEEE]"}`}>
                  <i className={`block rounded-[2px] border-[1.5px] ${shape === s.id ? "border-[#FFD701]" : "border-current"}`} style={{ width: s.w > s.h ? 13 : Math.round(13 * (s.w / s.h)), height: s.w > s.h ? Math.round(13 * (s.h / s.w)) : 13 }} />
                  {s.label.split(" ")[1]}
                </button>
              ))}
            </div>
          )}
        </div>
        {video ? (
          <div className="grid gap-3 rounded-2xl border border-[#E6E6E6] p-2.5 sm:grid-cols-[180px_1fr] sm:items-center">
            <div className="relative overflow-hidden rounded-xl bg-black" style={{ aspectRatio: video.facts.width && video.facts.height ? `${video.facts.width}/${video.facts.height}` : "16/9", maxHeight: 220 }}>
              <video src={video.preview} poster={cover?.preview} muted playsInline preload="metadata" className="h-full w-full object-contain" />
              {video.facts.seconds != null && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 text-[12.5px] font-bold text-white">{durationLabel(video.facts.seconds)}</span>}
            </div>
            <div>
              <p className="text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{describeMedia(facts)}</p>
              <div className="my-2 flex flex-wrap gap-1.5">
                {[ratioLabel(video.facts.width, video.facts.height), durationLabel(video.facts.seconds), video.facts.width ? `${video.facts.width} × ${video.facts.height}` : "", sizeLabel(video.facts.bytes)].filter(Boolean).map((t) => (
                  <span key={t} className="rounded-full border border-[#E6E6E6] bg-[#FAFAFA] px-2 py-0.5 text-[12.5px] font-semibold">{t}</span>
                ))}
                <span className="rounded-full border border-[#CFE9D6] bg-[#E7F5EA] px-2 py-0.5 text-[12.5px] font-semibold text-[#1F7A3A]">Uploaded</span>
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
            className={`rounded-2xl border-[1.5px] border-dashed p-3 transition ${dragging ? "border-[#0E0E0E] bg-[#FFFBE6]" : "border-[#D2D2D2] bg-[#FAFAFA]"}`}
          >
            {images.length ? (
              <div className="flex flex-wrap gap-2">
                {images.map((img, i) => (
                  <div key={img.id} className="group relative h-24 w-[76px] overflow-hidden rounded-xl bg-[#111]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.preview} alt={`Image ${i + 1}`} className="h-full w-full object-cover" />
                    <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[12.5px] font-bold text-white">{i + 1}</span>
                    <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 p-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                      <button type="button" aria-label="Move left" disabled={!i} onClick={() => setImages((c) => { const n = [...c]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className="h-6 w-6 text-white disabled:opacity-30">‹</button>
                      <button type="button" aria-label="Remove image" onClick={() => setImages((c) => c.filter((x) => x.id !== img.id))} className="h-6 w-6 text-white">✕</button>
                      <button type="button" aria-label="Move right" disabled={i === images.length - 1} onClick={() => setImages((c) => { const n = [...c]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} className="h-6 w-6 text-white disabled:opacity-30">›</button>
                    </div>
                  </div>
                ))}
                {images.length < 10 && (
                  <button type="button" onClick={() => fileInput.current?.click()} className="flex h-24 w-[76px] flex-col items-center justify-center rounded-xl border-[1.5px] border-dashed border-[#BDBDBD] text-[22px] text-[#5F5F5F]">+<span className="text-[12.5px] font-semibold">Add</span></button>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => fileInput.current?.click()} className="flex w-full flex-col items-center gap-1 py-6 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0E0E0E] text-[22px] text-[#FFD701]">+</span>
                <b className="mt-1 text-[14px]">Add images or a video</b>
                <span className="max-w-[320px] text-[12px] text-[#5F5F5F]">1 image makes a post, 2 to 10 make a carousel, one video makes a video. Drop files here or tap to choose.</span>
              </button>
            )}
            {(progress != null || busy) && (
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-[#E6E6E6]"><div className="h-full rounded-full bg-[#0E0E0E] transition-all" style={{ width: `${progress ?? 60}%` }} /></div>
                <p className="mt-1 text-[12.5px] font-semibold text-[#5F5F5F]">{progress != null ? `Uploading video, ${progress}%` : "Uploading…"}</p>
              </div>
            )}
          </div>
        )}
        <input ref={fileInput} type="file" accept="image/*,video/mp4,video/quicktime" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
        <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => { void addCover(e.target.files?.[0]); e.target.value = ""; }} />
      </section>

      {chosenDests.some((d) => d.platform === "instagram") && formatFor(settings, "instagram") !== "STORY" && (
        <section aria-labelledby="trial-reel-title">
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <h3 id="trial-reel-title" className="text-[12px] font-bold text-[#444]">Instagram trial reel</h3>
            <span className="text-[12.5px] text-[#5F5F5F]">Shown to people who do not follow you first, to test it</span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Instagram trial reel">
            {([[undefined, "Normal reel"], ["SS_PERFORMANCE", "Trial, share if it does well"], ["MANUAL", "Trial, we decide"]] as const).map(([v, label]) => {
              const on = (settings.instagram?.trial ?? undefined) === v;
              const blocked = !video && v !== undefined;
              return (
                <button key={label} type="button" role="radio" aria-checked={on} disabled={blocked} onClick={() => patch((x) => { x.instagram = { ...(x.instagram ?? {}), trial: v }; })} className="min-h-[40px] rounded-full border px-3.5 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-45" style={on ? { background: "#0E0E0E", color: "#fff", borderColor: "#0E0E0E" } : { background: "#fff", borderColor: "#E6E6E6" }}>
                  {label}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[12px] text-[#5F5F5F]">
            {!video
              ? "Add a video above to post it as a trial reel. Photos and carousels cannot be trials."
              : settings.instagram?.trial === "SS_PERFORMANCE"
                ? "Instagram shows it to non-followers first and shares it with your followers on its own if it performs well."
                : settings.instagram?.trial === "MANUAL"
                  ? "Instagram shows it to non-followers only. Check it in the Instagram app after a day or two and press Share to profile if it did well."
                  : "Posts as a normal Reel to your followers and beyond."}
          </p>
        </section>
      )}

      <section>
        <div className="mb-2.5 flex items-center gap-2">
          <h3 className="text-[12px] font-bold text-[#444]">Caption</h3>
          <span className="text-[12.5px] text-[#5F5F5F]">{Object.keys(settings.captions ?? {}).some((k) => settings.captions?.[k as SchedulePlatform]?.trim()) ? "Used everywhere except where a platform has its own" : "Used on every platform. Give one its own from its preview."}</span>
        </div>
        <div className="rounded-2xl border border-[#E6E6E6] bg-white transition focus-within:border-[#0E0E0E] focus-within:ring-2 focus-within:ring-[#FFD701]/60">
          <textarea
            ref={captionRef}
            value={caption}
            onChange={(e) => { setCaption(e.target.value); e.currentTarget.style.height = "auto"; e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 360)}px`; }}
            rows={5}
            placeholder="Write the caption, hashtags included"
            className="block w-full resize-none rounded-2xl bg-transparent px-4 pt-3 text-[14px] leading-relaxed outline-none"
          />
          <div className="flex flex-wrap items-center gap-2 border-t border-[#F0F0F0] px-3 py-2 text-[12px] font-semibold text-[#5F5F5F]">
            <button type="button" disabled={!caption.trim() || rewriting} onClick={() => void rewrite()} className="rounded-full bg-[#FFF6C2] px-3 py-1.5 text-[#0E0E0E] disabled:opacity-40">{rewriting ? "Rewriting…" : "✦ Rewrite in our voice"}</button>
            <span className={`ml-auto ${caption.length > strictest ? "text-[#B42318]" : ""}`}>{caption.length.toLocaleString("en-NG")} / {strictest.toLocaleString("en-NG")}</span>
          </div>
        </div>
        {chosenDests.some((d) => settings.captions?.[d.platform]?.trim()) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold text-[#5F5F5F]">
            Own caption on
            {[...new Set(chosenDests.filter((d) => settings.captions?.[d.platform]?.trim()).map((d) => d.platform))].map((pl) => (
              <button key={pl} type="button" onClick={() => { setTab(pl); setPhoneView("preview"); }} className="flex items-center gap-1 rounded-full bg-[#F5F5F5] px-2 py-0.5 text-[#0E0E0E]"><PlatformIcon id={pl} size={11} />{PLATFORM_LABEL[pl]}</button>
            ))}
          </div>
        )}
        {chosenDests.some((d) => d.platform === "instagram") && formatFor(settings, "instagram") !== "STORY" && (
        <label className="mt-3 flex flex-col gap-1.5 rounded-2xl border border-[#E6E6E6] bg-white p-3.5 text-[12px] font-bold text-[#444]">
                <span className="flex justify-between gap-3"><span className="flex items-center gap-1.5"><PlatformIcon id="instagram" size={13} />Collaborators</span> <span className="text-right font-medium text-[#858585]">Up to 3. They accept on Instagram.</span></span>
                <input
                  defaultValue={(settings.instagram?.collaborators ?? []).map((u) => `@${u}`).join(" ")}
                  onBlur={(e) => {
                    const list = e.target.value.split(/[\s,]+/).map((u) => u.replace(/^@+/, "").trim()).filter(Boolean).slice(0, 3);
                    patch((x) => { x.instagram = { ...(x.instagram ?? {}), collaborators: list }; });
                    e.target.value = list.map((u) => `@${u}`).join(" ");
                  }}
                  placeholder="@blizstudio.create"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className={`${field} font-normal`}
                />
              </label>
        )}
        {keywordHit && <p className="mt-2 text-[12px] text-[#5F5F5F]">The word <b className="text-[#0E0E0E]">{keywordHit.keyword.toUpperCase()}</b> triggers your “{keywordHit.name}” automation.</p>}
        {rewrites && (
          <div className="mt-3 flex flex-col gap-2">
            {rewrites.map((r, i) => (
              <div key={i} className="rounded-xl border border-[#E6E6E6] bg-[#FAFAFA] p-3 text-[13px] leading-relaxed">
                <p className="whitespace-pre-line">{r}</p>
                <div className="mt-2 flex gap-3 text-[12px] font-bold"><button type="button" onClick={() => { setCaption(r); setRewrites(null); }} className="underline underline-offset-4">Use this</button></div>
              </div>
            ))}
            <button type="button" onClick={() => setRewrites(null)} className="self-start text-[12px] font-semibold text-[#5F5F5F] underline">Keep mine</button>
          </div>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <h3 className="text-[12px] font-bold text-[#444]">When</h3>
          <span className="text-[12.5px] text-[#5F5F5F]">{abroad ? `${zoneName(tz)} time, the client's clock` : "Lagos time"}</span>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex w-full max-w-[260px] rounded-xl bg-[#EEEEEE] p-1" role="group" aria-label="When to post">
            {(["now", "schedule"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`h-10 flex-1 rounded-lg text-[13px] font-semibold transition ${mode === m ? "bg-white shadow-[0_1px_2px_#0002]" : "text-[#555]"}`}>{m === "now" ? "Now" : "Schedule"}</button>
            ))}
          </div>
          {mode === "schedule" && (
            <div className="flex flex-wrap gap-2">
              {slots.map((s) => {
                const on = Math.abs(s.getTime() - whenDate.getTime()) < 60_000;
                return (
                  <button key={s.toISOString()} type="button" onClick={() => setWhen(dateToZonedInput(s, tz))} className={`min-h-11 rounded-xl border px-3 py-1.5 text-left text-[12.5px] font-semibold leading-tight transition ${on ? "border-[#0E0E0E] bg-[#FFF6C2] shadow-[inset_0_0_0_1px_#0E0E0E]" : "border-[#E6E6E6] bg-white"}`}>
                    {s.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", timeZone: tz })}, {zonedTimeLabel(s, tz)}
                    <span className="block text-[12.5px] font-medium text-[#7A6300]">★ Best time</span>
                  </button>
                );
              })}
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" className="min-h-11 rounded-xl border border-[#E6E6E6] bg-white px-3 text-[13px] font-semibold" />
            </div>
          )}
          {mode === "schedule" && abroad && !Number.isNaN(whenDate.getTime()) && (
            <p className="text-[12px] text-[#5F5F5F]">That is <b className="text-[#0E0E0E]">{zonedTimeLabel(whenDate, LAGOS)} in Lagos</b>{whenDate.toLocaleDateString("en-NG", { timeZone: LAGOS }) !== whenDate.toLocaleDateString("en-NG", { timeZone: tz }) ? ` on ${whenDate.toLocaleDateString("en-NG", { weekday: "long", timeZone: LAGOS })}` : ""}. {zoneName(tz)} is {relativeToLagos(tz, whenDate)}.</p>
          )}
          {mode === "schedule" && !slots.length && <p className="text-[12.5px] text-[#5F5F5F]">Best times appear once this client has at least 8 Instagram posts to learn from.</p>}

          <div className="rounded-2xl border border-[#E6E6E6] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12.5px] font-bold">Repeat</span>
              <select value={repeatEvery ?? ""} onChange={(e) => setRepeatEvery(e.target.value ? Number(e.target.value) : null)} aria-label="Repeat this post" className="h-10 rounded-xl border border-[#E6E6E6] bg-white px-2.5 text-[13px] font-semibold">
                <option value="">Don&apos;t repeat</option>
                <option value="7">Every week</option>
                <option value="14">Every 2 weeks</option>
                <option value="30">Every month (30 days)</option>
                <option value="60">Every 2 months</option>
                <option value="90">Every 3 months</option>
                {repeatEvery && ![7, 14, 30, 60, 90].includes(repeatEvery) && <option value={repeatEvery}>Every {repeatEvery} days</option>}
              </select>
              {repeatEvery && (
                <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[#444]">
                  until
                  <input type="date" value={repeatUntil} min={when.slice(0, 10)} onChange={(e) => setRepeatUntil(e.target.value)} aria-label="Stop repeating after" className="h-10 rounded-xl border border-[#E6E6E6] bg-white px-2.5 text-[13px] font-semibold" />
                </label>
              )}
            </div>
            {repeatEvery ? (
              <p className="mt-2 text-[12.5px] leading-relaxed text-[#5F5F5F]">After it goes out, the same post is scheduled again {repeatEvery === 7 ? "a week" : `${repeatEvery} days`} later{repeatUntil ? `, until ${new Date(`${repeatUntil}T12:00`).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}` : ", with no end date"}. Good for evergreen posts like offers, FAQs and testimonials.{!repeatUntil ? " Set an end date so it never runs forgotten." : ""}</p>
            ) : null}
          </div>
        </div>
      </section>

      <section>
        <div className="mb-2.5 flex items-center gap-2"><h3 className="text-[12px] font-bold text-[#444]">For the team</h3><span className="text-[12.5px] text-[#5F5F5F]">Never posted</span></div>
        <div className="flex flex-col gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E6E6E6] bg-white px-2 py-1.5 focus-within:border-[#0E0E0E]">
              {tags.map((t) => (
                <span key={t} className="flex items-center gap-1 rounded-full bg-[#0E0E0E] py-1 pl-2.5 pr-1 text-[12px] font-semibold text-white">
                  {t}
                  <button type="button" aria-label={`Remove tag ${t}`} onClick={() => setTags((c) => c.filter((x) => x !== t))} className="flex h-5 w-5 items-center justify-center rounded-full text-[12px] text-white/70 hover:bg-white/15">✕</button>
                </span>
              ))}
              <input
                value={tagDraft}
                list="schedule-tags"
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.endsWith(",")) { addTag(v.slice(0, -1)); return; }
                  setTagDraft(v);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); addTag(tagDraft); }
                  if (e.key === "Backspace" && !tagDraft && tags.length) setTags((c) => c.slice(0, -1));
                }}
                onBlur={() => tagDraft.trim() && addTag(tagDraft)}
                placeholder={tags.length ? "Add another" : "Tags, e.g. Offer, Testimonial, Christmas campaign"}
                aria-label="Add a tag"
                className="h-8 min-w-[140px] flex-1 bg-transparent px-1 text-[13.5px] outline-none"
                disabled={tags.length >= 10}
              />
              <datalist id="schedule-tags">{allTags.filter((t) => !tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
            </div>
            {allTags.filter((t) => !tags.includes(t)).length > 0 && tags.length < 10 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {allTags.filter((t) => !tags.includes(t)).slice(0, 8).map((t) => (
                  <button key={t} type="button" onClick={() => addTag(t)} className="rounded-full border border-dashed border-[#BDBDBD] px-2.5 py-1 text-[12.5px] font-semibold text-[#555] hover:border-[#0E0E0E]">+ {t}</button>
                ))}
              </div>
            )}
          </div>
          <textarea value={teamNote} onChange={(e) => setTeamNote(e.target.value)} maxLength={1000} rows={2} placeholder="Note for the team, e.g. waiting for the client's photo, or who should check this" aria-label="Note for the team" className={`${field} resize-none`} />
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
            const pinTodo = d.platform === "pinterest" && pinProblem;
            const isStory = formatFor(settings, d.platform) === "STORY";
            return <PlatformTab key={d.platform} platform={d.platform} label={isStory ? `${PLATFORM_LABEL[d.platform]} Story` : d.platform === "instagram" && video ? "Reel" : PLATFORM_LABEL[d.platform]} state={pinTodo && state === "ok" ? "todo" : state} active={activeTab === d.platform} onClick={() => setTab(d.platform)} />;
          })}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-[#D2D2D2] p-6 text-center text-[13px] text-[#5F5F5F]">Choose an account to see how the post will look.</p>
      )}
      {activeDest && (
        <>
          <Preview
            platform={activeDest.platform}
            name={activeDest.name}
            handle={activeDest.handle}
            caption={captionFor(caption, settings, activeDest.platform)}
            media={previewMedia}
            youtubeTitle={ytTitle}
            youtubePrivacy={ytPrivacy}
            isShort={fits.get(activeDest.key)?.label === "Short"}
            format={formatFor(settings, activeDest.platform)}
            pinTitle={settings.pinterest?.title}
            pinLink={settings.pinterest?.link}
            firstComment={activeDest.platform === "instagram" ? settings.instagram?.firstComment : undefined}
          />
          {(() => {
            const f = fits.get(activeDest.key)!;
            const st = shownState(f);
            const tone = st === "ok" ? "bg-[#E7F5EA] text-[#1F5A2E]" : st === "warn" || st === "todo" ? "bg-[#F5F5F5] text-[#444]" : "bg-[#FDECEA] text-[#8A1C1C]";
            if (st === "todo") return null;
            return f.detail ? <p className={`rounded-xl px-3 py-2 text-[12px] leading-snug ${tone}`}><b>{f.label}.</b> {f.detail}</p> : null;
          })()}
          {(activeDest.platform === "instagram" || activeDest.platform === "facebook") && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-3.5">
              <span className="text-[12.5px]"><b>Post as</b><span className="block text-[12.5px] text-[#5F5F5F]">{formatFor(settings, activeDest.platform) === "STORY" ? "A Story disappears after 24 hours and shows no caption." : "Stays on the profile with its caption."}</span></span>
              <div className="flex rounded-xl bg-[#EEEEEE] p-1" role="group" aria-label={`${PLATFORM_LABEL[activeDest.platform]} format`}>
                {(["POST", "STORY"] as PostFormat[]).map((f) => {
                  const on = formatFor(settings, activeDest.platform) === f;
                  return (
                    <button key={f} type="button" aria-pressed={on} onClick={() => patch((x) => { const k = activeDest.platform as "instagram" | "facebook"; x[k] = { ...(x[k] ?? {}), format: f }; })} className={`h-9 rounded-lg px-3.5 text-[12.5px] font-semibold ${on ? "bg-white shadow-[0_1px_2px_#0002]" : "text-[#555]"}`}>
                      {f === "POST" ? (activeDest.platform === "instagram" && video ? "Reel" : "Post") : "Story"}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {formatFor(settings, activeDest.platform) !== "STORY" && (
            <CaptionOverride
              platform={activeDest.platform}
              main={caption}
              value={settings.captions?.[activeDest.platform]}
              limit={CAPTION_LIMIT[activeDest.platform]}
              onChange={(v) => patch((x) => {
                const next = { ...(x.captions ?? {}) };
                if (v === undefined) delete next[activeDest.platform];
                else next[activeDest.platform] = v;
                x.captions = next;
              })}
            />
          )}

          {activeDest.platform === "instagram" && formatFor(settings, "instagram") !== "STORY" && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-3.5">
              <p className="flex items-center gap-2 text-[13px] font-semibold" style={{ fontFamily: "var(--font-display)" }}><PlatformIcon id="instagram" size={15} />Instagram extras</p>
              <label className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                <span className="flex justify-between gap-3">First comment <span className="text-right font-medium text-[#858585]">Posted right after, e.g. hashtags</span></span>
                <textarea value={settings.instagram?.firstComment ?? ""} maxLength={2200} rows={2} onChange={(e) => patch((x) => { x.instagram = { ...(x.instagram ?? {}), firstComment: e.target.value }; })} placeholder="#lagos #smallbusiness #blizsocials" className={`${field} resize-none font-normal`} />
              </label>

              <div className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                <span className="flex justify-between gap-3">Cover options for the client <span className="text-right font-medium text-[#858585]">They pick one in their portal feed</span></span>
                {settings.instagram?.coverByClient && <span className="font-semibold text-[#1F7A3A]">The client chose the {video ? "cover" : "picture"} in their portal.</span>}
                <div className="flex flex-wrap gap-2">
                  {(settings.instagram?.coverOptions ?? []).map((id) => (
                    <span key={id} className="relative h-20 w-16 overflow-hidden rounded-lg bg-[#111]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/media/${id}`} alt="Cover option" className="h-full w-full object-cover" />
                      {(video ? cover?.id : images[0]?.id) === id && <span className="absolute inset-x-0 bottom-0 bg-[#FFD701] text-center text-[12px] font-extrabold">Chosen</span>}
                      <button type="button" aria-label="Remove option" onClick={() => patch((x) => { x.instagram = { ...(x.instagram ?? {}), coverOptions: (x.instagram?.coverOptions ?? []).filter((o) => o !== id) }; })} className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-[12.5px] text-white">✕</button>
                    </span>
                  ))}
                  {(settings.instagram?.coverOptions?.length ?? 0) < 6 && (
                    <label className="flex h-20 w-16 cursor-pointer flex-col items-center justify-center rounded-lg border-[1.5px] border-dashed border-[#BDBDBD] text-[18px] font-normal text-[#5F5F5F]">
                      +<span className="text-[12.5px] font-semibold">Add</span>
                      <input type="file" accept="image/*" multiple hidden onChange={(e) => { void addCoverOptions(e.target.files); e.target.value = ""; }} />
                    </label>
                  )}
                </div>
                <span className="font-medium text-[#858585]">Only for clients who see their feed. Until they pick, the {video ? "cover" : "first image"} stays as it is.</span>
              </div>
            </div>
          )}

          {activeDest.platform === "pinterest" && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-3.5">
              <p className="flex items-center gap-2 text-[13px] font-semibold" style={{ fontFamily: "var(--font-display)" }}><PlatformIcon id="pinterest" size={15} />Pinterest settings</p>
              <label className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                Board
                <select
                  ref={boardSelect}
                  value={settings.pinterest?.boardId ?? ""}
                  onChange={(e) => { const b = boards?.list.find((x) => x.id === e.target.value); patch((x) => { x.pinterest = { ...(x.pinterest ?? {}), boardId: e.target.value, boardName: b?.name ?? "" }; }); }}
                  className={`${field} min-h-12 border-2 font-bold ${!settings.pinterest?.boardId ? "border-[#B45309] bg-[#FFF8DF]" : ""}`}
                >
                  <option value="">{boards ? (boards.list.length ? "Choose a board" : "No boards found") : "Loading boards…"}</option>
                  {settings.pinterest?.boardId && !boards?.list.some((b) => b.id === settings.pinterest?.boardId) && <option value={settings.pinterest.boardId}>{settings.pinterest.boardName || "Saved board"}</option>}
                  {boards?.list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                {boards?.error && <span className="font-medium text-[#B42318]">{boards.error}. Reconnect Pinterest on Clients if this continues. <button type="button" className="underline" onClick={() => setBoards(null)}>Try again</button></span>}
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                <span className="flex justify-between">Title <span className="font-medium text-[#858585]">{(settings.pinterest?.title ?? "").length} / 100</span></span>
                <input value={settings.pinterest?.title ?? ""} maxLength={100} onChange={(e) => patch((x) => { x.pinterest = { ...(x.pinterest ?? {}), title: e.target.value }; })} placeholder="What people search for, e.g. Lagos small business marketing tips" className={`${field} font-normal`} />
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                Link <span className="-mt-1 font-medium text-[#858585]">Where a tap on the Pin goes</span>
                <input value={settings.pinterest?.link ?? ""} inputMode="url" autoCapitalize="none" onChange={(e) => patch((x) => { x.pinterest = { ...(x.pinterest ?? {}), link: e.target.value }; })} placeholder="https://blizsocials.com" className={`${field} font-normal`} />
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                Alt text <span className="-mt-1 font-medium text-[#858585]">Describes the image for people using screen readers</span>
                <input value={settings.pinterest?.altText ?? ""} maxLength={500} onChange={(e) => patch((x) => { x.pinterest = { ...(x.pinterest ?? {}), altText: e.target.value }; })} placeholder="A woman holding a phone showing a growing Instagram page" className={`${field} font-normal`} />
              </label>
            </div>
          )}

          {activeDest.platform === "youtube" && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-3.5">
              <p className="flex items-center gap-2 text-[13px] font-semibold" style={{ fontFamily: "var(--font-display)" }}><PlatformIcon id="youtube" size={15} />YouTube settings</p>
              <label className="flex flex-col gap-1.5 text-[12px] font-bold text-[#444]">
                <span className="flex justify-between">Title <span className="font-medium text-[#858585]">{(ytTitle || caption.split("\n")[0]).length} / 100</span></span>
                <input value={ytTitle} maxLength={100} onChange={(e) => setYtTitle(e.target.value)} placeholder={caption.split("\n").find((l) => l.trim())?.slice(0, 100) || "Video title"} className={field} />
              </label>
              <div className="flex items-center justify-between gap-2 text-[12px] font-bold text-[#444]">
                Visibility
                <div className="flex rounded-xl bg-[#EEEEEE] p-1">
                  {(["public", "unlisted", "private"] as const).map((v) => (
                    <button key={v} type="button" aria-pressed={ytPrivacy === v} onClick={() => setYtPrivacy(v)} className={`h-9 rounded-lg px-3 text-[12.5px] font-semibold capitalize ${ytPrivacy === v ? "bg-white shadow-[0_1px_2px_#0002]" : "text-[#555]"}`}>{v}</button>
                  ))}
                </div>
              </div>
              {ytFit?.state === "ok" && <p className="text-[12.5px] text-[#5F5F5F]">Posts as a <b>{ytFit.label.toLowerCase()}</b>. Unlisted means only people with the link can watch.</p>}
            </div>
          )}
          {activeDest.platform === "tiktok" && video && (
            <TiktokPostPanel connectionIds={tiktokIds} videoSeconds={video.facts.seconds} value={tiktok} onChange={setTiktok} onReady={onTiktokReady} />
          )}
          {activeDest.platform === "instagram" && video && formatFor(settings, "instagram") !== "STORY" && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E6E6E6] bg-white p-3.5 text-[12.5px]">
              <span><b>Reel cover</b><span className="block text-[12.5px] text-[#5F5F5F]">{cover ? "Used on Instagram and Facebook." : "Optional. Without one, Instagram picks a frame."}</span></span>
              <button type="button" onClick={() => coverInput.current?.click()} className="rounded-xl border border-[#E6E6E6] px-3 py-2 font-semibold">{cover ? "Change" : "Add cover"}</button>
            </div>
          )}
        </>
      )}
    </div>
  );

  const chips = chosenDests.map((d) => {
    const f = fits.get(d.key)!;
    const todo = (d.platform === "tiktok" && tiktokProblem) || (d.platform === "pinterest" && pinProblem);
    const state = todo ? "warn" : shownState(f) === "todo" ? "warn" : f.state;
    const style = state === "ok" ? "bg-[#E7F5EA] text-[#1F7A3A]" : state === "warn" ? "bg-[#FFF1D6] text-[#9A5B05]" : "bg-[#FDECEA] text-[#B42318]";
    return (
      <button key={d.key} type="button" onClick={() => { setTab(d.platform); setPhoneView("preview"); if (d.platform === "pinterest") setBoardJump((n) => n + 1); }} aria-label={d.platform === "pinterest" && !settings.pinterest?.boardId ? "Choose a Pinterest board" : undefined} className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-[13px] font-bold ${d.platform === "pinterest" && !settings.pinterest?.boardId ? "border-2 border-[#0E0E0E] bg-[#FFD701] text-[#0E0E0E] shadow-sm" : style}`}>
        <PlatformIcon id={d.platform} size={18} color={d.platform === "pinterest" && !settings.pinterest?.boardId ? "#0E0E0E" : state === "ok" ? "#1F7A3A" : state === "warn" ? "#9A5B05" : "#B42318"} />
        {todo ? (d.platform === "pinterest" ? (settings.pinterest?.boardId ? "Fix the link" : "Choose a board") : "Choose who can view") : f.state === "ok" ? "Ready" : !started ? PLATFORM_LABEL[d.platform] : f.label}
      </button>
    );
  });

  const primaryLabel = mode === "now" ? `Post now${count > 1 ? ` to ${count}` : ""}` : editing && status === "SCHEDULED" ? "Save changes" : `Schedule${count > 1 ? ` ${count} posts` : ""}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={editing ? "Edit post" : "New post"}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 hidden bg-[#0E0E0E]/45 backdrop-blur-[1px] sm:block" />
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-white sm:m-3 sm:h-[calc(100%-24px)] sm:max-w-[1120px] sm:rounded-[22px] sm:shadow-[0_30px_80px_-20px_#0008]">
        <header className="flex items-center gap-3 border-b border-[#E6E6E6] px-4 py-3 sm:px-6 sm:py-4" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E6E6] text-[16px] sm:order-last sm:ml-auto">✕</button>
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold" style={{ fontFamily: "var(--font-display)" }}>{editing ? (status === "DRAFT" ? "Edit draft" : "Edit post") : start.copy ? "Duplicate post" : "New post"}</h2>
            <p className="flex items-center gap-1.5 text-[12.5px] text-[#5F5F5F]">
              {status === "DRAFT" && saved ? <><i className="h-1.5 w-1.5 rounded-full bg-[#1F7A3A]" />Draft saved {timeLabel(saved)}</> : status === "DRAFT" ? "Saves as a draft as you work" : `Scheduled for ${new Date(source?.scheduledAt ?? whenDate).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: tz })}${abroad ? ` ${zoneName(tz)} time` : ""}`}
            </p>
          </div>
        </header>

        {!canEdit ? (
          <div className="p-6 text-[14px]">This post is already {status.toLowerCase()} and can no longer be changed. Duplicate it to post again.</div>
        ) : (
          <>
            <div className="flex border-b border-[#E6E6E6] p-2 lg:hidden" role="tablist">
              {(["edit", "preview"] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={phoneView === v} onClick={() => setPhoneView(v)} className={`h-10 flex-1 rounded-xl text-[13.5px] font-bold transition ${phoneView === v ? "bg-[#0E0E0E] text-white" : "text-[#555]"}`}>
                  {v === "edit" ? "Edit" : `Preview${platformsShown.length ? ` · ${platformsShown.length}` : ""}`}
                </button>
              ))}
            </div>
            <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_430px]">
              <div className={`min-h-0 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 ${phoneView === "edit" ? "block" : "hidden"} lg:block`}>{form}</div>
              <aside className={`min-h-0 overflow-y-auto overscroll-contain border-[#E6E6E6] bg-[#FAFAFA] px-4 py-5 sm:px-5 lg:border-l ${phoneView === "preview" ? "block" : "hidden"} lg:block`}>{preview}</aside>
            </div>
          </>
        )}

        {canEdit && (
          <footer className="border-t border-[#E6E6E6] bg-white px-4 pt-3 sm:px-6" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
            {error && <p className="mb-2 rounded-xl bg-[#FDECEA] px-3 py-2 text-[12.5px] font-semibold text-[#8A1C1C]" role="alert">{error}</p>}
            {tiktokIds.length > 0 && <div className="mb-2"><TiktokDeclaration s={tiktok} /></div>}
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <div className="-mx-1 flex w-full min-w-0 gap-1.5 overflow-x-auto px-1 pb-1 sm:w-auto sm:flex-1 sm:pb-0">{chips}</div>
              {(status === "DRAFT" || !editing) && (
                <button type="button" disabled={busy || progress != null} onClick={() => void saveDraft()} className="h-12 flex-1 rounded-xl border border-[#E6E6E6] px-4 text-[13.5px] font-bold disabled:opacity-50 sm:h-11 sm:flex-none">Save draft</button>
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
                {mode === "schedule" && !busy && !Number.isNaN(whenDate.getTime()) && <span className="text-[12px] font-medium text-[#FFD701]">{whenDate.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", timeZone: tz })}, {zonedTimeLabel(whenDate, tz)}{abroad ? ` ${zoneName(tz)}` : ""}</span>}
              </button>
            </div>
            {problem && !error && started && !blocks.length && <p className="mt-1.5 text-[12.5px] text-[#5F5F5F]">{problem}</p>}
          </footer>
        )}
      </div>
    </div>
  );
}

/** A platform's own caption: off means it uses the main caption. */
function CaptionOverride({ platform, main, value, limit, onChange }: { platform: SchedulePlatform; main: string; value: string | undefined; limit: number; onChange: (v: string | undefined) => void }) {
  const name = PLATFORM_LABEL[platform];
  const word = platform === "youtube" ? "description" : platform === "pinterest" ? "description" : "caption";
  const own = value !== undefined;
  const length = (own ? value : main).length;
  const over = length > limit;
  if (!own) {
    return (
      <div className={`flex items-center justify-between gap-3 rounded-2xl border bg-white p-3.5 text-[12.5px] ${over ? "border-[#F3C2BC]" : "border-[#E6E6E6]"}`}>
        <span><b>{name} {word}</b><span className={`block text-[12.5px] ${over ? "font-semibold text-[#B42318]" : "text-[#5F5F5F]"}`}>{over ? `The main caption is ${length.toLocaleString("en-NG")} characters; ${name} takes ${limit.toLocaleString("en-NG")}. Write a shorter one here.` : "Uses the main caption."}</span></span>
        <button type="button" onClick={() => onChange(over ? main.slice(0, limit) : main)} className={`shrink-0 rounded-xl px-3 py-2 font-semibold ${over ? "bg-[#0E0E0E] text-white" : "border border-[#E6E6E6]"}`}>Write its own</button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#0E0E0E] bg-white p-3.5">
      <div className="flex items-center justify-between gap-2 text-[12.5px]">
        <b className="flex items-center gap-1.5"><PlatformIcon id={platform} size={13} />{name}&apos;s own {word}</b>
        <button type="button" onClick={() => onChange(undefined)} className="text-[12px] font-semibold text-[#5F5F5F] underline underline-offset-4">Use the main caption</button>
      </div>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={4} className="w-full resize-y rounded-xl border border-[#E6E6E6] px-3 py-2.5 text-[13.5px] leading-relaxed outline-none focus:border-[#0E0E0E] focus:ring-2 focus:ring-[#FFD701]/60" />
      <span className={`self-end text-[12.5px] font-semibold ${over ? "text-[#B42318]" : "text-[#858585]"}`}>{length.toLocaleString("en-NG")} / {limit.toLocaleString("en-NG")}</span>
    </div>
  );
}
