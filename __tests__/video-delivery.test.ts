import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/connect/gdrive", () => ({ driveAccessToken: vi.fn(async () => "google-pass") }));
vi.stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
vi.stubEnv("NEXTAUTH_URL", "https://automations.example.com");
import worker from "../cloudflare/video-delivery/worker.js";
import { deliveryKeyHex, deliveryUrl, sealTicket } from "@/lib/publishing/video-delivery";
import { driveVideoUrl } from "@/lib/schedule/drive-link";

const env = { DELIVERY_KEY: deliveryKeyHex() };
const link = (x = Date.now() + 60_000) => `https://video.example.dev/v/${sealTicket({ f: "driveFile_123", t: "google-pass", x })}.mp4`;
afterEach(() => vi.unstubAllGlobals());

describe("Cloudflare video delivery", () => {
  it("opens a ticket and passes the video through", async () => {
    const google = vi.fn(async (_u: string, _i: { headers: Record<string, string> }) => new Response("video", { status: 206, headers: { "content-type": "video/mp4", "content-range": "bytes 0-4/5" } }));
    vi.stubGlobal("fetch", google);
    const res = await worker.fetch(new Request(link(), { headers: { range: "bytes=0-4" } }), env);
    expect([res.status, await res.text(), res.headers.get("content-range")]).toEqual([206, "video", "bytes 0-4/5"]);
    expect(google.mock.calls[0][0]).toBe("https://www.googleapis.com/drive/v3/files/driveFile_123?alt=media");
    expect(google.mock.calls[0][1].headers).toEqual({ Authorization: "Bearer google-pass", Range: "bytes=0-4" });
  });
  it("answers a check with the full size", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("v", { status: 206, headers: { "content-range": "bytes 0-0/999" } })));
    const res = await worker.fetch(new Request(link(), { method: "HEAD" }), env);
    expect([res.status, res.headers.get("content-length")]).toEqual([200, "999"]);
  });
  it("refuses expired, altered and missing tickets", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("must not be called"); }));
    const status = async (u: string, e = env) => (await worker.fetch(new Request(u), e)).status;
    expect(await status(link(Date.now() - 1))).toBe(410);
    expect(await status(link().replace("/v/", "/v/AAAA"))).toBe(404);
    expect(await status(link(), { DELIVERY_KEY: "00".repeat(32) })).toBe(404);
    expect(await status("https://video.example.dev/robots.txt")).toBe(404);
  });
});

describe("deliveryUrl", () => {
  const own = driveVideoUrl("connection1", "driveFile_123");
  it("uses Cloudflare when it answers and the tool's own link when it does not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null)));
    expect(await deliveryUrl(own, "https://video.example.dev")).toMatch(/^https:\/\/video\.example\.dev\/v\/.+\.mp4$/);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 502 })));
    expect(await deliveryUrl(own, "https://video.example.dev")).toBe(own);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await deliveryUrl(own, "https://video.example.dev")).toBe(own);
  });
  it("leaves other links alone", async () => {
    expect(await deliveryUrl("https://x.public.blob.vercel-storage.com/a.mp4", "https://video.example.dev")).toBe("https://x.public.blob.vercel-storage.com/a.mp4");
  });
});
