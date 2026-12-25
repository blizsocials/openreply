"use client";

import { useState } from "react";
import { upload as blobUpload } from "@vercel/blob/client";

type Row = { name: string; size: number; progress: number; url?: string; error?: string };

// Upload many videos in one go. Each one is stored and its link kept on this
// page, so a series can be scheduled from the links without opening the
// composer thirty times. Nothing is posted or scheduled from here.
export default function BulkUploadPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);

  async function start(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files]
      .filter((f) => f.type.startsWith("video/") || /\.(mp4|mov)$/i.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const initial: Row[] = list.map((f) => ({ name: f.name, size: f.size, progress: 0 }));
    setRows(initial);
    setRunning(true);
    const done: Row[] = [...initial];
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      const update = (patch: Partial<Row>) => {
        done[i] = { ...done[i], ...patch };
        setRows([...done]);
      };
      if (file.size > 300 * 1024 * 1024) {
        update({ error: "Over 300 MB" });
        continue;
      }
      try {
        const result = await blobUpload(`videos/${file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`, file, {
          access: "public",
          handleUploadUrl: "/api/blob-upload",
          contentType: file.type || "video/mp4",
          onUploadProgress: (e) => update({ progress: Math.round(e.percentage) }),
        });
        update({ url: result.url, progress: 100 });
      } catch (e) {
        update({ error: e instanceof Error ? e.message : "Upload failed" });
      }
    }
    try {
      window.sessionStorage.setItem("bulk-upload", JSON.stringify(done.map(({ name, url }) => ({ name, url }))));
    } catch {}
    setRunning(false);
  }

  const finished = rows.filter((r) => r.url).length;
  const failed = rows.filter((r) => r.error).length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="panel p-5 sm:p-6">
        <h1 className="text-xl font-bold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Upload a video series</h1>
        <p className="mt-1 text-sm text-muted">
          Choose all the videos at once. They upload one after another, in file name order, and stay ready for scheduling. Keep this page open until every row says Ready.
        </p>
        <label className={`mt-5 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 text-center ${running ? "pointer-events-none border-border opacity-60" : "border-[#CFCBBF] bg-[#FAF9F5] hover:border-[#0E0E0E]"}`}>
          <span className="text-[15px] font-semibold">{running ? "Uploading…" : "Choose videos"}</span>
          <span className="mt-1 text-[13px] text-muted">MP4 or MOV, up to 300 MB each</span>
          <input type="file" accept="video/mp4,video/quicktime" multiple className="sr-only" disabled={running} onChange={(e) => start(e.target.files)} />
        </label>
      </section>

      {rows.length > 0 && (
        <section className="panel p-5 sm:p-6" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold" style={{ fontFamily: "var(--font-display)" }}>
              {finished} of {rows.length} ready
            </h2>
            {failed > 0 && <p className="text-sm text-error">{failed} could not upload</p>}
          </div>
          <ul className="mt-4 divide-y divide-border" id="bulk-upload-rows">
            {rows.map((r) => (
              <li key={r.name} className="py-3" data-url={r.url ?? ""} data-name={r.name}>
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium">{r.name}</span>
                  <span className={`shrink-0 text-[13px] font-semibold ${r.error ? "text-error" : r.url ? "text-[#1E7B3A]" : "text-muted"}`}>
                    {r.error ? r.error : r.url ? "Ready" : `${r.progress}%`}
                  </span>
                </div>
                {!r.url && !r.error && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#ECEAE3]">
                    <div className="h-full bg-[#0E0E0E] transition-[width]" style={{ width: `${r.progress}%` }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
