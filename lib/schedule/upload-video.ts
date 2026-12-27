import { upload as blobUpload } from "@vercel/blob/client";

/**
 * Sends a video (or ad picture) from the browser to storage and returns its
 * link. With Google Drive connected it goes there in small pieces; a dropped
 * connection waits and carries on from the last piece Google has, even after
 * the page was closed, if the same file is chosen again.
 */

/** Google wants pieces in multiples of 256 KB. Small enough for a slow line. */
const PIECE = 2 * 1024 * 1024;
const PIECE_TIMEOUT_MS = 4 * 60_000;
/** Give up only after this long with no progress at all. */
const PATIENCE_MS = 15 * 60_000;

type Started = { connectionId: string; fileId: string; uploadUrl: string };

/** How many bytes Google already holds, read from its Range answer ("bytes=0-524287"). */
export function bytesHeld(range: string | null): number {
  const m = range?.match(/^bytes=0-(\d+)$/);
  return m ? Number(m[1]) + 1 : 0;
}

const memory = {
  key: (f: File) => `bliz.upload:${f.name}:${f.size}:${f.lastModified}`,
  get(f: File): Started | null {
    try {
      const saved = JSON.parse(window.localStorage.getItem(this.key(f)) ?? "null") as (Started & { at: number }) | null;
      return saved && Date.now() - saved.at < 6 * 86_400_000 ? saved : null;
    } catch {
      return null;
    }
  },
  set(f: File, s: Started) {
    try {
      window.localStorage.setItem(this.key(f), JSON.stringify({ ...s, at: Date.now() }));
    } catch {}
  },
  clear(f: File) {
    try {
      window.localStorage.removeItem(this.key(f));
    } catch {}
  },
};

/** One request to Google with live progress. fetch() cannot report upload progress. */
function put(url: string, range: string, body: Blob | null, onSent: (bytes: number) => void): Promise<{ status: number; held: number }> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.timeout = PIECE_TIMEOUT_MS;
    x.setRequestHeader("Content-Range", range);
    x.upload.onprogress = (e) => onSent(e.loaded);
    x.onload = () => resolve({ status: x.status, held: bytesHeld(x.getResponseHeader("Range")) });
    x.onerror = () => reject(new Error("network"));
    x.ontimeout = () => reject(new Error("network"));
    x.send(body);
  });
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sendToDrive(file: File, uploadUrl: string, onProgress: (percent: number) => void): Promise<"done" | "expired"> {
  let sent = 0;
  let known = false;
  let lastGood = Date.now();
  let tries = 0;
  for (;;) {
    try {
      // First, and after any failure, ask Google what it already holds.
      const r = known
        ? await put(uploadUrl, `bytes ${sent}-${Math.min(sent + PIECE, file.size) - 1}/${file.size}`, file.slice(sent, sent + PIECE), (n) => onProgress(Math.min(99, Math.floor(((sent + n) / file.size) * 100))))
        : await put(uploadUrl, `bytes */${file.size}`, null, () => {});
      if (r.status === 200 || r.status === 201) return "done";
      if (r.status === 404 || r.status === 410) return "expired";
      if (r.status !== 308) throw new Error("network");
      if (r.held > sent || !known) lastGood = Date.now();
      sent = r.held;
      known = true;
      tries = 0;
      onProgress(Math.min(99, Math.floor((sent / file.size) * 100)));
    } catch {
      if (Date.now() - lastGood > PATIENCE_MS) throw new Error("The connection dropped for too long. Choose the same video again and it will carry on from where it stopped.");
      known = false;
      await pause(Math.min(30_000, 1000 * 2 ** tries++));
    }
  }
}

export async function uploadVideo(file: File, options: { instagramAccountId?: string | null; onProgress?: (percent: number) => void } = {}): Promise<string> {
  const onProgress = options.onProgress ?? (() => {});
  const type = file.type || (/\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4");
  for (let attempt = 0; attempt < 2; attempt++) {
    let started = memory.get(file);
    if (!started) {
      const res = await fetch("/api/drive/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, type, size: file.size, instagramAccountId: options.instagramAccountId ?? null }),
      });
      const p = await res.json().catch(() => ({ error: "Upload failed" }));
      if (!p.success) throw new Error(p.error ?? "Upload failed");
      if (!p.data.drive) {
        const r = await blobUpload(`videos/${file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`, file, { access: "public", handleUploadUrl: "/api/blob-upload", contentType: type, onUploadProgress: (e) => onProgress(Math.round(e.percentage)) });
        return r.url;
      }
      started = p.data as Started;
      memory.set(file, started);
    }
    if ((await sendToDrive(file, started.uploadUrl, onProgress)) === "expired") {
      memory.clear(file);
      continue;
    }
    const check = await fetch(`/api/drive/upload?${new URLSearchParams({ connection: started.connectionId, file: started.fileId, size: String(file.size) })}`);
    const p = await check.json().catch(() => ({ error: "Could not check the upload. Try again." }));
    if (check.status !== 409 && !p.success) throw new Error(p.error ?? "Could not check the upload. Try again.");
    memory.clear(file);
    if (p.success) {
      onProgress(100);
      return p.data.url as string;
    }
  }
  throw new Error("The video did not arrive whole. Choose it again.");
}
