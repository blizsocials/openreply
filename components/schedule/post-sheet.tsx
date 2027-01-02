"use client";

import { useEffect, useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { plainReason } from "@/lib/publishing/reasons";
import { CONFIRMED, unsureKeys } from "@/lib/publishing/send-once";
import { PostThumb } from "./calendar";
import { captionFor, formatFor } from "@/lib/schedule/platform-settings";
import { LAGOS, zonedTimeLabel, zoneName } from "@/lib/schedule/time-zone";
import { PLATFORM_LABEL, postPlatforms, STATUS, timeLabel, toLocalInput, upcomingBest, type BestSlot, type Channel, type Post } from "./types";

/**
 * Blizsocials Schedule: one post's details and actions. A bottom sheet on
 * phones, a side panel on computers. Moving a post works here by tapping,
 * since phones cannot drag on the calendar.
 */

export function postLinks(post: Post, channelOf: Map<string, Channel>): Array<{ href: string; label: string; platform: string }> {
  const links: Array<{ href: string; label: string; platform: string }> = [];
  if (post.permalink) links.push({ href: post.permalink, label: "Instagram", platform: "instagram" });
  if (post.facebookPostId && /^\d+_\d+$/.test(post.facebookPostId)) links.push({ href: `https://www.facebook.com/${post.facebookPostId}`, label: "Facebook", platform: "facebook" });
  for (const [connectionId, externalId] of Object.entries(post.externalPostIds ?? {})) {
    const platform = channelOf.get(connectionId)?.platform;
    if (!externalId || !platform || externalId === CONFIRMED) continue;
    if (platform === "linkedin") links.push({ href: `https://www.linkedin.com/feed/update/${externalId}/`, label: "LinkedIn", platform });
    if (platform === "youtube") links.push({ href: `https://youtu.be/${externalId}`, label: "YouTube", platform });
    if (platform === "threads" && externalId.startsWith("http")) links.push({ href: externalId, label: "Threads", platform });
    if (platform === "x" && !externalId.startsWith("buffer:")) links.push({ href: externalId.startsWith("http") ? externalId : `https://x.com/i/status/${externalId}`, label: "X", platform });
    if (platform === "tiktok" && externalId.startsWith("http")) links.push({ href: externalId, label: "TikTok", platform });
    if (platform === "google_business" && externalId.startsWith("http")) links.push({ href: externalId, label: "Google Business", platform });
    if (platform === "pinterest") links.push({ href: `https://www.pinterest.com/pin/${externalId}/`, label: "Pinterest", platform });
  }
  return links;
}

const TIKTOK_NAMES: Record<string, string> = { PROCESSING_UPLOAD: "processing the video", PROCESSING_DOWNLOAD: "processing the video", SEND_TO_USER_INBOX: "sent to the TikTok inbox", PUBLISH_COMPLETE: "live on TikTok", FAILED: "TikTok could not post it" };

export default function PostSheet({
  post,
  who,
  channelOf,
  best,
  timeZone = LAGOS,
  onClose,
  onEdit,
  onDuplicate,
  onMove,
  onRetry,
  onDelete,
  onStopRepeat,
}: {
  post: Post;
  who: string;
  channelOf: Map<string, Channel>;
  best: BestSlot[];
  timeZone?: string;
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onMove: (at: Date) => Promise<void>;
  onRetry: (live: Record<string, boolean>) => Promise<void>;
  onDelete: () => Promise<void>;
  onStopRepeat: () => Promise<void>;
}) {
  const s = STATUS[post.status] ?? STATUS.SCHEDULED;
  const at = new Date(post.scheduledAt);
  const [moving, setMoving] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const [when, setWhen] = useState(() => toLocalInput(at.getTime() > openedAt ? at : new Date(openedAt + 3600_000)));
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reviewedDestinations, setReviewedDestinations] = useState(false);
  const [confirmedTimely, setConfirmedTimely] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState(false);
  const [tiktok, setTiktok] = useState<string | null>(null);
  const platforms = postPlatforms(post, channelOf);
  const links = postLinks(post, channelOf);
  const unsure = post.status === "FAILED" ? unsureKeys(post.externalPostIds) : [];
  const [live, setLive] = useState<Record<string, boolean>>({});
  const destinations = [
    ...(post.platforms ?? []).filter((pl) => pl === "instagram" || pl === "facebook").map((pl) => ({
      key: pl,
      name: PLATFORM_LABEL[pl] ?? pl,
      recorded: pl === "instagram" ? !!post.permalink : !!post.facebookPostId,
    })),
    ...(post.socialConnectionIds ?? []).map((id) => {
      const channel = channelOf.get(id);
      return {
        key: id,
        name: channel ? `${PLATFORM_LABEL[channel.platform] ?? channel.platform}, ${channel.name}` : "Connected account",
        recorded: !!post.externalPostIds?.[id],
      };
    }),
  ];
  const editable = post.status === "DRAFT" || post.status === "SCHEDULED";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(name: string, fn: () => Promise<void>) {
    setBusy(name);
    try { await fn(); } finally { setBusy(null); }
  }

  async function checkTiktok() {
    setTiktok("Checking…");
    const p = await fetch(`/api/tiktok/status?postId=${post.id}`).then((r) => r.json()).catch(() => null);
    const rows = (p?.success ? p.data : []) as Array<{ name: string; status: string; reason: string | null }>;
    setTiktok(rows.length ? rows.map((r) => `${r.name}: ${TIKTOK_NAMES[r.status] ?? r.status}${r.reason ? ` (${r.reason})` : ""}`).join(". ") : "TikTok did not answer");
  }

  const btn = "flex h-12 items-center justify-center gap-2 rounded-xl px-4 text-[13.5px] font-bold transition active:scale-[0.98] disabled:opacity-50 sm:h-11";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end" role="dialog" aria-modal="true" aria-label="Post details">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-[#0E0E0E]/45" />
      <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[26px] bg-white shadow-[0_-20px_60px_-20px_#0007] sm:m-3 sm:max-h-none sm:w-[420px] sm:rounded-[22px]">
        <div className="flex justify-center pt-2.5 sm:hidden"><span className="h-1.5 w-10 rounded-full bg-[#DAD6CB]" /></div>
        <header className="flex items-start gap-3 px-5 pb-3 pt-3 sm:pt-5">
          <PostThumb post={post} size={56} />
          <div className="min-w-0 flex-1">
            <span className="inline-block rounded-full px-2.5 py-0.5 text-[12px] font-bold" style={{ background: s.bg, color: s.color }}>{s.label}</span>
            <p className="mt-1 text-[15px] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
              {post.status === "DRAFT" ? "Draft, not scheduled" : at.toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" })}
            </p>
            {post.status !== "DRAFT" && <p className="text-[12.5px] text-[#5F5F5F]">{timeLabel(at)} Lagos time{timeZone !== LAGOS ? `, ${zonedTimeLabel(at, timeZone)} in ${zoneName(timeZone)}` : ""} · {who}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="hidden h-9 w-9 items-center justify-center rounded-xl border border-[#E6E6E6] sm:flex">✕</button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
          {platforms.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {platforms.map((pl) => (
                <span key={pl} className="flex items-center gap-1.5 rounded-full bg-[#F5F5F5] px-2.5 py-1 text-[12px] font-semibold"><PlatformIcon id={pl} size={13} />{PLATFORM_LABEL[pl]}</span>
              ))}
            </div>
          )}

          {post.status === "FAILED" && post.errorMessage && (
            <p className="mb-3 rounded-xl bg-[#FDECEA] px-3.5 py-3 text-[13px] leading-relaxed text-[#8A1C1C]"><b>What went wrong:</b> {plainReason(post.errorMessage)}</p>
          )}
          {post.status !== "FAILED" && post.errorMessage && (
            <p className="mb-3 rounded-xl bg-[#FFF1D6] px-3.5 py-3 text-[13px] leading-relaxed text-[#7A4A05]">{post.errorMessage}</p>
          )}

          {post.status === "PUBLISHED" && post.results && (
            <div className="mb-3 grid grid-cols-3 gap-2" aria-label="Results">
              {([["Reach", post.results.reach], ["Views", post.results.views], ["Likes", post.results.likes], ["Comments", post.results.comments], ["Saves", post.results.saves], ["Shares", post.results.shares]] as const).filter(([, v]) => v != null).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-[#F5F5F5] px-3 py-2"><b className="block text-[17px] leading-tight" style={{ fontFamily: "var(--font-display)" }}>{Number(v).toLocaleString("en-NG")}</b><span className="text-[12px] font-semibold text-[#5F5F5F]">{k}</span></div>
              ))}
              {post.results.fetchedAt && <p className="col-span-3 text-[12px] text-[#858585]">Instagram results, measured {new Date(post.results.fetchedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}. They update once a day.</p>}
            </div>
          )}
          {post.status === "PUBLISHED" && !post.results && postPlatforms(post, channelOf).includes("instagram") && <p className="mb-3 text-[12px] text-[#5F5F5F]">Instagram results show here within a day of posting.</p>}
          {post.approval?.status === "CHANGES" && (
            <p className="mb-3 rounded-xl bg-[#FDECEA] px-3.5 py-3 text-[13px] leading-relaxed text-[#5C1414]"><b>The client asked for changes.</b>{post.approval.note ? <> “{post.approval.note}”</> : null}</p>
          )}
          {post.approval?.status === "APPROVED" && <p className="mb-3 rounded-xl bg-[#E7F5EA] px-3.5 py-2.5 text-[13px] font-semibold text-[#1F5A2E]">✓ The client approved this post</p>}
          {post.teamNote && <p className="mb-3 rounded-xl border border-dashed border-[#D2D2D2] px-3.5 py-2.5 text-[13px] leading-relaxed"><b>Team note:</b> {post.teamNote}</p>}

          <p className="whitespace-pre-line rounded-2xl bg-[#FAFAFA] p-3.5 text-[13.5px] leading-relaxed">{post.caption || <span className="text-[#858585]">No caption</span>}</p>
          {platforms.filter((pl) => post.platformSettings?.captions?.[pl]?.trim()).map((pl) => (
            <details key={pl} className="mt-2 rounded-xl border border-[#E6E6E6] px-3.5 py-2.5 text-[13px]">
              <summary className="flex cursor-pointer items-center gap-1.5 font-semibold"><PlatformIcon id={pl} size={13} />{PLATFORM_LABEL[pl]} has its own caption</summary>
              <p className="mt-2 whitespace-pre-line leading-relaxed">{captionFor(post.caption, post.platformSettings, pl)}</p>
            </details>
          ))}
          {(formatFor(post.platformSettings, "instagram") === "STORY" || formatFor(post.platformSettings, "facebook") === "STORY") && (
            <p className="mt-2 text-[12.5px] text-[#5F5F5F]">Goes out as a Story on {[formatFor(post.platformSettings, "instagram") === "STORY" && platforms.includes("instagram") ? "Instagram" : "", formatFor(post.platformSettings, "facebook") === "STORY" && platforms.includes("facebook") ? "Facebook" : ""].filter(Boolean).join(" and ")}.</p>
          )}
          {post.platformSettings?.instagram?.firstComment && <p className="mt-2 text-[12.5px] text-[#5F5F5F]"><b className="text-[#0E0E0E]">First comment:</b> {post.platformSettings.instagram.firstComment}</p>}
          {post.platformSettings?.instagram?.trial ? <p className="mt-1 text-[12.5px] text-[#5F5F5F]"><b className="text-[#0E0E0E]">Trial reel:</b> {post.platformSettings.instagram.trial === "SS_PERFORMANCE" ? "shared with followers if it does well" : "the team decides in the Instagram app"}</p> : null}
          {post.platformSettings?.instagram?.collaborators?.length ? <p className="mt-1 text-[12.5px] text-[#5F5F5F]"><b className="text-[#0E0E0E]">Collaborators:</b> {post.platformSettings.instagram.collaborators.map((u) => `@${u}`).join(", ")}</p> : null}
          {platforms.includes("pinterest") && post.platformSettings?.pinterest?.boardName && <p className="mt-1 text-[12.5px] text-[#5F5F5F]"><b className="text-[#0E0E0E]">Pinterest board:</b> {post.platformSettings.pinterest.boardName}{post.platformSettings.pinterest.link ? `, links to ${post.platformSettings.pinterest.link}` : ""}</p>}
          {post.tags?.length ? <div className="mt-3 flex flex-wrap gap-1.5">{post.tags.map((t) => <span key={t} className="rounded-full bg-[#0E0E0E] px-2.5 py-1 text-[12.5px] font-semibold text-white">{t}</span>)}</div> : null}
          {post.repeatEveryDays ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#F5F5F5] px-3.5 py-2.5 text-[12.5px]">
              <span>↻ Repeats every {post.repeatEveryDays === 7 ? "week" : `${post.repeatEveryDays} days`}{post.repeatUntil ? ` until ${new Date(post.repeatUntil).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}` : ""}</span>
              <button type="button" disabled={!!busy} onClick={() => void run("stop", onStopRepeat)} className="shrink-0 font-bold underline underline-offset-4 disabled:opacity-50">{busy === "stop" ? "Stopping…" : "Stop repeating"}</button>
            </div>
          ) : null}
          {post.youtubeTitle && <p className="mt-2 text-[12.5px] text-[#5F5F5F]"><b className="text-[#0E0E0E]">YouTube title:</b> {post.youtubeTitle}</p>}

          {links.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {links.map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center gap-1.5 rounded-xl border border-[#E6E6E6] px-3 text-[12.5px] font-bold">
                  <PlatformIcon id={l.platform as "instagram"} size={14} />View on {l.label} ↗
                </a>
              ))}
            </div>
          )}
          {post.status === "FAILED" && (
            <section className="mt-4 rounded-2xl border border-[#E8D39A] bg-[#FFFBEE] p-3.5" aria-label="Retry review">
              <h3 className="text-[14px] font-bold">Check before trying again</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#5F5140]">A missing saved result does not prove the post stayed offline. Check every selected account. This will send the remaining destinations now, even if the original scheduled time has passed.</p>
              <ul className="mt-3 space-y-1.5">
                {destinations.map((d) => (
                  <li key={d.key} className="flex items-start justify-between gap-3 rounded-lg bg-white px-2.5 py-2 text-[12.5px]">
                    <span className="font-semibold">{d.name}</span>
                    <span className={d.recorded ? "text-[#1F7A3A]" : "text-[#8A5600]"}>{d.recorded ? "Result recorded" : unsure.includes(d.key) ? "Needs your answer below" : "No saved result. Check the account."}</span>
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex items-start gap-2 text-[12.5px] leading-relaxed">
                <input type="checkbox" checked={reviewedDestinations} onChange={(e) => { setReviewedDestinations(e.target.checked); setConfirmRetry(false); }} className="mt-0.5" />
                <span>I checked every selected account for this post.</span>
              </label>
              <label className="mt-2 flex items-start gap-2 text-[12.5px] leading-relaxed">
                <input type="checkbox" checked={confirmedTimely} onChange={(e) => { setConfirmedTimely(e.target.checked); setConfirmRetry(false); }} className="mt-0.5" />
                <span>The caption and offer are still timely to send now.</span>
              </label>
            </section>
          )}
          {post.status === "PUBLISHED" && platforms.includes("tiktok") && (
            <div className="mt-3 text-[12.5px]">{tiktok ? <p className="text-[#5F5F5F]">{tiktok}</p> : <button type="button" onClick={() => void checkTiktok()} className="font-bold underline underline-offset-4">Check TikTok status</button>}</div>
          )}

          {post.status === "SCHEDULED" && moving && (
            <div className="mt-4 rounded-2xl border border-[#E6E6E6] p-3.5">
              <p className="mb-2 text-[12px] font-bold text-[#444]">Move to</p>
              <div className="flex flex-wrap gap-2">
                {upcomingBest(best, new Date(), 3).map((d) => (
                  <button key={d.toISOString()} type="button" onClick={() => setWhen(toLocalInput(d))} className={`min-h-11 rounded-xl border px-3 text-left text-[12.5px] font-semibold leading-tight ${when === toLocalInput(d) ? "border-[#0E0E0E] bg-[#FFF6C2]" : "border-[#E6E6E6]"}`}>
                    {d.toLocaleDateString("en-NG", { weekday: "short", day: "numeric" })}, {timeLabel(d)}<span className="block text-[12.5px] text-[#7A6300]">★ Best time</span>
                  </button>
                ))}
                <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="New date and time" className="min-h-11 flex-1 rounded-xl border border-[#E6E6E6] px-3 text-[13px] font-semibold" />
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => setMoving(false)} className={`${btn} flex-1 border border-[#E6E6E6]`}>Cancel</button>
                <button type="button" disabled={!!busy || new Date(when).getTime() < openedAt + 60_000} onClick={() => void run("move", async () => { await onMove(new Date(when)); setMoving(false); })} className={`${btn} flex-[2] bg-[#0E0E0E] text-white`}>{busy === "move" ? "Moving…" : "Move post"}</button>
              </div>
            </div>
          )}
        </div>

        <footer className="border-t border-[#E6E6E6] px-5 pt-3" style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}>
          {confirmDelete ? (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] font-semibold">{post.status === "DRAFT" ? "Delete this draft? It cannot be brought back." : "Cancel this post? It will not go out, and it cannot be brought back."}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className={`${btn} flex-1 border border-[#E6E6E6]`}>Keep it</button>
                <button type="button" disabled={!!busy} onClick={() => void run("delete", onDelete)} className={`${btn} flex-1 bg-[#B42318] text-white`}>{busy === "delete" ? "Removing…" : post.status === "DRAFT" ? "Delete draft" : "Cancel post"}</button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {editable && <button type="button" onClick={onEdit} className={`${btn} col-span-2 bg-[#0E0E0E] text-white`}>{post.status === "DRAFT" ? "Continue editing" : "Edit post"}</button>}
              {unsure.length > 0 && <div className="col-span-2 grid gap-3 rounded-2xl border border-[#E6E6E6] p-3.5">{unsure.map((key, i) => { const c = channelOf.get(key), name = c ? `${PLATFORM_LABEL[c.platform] ?? c.platform}, ${c.name}` : PLATFORM_LABEL[key as keyof typeof PLATFORM_LABEL] ?? [...(post.errorMessage ?? "").matchAll(/Could not confirm ([^.]+)\./g)][i]?.[1] ?? "the account"; return <div key={key} role="group" aria-label={name}><p className="mb-2 text-[13.5px] font-medium">Is it on {name}?</p><div className="grid grid-cols-2 gap-2">{([[true, "Yes, it is there"], [false, "No, send it"]] as const).map(([v, t]) => <button key={t} type="button" aria-pressed={live[key] === v} onClick={() => { setLive({ ...live, [key]: v }); setConfirmRetry(false); }} className={`h-11 rounded-xl border text-[13.5px] font-medium ${live[key] === v ? "border-[#0E0E0E] bg-[#0E0E0E] text-white" : "border-[#D6D6D6] bg-white hover:border-[#0E0E0E]"}`}>{t}</button>)}</div></div>; })}</div>}
              {post.status === "FAILED" && <button type="button" disabled={!!busy || !reviewedDestinations || !confirmedTimely || unsure.some((k) => live[k] === undefined)} onClick={() => confirmRetry ? void run("retry", () => onRetry(live)) : setConfirmRetry(true)} className={`${btn} col-span-2 bg-[#0E0E0E] text-[#FFD701]`}>{busy === "retry" ? "Saving" : confirmRetry ? "Confirm: send remaining now" : "Review retry"}</button>}
              {post.status === "FAILED" && confirmRetry && <button type="button" onClick={() => setConfirmRetry(false)} className={`${btn} col-span-2 border border-[#E6E6E6]`}>Go back</button>}
              {post.status === "SCHEDULED" && !moving && <button type="button" onClick={() => setMoving(true)} className={`${btn} border border-[#E6E6E6]`}>Move</button>}
              <button type="button" onClick={onDuplicate} className={`${btn} border border-[#E6E6E6] ${post.status === "SCHEDULED" ? "" : post.status === "PUBLISHED" || post.status === "PUBLISHING" ? "col-span-2" : ""}`}>Duplicate</button>
              {(post.status === "DRAFT" || post.status === "SCHEDULED" || post.status === "FAILED") && (
                <button type="button" onClick={() => setConfirmDelete(true)} className={`${btn} ${post.status === "SCHEDULED" ? "col-span-2" : ""} text-[#B42318]`}>{post.status === "DRAFT" ? "Delete draft" : post.status === "FAILED" ? "Remove" : "Cancel post"}</button>
              )}
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
