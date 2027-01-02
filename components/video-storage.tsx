"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

type Status = { connected: boolean; email?: string; error?: string; cloudflare?: boolean; space?: { used: number; limit: number | null; percent: number | null } };

const gb = (bytes: number) => `${(bytes / 1e9).toLocaleString("en-NG", { maximumFractionDigits: 1 })} GB`;

const NOTICE: Record<string, string> = {
  connected: "Google Drive is connected. New videos now go there.",
  denied: "Google Drive was not approved, so nothing changed.",
  not_allowed: "Only an owner or admin can connect Google Drive.",
  not_configured: "Google sign-in is not set up on this tool yet.",
  invalid: "That approval page had expired. Press Connect again.",
  failed: "Google Drive could not connect.",
};

/** Where scheduled videos are kept, and how full it is. */
export function VideoStorage({ canManage }: { canManage: boolean }) {
  const query = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [key, setKey] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/drive/status")
      .then((r) => r.json())
      .then((p) => live && (p.success ? setStatus(p.data) : setFailed(true)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  async function copyKey() {
    try {
      const p = await fetch("/api/drive/delivery-key").then((r) => r.json());
      if (!p.success) throw new Error();
      try {
        await navigator.clipboard.writeText(p.data.key);
        setCopied("yes");
      } catch {
        // Some browsers block copying: show the key to copy by hand.
        setKey(p.data.key);
      }
    } catch {
      setCopied("no");
    }
  }

  const result = query.get("drive");
  const reason = query.get("reason");
  const percent = status?.space?.percent ?? null;
  const tone = percent !== null && percent >= 95 ? "bg-[#C62828]" : percent !== null && percent >= 80 ? "bg-[#CA8A04]" : "bg-[#0E0E0E]";

  return (
    <section id="video-storage" className="space-y-4 rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Video storage</h2>
          <p className="mt-1 break-words text-sm text-muted">
            {failed ? "Could not check the storage. Refresh the page." : !status ? "Checking…" : status.connected ? `Google Drive, ${status.email}` : "Google Drive is not connected yet."}
          </p>
        </div>
        {canManage && status && (
          <a href="/api/connect/gdrive/start" className={`inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold ${status.connected && !status.error ? "border border-border" : "bg-[#0E0E0E] text-white"}`}>
            {status.connected ? "Connect again" : "Connect Google Drive"}
          </a>
        )}
      </div>

      {result && NOTICE[result] && (
        <p role="status" className={`text-sm ${result === "connected" ? "text-[#1E7B3A]" : "text-error"}`}>
          {NOTICE[result]} {result === "failed" && reason}
        </p>
      )}
      {status?.error && <p className="text-sm text-error">{status.error}</p>}

      {status?.space && (
        <div>
          {percent !== null && (
            <div className="h-2 overflow-hidden rounded-full bg-[#ECEAE3]" role="progressbar" aria-label="Drive space used" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full ${tone}`} style={{ width: `${Math.max(1, Math.min(100, percent))}%` }} />
            </div>
          )}
          <p className="mt-2 text-sm">
            {gb(status.space.used)} used{status.space.limit ? ` of ${gb(status.space.limit)} (${percent}%)` : ""}
          </p>
          <p className="mt-1 text-xs text-muted">Each video is deleted from Drive a day after its last post goes live. Keep your own copy of anything you may need again.</p>
        </div>
      )}

      {status?.connected && status.cloudflare !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-sm">{status.cloudflare ? "Videos reach Instagram through Cloudflare." : "Cloudflare delivery needs its key."}</p>
          {canManage && !status.cloudflare && (
            <button type="button" onClick={copyKey} className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-semibold">
              {copied === "yes" ? "Copied" : "Copy the key"}
            </button>
          )}
          {copied === "no" && <p role="alert" className="w-full text-sm text-error">Could not get the key. Try again.</p>}
          {key && (
            <label className="w-full text-sm">
              Click the box, then press Ctrl+C
              <input readOnly autoFocus value={key} onFocus={(e) => e.currentTarget.select()} onClick={(e) => e.currentTarget.select()} className="mt-2 min-h-11 w-full rounded-lg border border-border bg-white px-3 font-mono text-sm" />
            </label>
          )}
        </div>
      )}
    </section>
  );
}
