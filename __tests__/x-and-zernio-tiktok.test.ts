import { afterEach, describe, expect, it, vi } from "vitest";
import { fitFor, hasLink, xLength } from "@/lib/schedule/media-fit";

let row: Record<string, unknown> = {};
vi.mock("@/lib/db/client", () => ({ prisma: { socialConnection: { findUnique: async () => row, update: async () => row }, zernioConnection: { findUnique: async () => ({ apiKey: "k" }) } } }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: (t: string) => t, encryptToken: (t: string) => t }));
vi.mock("@/lib/connect/gdrive", () => ({ openVideo: async () => new Response(new Uint8Array(9_000_000)), driveAccessToken: async () => "t" }));
afterEach(() => vi.unstubAllGlobals());
type Call = { url: string; body: unknown; headers: Record<string, string> };
/** Answers each address in turn and remembers what was asked. */
function web(answers: (url: string, n: number) => [object, number?]) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL, init: RequestInit = {}) => {
    const url = String(u);
    calls.push({ url, body: typeof init.body === "string" ? JSON.parse(init.body) : init.body, headers: init.headers as Record<string, string> });
    const [b, status = 200] = answers(url, calls.filter((c) => c.url === url).length);
    return b instanceof Blob ? new Response(b) : new Response(JSON.stringify(b), { status });
  }));
  return calls;
}
const settings = { privacy: "PUBLIC_TO_EVERYONE", allowComment: true, allowDuet: false, allowStitch: false, commercial: false, yourBrand: false, brandedContent: false };

describe("TikTok through Zernio", () => {
  const conn = { id: "c", workspaceId: "w", platform: "tiktok", externalId: "zernio:66b2e19d8c3f5a7e9d0b1c2d", expiresAt: null };
  const account = { id: "66b2e19d8c3f5a7e9d0b1c2d", platform: "tiktok", displayName: "Blizsocials", isActive: true };
  const quick = { every: 1, times: 3 };
  it("posts publicly once, waits for TikTok and keeps the public address", async () => {
    row = conn;
    const calls = web((u, n) => u.includes("/accounts/") ? [account] : u.endsWith("/posts") ? [{ id: "p1", status: "publishing", platforms: [{ status: "processing", platformPostUrl: null, error: null }] }, 202] : [{ id: "p1", status: "published", platforms: [{ status: n > 1 ? "published" : "processing", platformPostUrl: n > 1 ? "https://www.tiktok.com/@b/video/1" : null, error: null }] }]);
    const { postToZernioTiktok } = await import("@/lib/connect/zernio-tiktok");
    const notes: string[] = [];
    expect(await postToZernioTiktok("c", "https://v/1.mp4", "Hello", settings, async (r) => void notes.push(r ?? ""), quick)).toBe("https://www.tiktok.com/@b/video/1");
    const sent = calls.filter((c) => c.url.endsWith("/posts"));
    expect(sent).toHaveLength(1);
    expect(sent[0].headers["Idempotency-Key"]).toBe(notes[0]);
    expect(sent[0].body).toMatchObject({ publishNow: true, externalId: notes[0], platforms: [{ accountId: "66b2e19d8c3f5a7e9d0b1c2d", platformOptions: { privacyLevel: "PUBLIC_TO_EVERYONE", allowComment: true, allowDuet: false } }] });
  });
  it("says why when TikTok refuses, and a lost answer is looked up by our own id", async () => {
    row = conn;
    const no = { id: "p1", status: "failed", platforms: [{ status: "failed", platformPostUrl: null, error: { message: "spam risk" } }] };
    web((u) => u.includes("/accounts/") ? [account] : u.includes("externalId=") ? [{ data: [no] }] : [no, 201]);
    const { postToZernioTiktok, findZernioTiktok } = await import("@/lib/connect/zernio-tiktok");
    await expect(postToZernioTiktok("c", "https://v/1.mp4", "Hello", settings, async () => {}, quick)).rejects.toThrow("spam risk");
    expect(await findZernioTiktok("c", "ref")).toBeNull();
    expect(await findZernioTiktok("c", "")).toBeUndefined();
    web(() => [{ data: [{ ...no, platforms: [{ status: "published", platformPostUrl: null, error: null }] }] }]);
    expect(await findZernioTiktok("c", "ref")).toBe("zernio:p1");
  });
  it("is used by the ordinary TikTok functions, and refuses a private post", async () => {
    row = conn;
    web(() => [account]);
    const t = await import("@/lib/connect/tiktok");
    expect((await t.tiktokCreatorInfo("c")).privacyOptions).toEqual(["PUBLIC_TO_EVERYONE"]);
    await expect(t.postToTiktok("c", "https://v/1.mp4", "Hi", { ...settings, privacy: "SELF_ONLY" })).rejects.toThrow("Everyone only");
    web(() => [{ ...account, needsReconnection: true }]);
    await expect(t.tiktokAccessToken("c")).rejects.toThrow("reconnect");
  });
});

describe("a TikTok account saved without its number", () => {
  it("is found again by username", async () => {
    row = { id: "c", workspaceId: "w", platform: "tiktok", externalId: "zernio:undefined", handle: "blizsocials" };
    const good = { id: "66b2e19d8c3f5a7e9d0b1c2d", username: "Blizsocials", platform: "tiktok" };
    const calls = web((u) => u.includes("/accounts?") ? [{ data: [{ id: "0".repeat(24), username: "other" }, good] }] : [good]);
    const { zernioTiktokReady } = await import("@/lib/connect/zernio-tiktok");
    expect((await zernioTiktokReady("c")).account.id).toBe(good.id);
    expect(calls.at(-1)?.url).toContain(`/accounts/${good.id}`);
  });
});

describe("X", () => {
  const conn = { id: "x", platform: "x", externalId: "7", accessToken: "tok", refreshToken: "r", expiresAt: new Date(Date.now() + 3_600_000) };
  it("sends a video in parts, waits for it, then posts once", async () => {
    row = conn;
    const calls = web((u) => u.endsWith("/initialize") ? [{ data: { id: "m1" } }] : u.endsWith("/append") ? [{}] : u.endsWith("/finalize") ? [{ data: { processing_info: { state: "pending", check_after_secs: 0 } } }] : u.includes("STATUS") ? [{ data: { processing_info: { state: "succeeded" } } }] : [{ data: { id: "99" } }, 201]);
    const { postToX } = await import("@/lib/connect/x");
    expect(await postToX("x", "Hello Lagos", { images: [], video: "v" }, async () => {})).toBe("99");
    expect(calls.filter((c) => c.url.endsWith("/append"))).toHaveLength(3);
    expect(calls.filter((c) => c.url.endsWith("/tweets")).map((c) => c.body)).toEqual([{ text: "Hello Lagos", media: { media_ids: ["m1"] } }]);
  });
  it("explains finished credit and finds a post whose answer was lost", async () => {
    row = conn;
    web(() => [{}, 402]);
    const { postToX, findOnX } = await import("@/lib/connect/x");
    await expect(postToX("x", "Hi", { images: [], video: null }, async () => {})).rejects.toThrow("credit has finished");
    web(() => [{ data: [{ id: "5", text: "Tea &amp; talk https://t.co/abc", created_at: new Date().toISOString() }] }]);
    expect(await findOnX("x", "7", "Tea & talk", Date.now() - 60_000)).toBe("5");
    expect(await findOnX("x", "7", "Other", Date.now() - 60_000)).toBeNull();
  });
  it("counts the way X does and spots links", () => {
    expect([xLength("hello"), xLength("🎉"), xLength("see https://blizsocials.com/a/very/long/page now")]).toEqual([5, 2, 31]);
    expect([hasLink("visit blizsocials.com/discover"), hasLink("See www.a.b"), hasLink("Open 9.30am. No links here."), hasLink("₦350,000 a month")]).toEqual([true, true, false, false]);
    expect(fitFor("x", { kind: "IMAGE", captionLength: 281, images: 1, video: null }).state).toBe("block");
  });
  it("makes the same secret at both ends of the sign-in", async () => {
    vi.stubEnv("NEXTAUTH_SECRET", "s"); vi.stubEnv("X_CLIENT_ID", "id");
    const { xAuthUrl, xVerifier } = await import("@/lib/connect/x");
    const u = new URL(xAuthUrl("https://a/cb", "state1"));
    expect(xVerifier("state1")).toHaveLength(43);
    expect(u.searchParams.get("code_challenge")).not.toBe(xVerifier("state1"));
    expect(u.searchParams.get("scope")).toContain("media.write");
    vi.unstubAllEnvs();
  });
});
