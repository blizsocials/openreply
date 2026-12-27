import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@vercel/blob/client", () => ({ upload: vi.fn(async () => ({ url: "https://x.public.blob.vercel-storage.com/a.mp4" })) }));
vi.stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
vi.stubEnv("NEXTAUTH_URL", "https://automations.example.com");
import { driveVideoUrl, readDriveVideoUrl } from "@/lib/schedule/drive-link";
import { isOwnVideoUrl } from "@/lib/schedule/video-hosts";
import { shouldWarn } from "@/lib/publishing/drive-space";
import { bytesHeld, uploadVideo } from "@/lib/schedule/upload-video";

describe("Drive video links", () => {
  const url = driveVideoUrl("connection1", "driveFile_123");
  it("round trips and is accepted as ours", () => {
    expect(readDriveVideoUrl(url)).toEqual({ connectionId: "connection1", fileId: "driveFile_123" });
    expect(isOwnVideoUrl(url)).toBe(true);
    expect(isOwnVideoUrl("https://abc.public.blob.vercel-storage.com/a.mp4")).toBe(true);
  });
  it("refuses changed files, other sites and rubbish", () => {
    expect(isOwnVideoUrl(url.replace("driveFile_123", "driveFile_124"))).toBe(false);
    expect(isOwnVideoUrl(url.replace("connection1", "connection2"))).toBe(false);
    expect(isOwnVideoUrl(url.replace("automations.example.com", "evil.com"))).toBe(false);
    expect(isOwnVideoUrl("https://bliz.pages.dev/a.mp4")).toBe(false);
    expect(isOwnVideoUrl("not a link")).toBe(false);
  });
});

describe("shouldWarn", () => {
  const monday = new Date("2026-12-28T03:00:00Z");
  const tuesday = new Date("2026-12-29T03:00:00Z");
  it("warns weekly from 80% and daily from 95%", () => {
    expect([shouldWarn(79, monday), shouldWarn(80, monday), shouldWarn(80, tuesday), shouldWarn(95, tuesday), shouldWarn(null, monday)]).toEqual([false, true, false, true, false]);
  });
});

describe("uploadVideo", () => {
  const MB = 1024 * 1024;
  let google: { held: number; size: number; calls: string[]; failAt: number[]; gone: boolean };
  let store: Map<string, string>;
  let starts: number;

  beforeEach(() => {
    vi.useFakeTimers();
    google = { held: 0, size: 5 * MB, calls: [], failAt: [], gone: false };
    store = new Map();
    starts = 0;
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } });
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        starts++;
        google.gone = false;
        return new Response(JSON.stringify({ success: true, data: { drive: true, connectionId: "c", fileId: "f", uploadUrl: "https://google/upload" } }));
      }
      return new Response(JSON.stringify({ success: true, data: { url: "https://link" } }));
    }));
    vi.stubGlobal("XMLHttpRequest", class {
      upload: { onprogress?: (e: { loaded: number }) => void } = {};
      status = 0; range = ""; onload = () => {}; onerror = () => {};
      open() {}
      setRequestHeader(_k: string, v: string) { this.range = v; }
      getResponseHeader() { return google.held ? `bytes=0-${google.held - 1}` : null; }
      send() {
        google.calls.push(this.range);
        queueMicrotask(() => {
          if (google.failAt.includes(google.calls.length)) return this.onerror();
          if (google.gone) { this.status = 404; return this.onload(); }
          const m = this.range.match(/^bytes (\d+)-(\d+)\//);
          if (m) { expect(Number(m[1])).toBe(google.held); google.held = Number(m[2]) + 1; }
          this.status = google.held >= google.size ? 200 : 308;
          this.onload();
        });
      }
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const file = () => new File([new Uint8Array(5 * MB)], "a.mp4", { type: "video/mp4", lastModified: 1 });
  const finish = async (p: Promise<string>) => { p.catch(() => {}); await vi.runAllTimersAsync(); return p; };

  it("reads what Google holds", () => {
    expect([bytesHeld(null), bytesHeld("bytes=0-99")]).toEqual([0, 100]);
  });
  it("sends in pieces", async () => {
    expect(await finish(uploadVideo(file()))).toBe("https://link");
    expect(google.calls).toEqual(["bytes */5242880", "bytes 0-2097151/5242880", "bytes 2097152-4194303/5242880", "bytes 4194304-5242879/5242880"]);
    expect(store.size).toBe(0);
  });
  it("carries on from the last piece after the line drops", async () => {
    google.failAt = [3, 4];
    expect(await finish(uploadVideo(file()))).toBe("https://link");
    expect(google.calls.filter((c) => c.startsWith("bytes 0-"))).toHaveLength(1);
  });
  it("resumes a file chosen again after the page closed", async () => {
    store.set("bliz.upload:a.mp4:5242880:1", JSON.stringify({ connectionId: "c", fileId: "f", uploadUrl: "https://google/upload", at: Date.now() }));
    google.held = 4 * MB;
    expect(await finish(uploadVideo(file()))).toBe("https://link");
    expect(starts).toBe(0);
    expect(google.calls).toHaveLength(2);
  });
  it("starts afresh when the saved upload has expired", async () => {
    store.set("bliz.upload:a.mp4:5242880:1", JSON.stringify({ connectionId: "c", fileId: "f", uploadUrl: "https://google/upload", at: Date.now() }));
    google.gone = true;
    expect(await finish(uploadVideo(file()))).toBe("https://link");
    expect(starts).toBe(1);
  });
});
