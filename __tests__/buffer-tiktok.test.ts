import { afterEach, describe, expect, it, vi } from "vitest";

const row = { id: "c", workspaceId: "w", platform: "tiktok", externalId: "buffer:ch1", accessToken: "key", name: "NHEA" };
vi.mock("@/lib/db/client", () => ({ prisma: { socialConnection: { findUnique: async () => row } } }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: (t: string) => t, encryptToken: (t: string) => t }));
afterEach(() => vi.unstubAllGlobals());
const channel = { id: "ch1", name: "nhea", displayName: "NHEA", service: "tiktok", avatar: "", isDisconnected: false };
function buffer(over: (q: string, n: number) => object | undefined, ch = channel) {
  const sent: { query: string; variables: Record<string, unknown> }[] = []; let n = 0;
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
    const b = JSON.parse(String(init.body)); sent.push(b);
    return new Response(JSON.stringify({ data: over(b.query, ++n) ?? (b.query.includes("organizations") ? { account: { organizations: [{ id: "o" }] } } : { channels: [{ ...channel, id: "li", service: "linkedin" }, ch] }) }));
  }));
  return sent;
}
const s = { privacy: "PUBLIC_TO_EVERYONE", allowComment: true, allowDuet: false, allowStitch: false, commercial: false, yourBrand: false, brandedContent: false };
const quick = { every: 1, times: 3 };
const load = () => import("@/lib/connect/buffer-tiktok");

describe("TikTok through Buffer", () => {
  it("posts once, waits, and keeps the public address", async () => {
    let reads = 0;
    const sent = buffer((q) => q.includes("createPost") ? { createPost: { post: { id: "p1" } } } : q.includes("post(input") ? { post: { id: "p1", status: ++reads > 1 ? "sent" : "sending", externalLink: reads > 1 ? "https://www.tiktok.com/@nhea/video/1" : null, error: null } } : undefined);
    const before = vi.fn(async () => {});
    expect(await (await load()).postToBufferTiktok("c", "https://v/1.mp4", "Hello", s, before, quick)).toBe("https://www.tiktok.com/@nhea/video/1");
    const made = sent.filter((x) => x.query.includes("createPost"));
    expect(made).toHaveLength(1);
    expect(made[0].variables.input).toMatchObject({ channelId: "ch1", text: "Hello", mode: "shareNow", schedulingType: "automatic", assets: [{ video: { url: "https://v/1.mp4" } }] });
    expect(before).toHaveBeenCalledTimes(1);
  });
  it("says why when refused, and stops before posting when the account was disconnected", async () => {
    buffer((q) => q.includes("createPost") ? { createPost: { message: "Video is too long" } } : undefined);
    const b = await load();
    await expect(b.postToBufferTiktok("c", "u", "Hello", s, async () => {}, quick)).rejects.toThrow("Video is too long");
    const before = vi.fn(async () => {});
    buffer(() => undefined, { ...channel, isDisconnected: true });
    await expect(b.postToBufferTiktok("c", "u", "Hello", s, before, quick)).rejects.toThrow("reconnect the account in Buffer");
    expect(before).not.toHaveBeenCalled();
  });
  it("finds a video whose answer was lost, and is used by the ordinary TikTok functions", async () => {
    buffer((q) => q.includes("posts(first") ? { posts: { edges: [{ node: { id: "p9", status: "sending", externalLink: null, error: null, text: "Hello", createdAt: new Date().toISOString() } }] } } : undefined);
    const b = await load();
    expect(await b.findBufferTiktok("c", "Hello", Date.now() - 60_000)).toBe("buffer:p9");
    expect(await b.findBufferTiktok("c", "Other", Date.now() - 60_000)).toBeNull();
    expect((await (await import("@/lib/connect/tiktok")).tiktokCreatorInfo("c")).nickname).toBe("NHEA");
  });
});
