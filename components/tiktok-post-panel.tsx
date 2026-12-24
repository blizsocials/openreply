"use client";

import { useEffect, useState } from "react";

/**
 * The Post to TikTok form, built to TikTok's Content Sharing Guidelines:
 * creator info fetched fresh, audience with no default, interactions off until
 * ticked, commercial disclosure off until switched on, and the required
 * declaration above the publish buttons.
 */

export type TiktokSettings = {
  privacy: string;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  commercial: boolean;
  yourBrand: boolean;
  brandedContent: boolean;
};

export const EMPTY_TIKTOK: TiktokSettings = { privacy: "", allowComment: false, allowDuet: false, allowStitch: false, commercial: false, yourBrand: false, brandedContent: false };

type Creator = { nickname: string; avatar: string | null; privacyOptions: string[]; commentDisabled: boolean; duetDisabled: boolean; stitchDisabled: boolean; maxDurationSec: number | null };

const PRIVACY_LABEL: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Everyone",
  MUTUAL_FOLLOW_FRIENDS: "Friends",
  FOLLOWER_OF_CREATOR: "Followers",
  SELF_ONLY: "Only me",
};

const MUSIC = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
const BRANDED = "https://www.tiktok.com/legal/page/global/bc-policy/en";

/** Why the form cannot be posted yet, or null when it can. Shown on the publish buttons. */
export function tiktokBlock(s: TiktokSettings, creatorsReady: boolean, durationProblem: string | null): string | null {
  if (!creatorsReady) return "Waiting for TikTok to confirm the account can post";
  if (durationProblem) return durationProblem;
  if (!s.privacy) return "Choose who can view the TikTok post";
  if (s.commercial && !s.yourBrand && !s.brandedContent) return "You need to indicate if your content promotes yourself, a third party, or both.";
  return null;
}

export function TiktokDeclaration({ s }: { s: TiktokSettings }) {
  const link = (href: string, text: string) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{text}</a>;
  return s.commercial && s.brandedContent ? (
    <p className="text-xs text-[#444]">By posting, you agree to TikTok&apos;s {link(BRANDED, "Branded Content Policy")} and {link(MUSIC, "Music Usage Confirmation")}.</p>
  ) : (
    <p className="text-xs text-[#444]">By posting, you agree to TikTok&apos;s {link(MUSIC, "Music Usage Confirmation")}.</p>
  );
}

export function TiktokPostPanel({ connectionIds, videoSeconds, value, onChange, onReady }: {
  connectionIds: string[];
  videoSeconds: number | null;
  value: TiktokSettings;
  onChange: (s: TiktokSettings) => void;
  onReady: (ready: boolean, durationProblem: string | null) => void;
}) {
  const [creators, setCreators] = useState<Record<string, Creator | { error: string }>>({});
  const key = connectionIds.join(",");

  // Re-fetch creator info every time the form is shown for these accounts.
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => setCreators({}));
    Promise.all(key.split(",").filter(Boolean).map((id) =>
      fetch(`/api/tiktok/creator?connectionId=${encodeURIComponent(id)}`).then((r) => r.json()).then((p) => [id, p.success ? p.data : { error: p.error ?? "TikTok did not answer" }] as const)
        .catch(() => [id, { error: "TikTok did not answer. Please try again later." }] as const),
    )).then((rows) => { if (live) setCreators(Object.fromEntries(rows)); });
    return () => { live = false; };
  }, [key]);

  const list = connectionIds.map((id) => creators[id]).filter(Boolean);
  const ok = list.filter((c): c is Creator => !("error" in c));
  const errors = list.filter((c): c is { error: string } => "error" in c);
  const ready = list.length === connectionIds.length && errors.length === 0;
  // Every ticked account must allow an option for it to be offered.
  const options = ok.length ? ok.map((c) => c.privacyOptions).reduce((a, b) => a.filter((x) => b.includes(x))) : [];
  const commentOff = ok.some((c) => c.commentDisabled);
  const duetOff = ok.some((c) => c.duetDisabled);
  const stitchOff = ok.some((c) => c.stitchDisabled);
  const maxSec = ok.map((c) => c.maxDurationSec).filter((n): n is number => !!n).reduce((a, b) => Math.min(a, b), Infinity);
  const durationProblem = videoSeconds != null && Number.isFinite(maxSec) && videoSeconds > maxSec
    ? `This video is ${Math.round(videoSeconds)} seconds. This TikTok account can post videos up to ${maxSec} seconds.`
    : null;

  useEffect(() => { onReady(ready, durationProblem); }, [ready, durationProblem, onReady]);

  const set = (patch: Partial<TiktokSettings>) => {
    const next = { ...value, ...patch };
    // Branded content cannot be private: move the audience off "Only me" and say so.
    if (next.commercial && next.brandedContent && next.privacy === "SELF_ONLY") next.privacy = "";
    if (!next.commercial) { next.yourBrand = false; next.brandedContent = false; }
    onChange(next);
  };
  const branded = value.commercial && value.brandedContent;

  return (
    <div className="grid gap-3 rounded-xl border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-xs uppercase tracking-wide text-[#444]">Post to TikTok</b>
        {ok.map((c) => (
          <span key={c.nickname} className="flex items-center gap-1.5 rounded-full bg-[#F1EFE8] px-2 py-0.5 text-xs font-semibold">
            {c.avatar && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.avatar} alt="" className="h-5 w-5 rounded-full" />
            )}
            {c.nickname}
          </span>
        ))}
        {!ready && !errors.length && <span className="text-xs text-muted">Checking the TikTok account…</span>}
      </div>
      {errors.map((e, i) => <p key={i} className="text-xs" style={{ color: "#B42318" }}>{e.error}</p>)}
      {durationProblem && <p className="text-xs" style={{ color: "#B42318" }}>{durationProblem}</p>}

      <label className="grid gap-1 text-xs font-semibold text-[#444]">
        Who can view this video
        <select
          value={value.privacy}
          onChange={(e) => set({ privacy: e.target.value })}
          disabled={!ready}
          className="h-9 rounded-lg border border-border bg-white px-2 text-[13px] font-medium"
        >
          <option value="" disabled>Choose who can view</option>
          {options.map((o) => (
            <option key={o} value={o} disabled={branded && o === "SELF_ONLY"} title={branded && o === "SELF_ONLY" ? "Branded content visibility cannot be set to private." : undefined}>
              {PRIVACY_LABEL[o] ?? o}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="flex flex-wrap gap-4 text-[13px]">
        <legend className="mb-1 text-xs font-semibold text-[#444]">Allow users to</legend>
        {([["allowComment", "Comment", commentOff], ["allowDuet", "Duet", duetOff], ["allowStitch", "Stitch", stitchOff]] as const).map(([k, label, off]) => (
          <label key={k} className={`flex items-center gap-1.5 ${off ? "opacity-40" : ""}`} title={off ? "Turned off in this creator's TikTok settings" : undefined}>
            <input type="checkbox" checked={!off && value[k]} disabled={off || !ready} onChange={(e) => set({ [k]: e.target.checked })} />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-2">
        <label className="flex items-center justify-between gap-2 text-[13px] font-semibold">
          Disclose video content
          <input type="checkbox" role="switch" checked={value.commercial} disabled={!ready} onChange={(e) => set({ commercial: e.target.checked })} />
        </label>
        <p className="text-xs text-muted">Turn on to disclose that this video promotes goods or services in exchange for something of value.</p>
        {value.commercial && (
          <div className="grid gap-2 rounded-lg bg-[#FAFAF7] p-2.5 text-[13px]">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={value.yourBrand} onChange={(e) => set({ yourBrand: e.target.checked })} />
              <span><b>Your brand</b><span className="block text-xs text-muted">You are promoting yourself or your own business.</span></span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={value.brandedContent} onChange={(e) => set({ brandedContent: e.target.checked })} />
              <span><b>Branded content</b><span className="block text-xs text-muted">You are promoting another brand or a third party.</span></span>
            </label>
            {(value.yourBrand || value.brandedContent) && (
              <p className="text-xs font-semibold">
                {value.brandedContent ? "Your photo/video will be labeled as 'Paid partnership'" : "Your photo/video will be labeled as 'Promotional content'"}
              </p>
            )}
            {branded && <p className="text-xs text-muted">Branded content visibility cannot be set to private.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
