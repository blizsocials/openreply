import { afterEach, describe, expect, it, vi } from "vitest";
import { fitFor, hasPhone } from "@/lib/schedule/media-fit";

const row = { platform: "google_business", externalId: "accounts/1/locations/2", accessToken: "x", refreshToken: null, expiresAt: new Date(Date.now() + 3600_000) };
vi.mock("@/lib/db/client", () => ({ prisma: { socialConnection: { findUnique: async () => row, update: async () => row } } }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: () => "token", encryptToken: (t: string) => t }));
afterEach(() => vi.unstubAllGlobals());
const answer = (b: object, status = 200) => { const f = vi.fn(async (...a: [string | URL, RequestInit?]) => (void a, new Response(JSON.stringify(b), { status }))); vi.stubGlobal("fetch", f); return f; };
const load = () => import("@/lib/connect/google-business");

describe("Google Business updates", () => {
  it("sends the words with one picture and keeps the public address", async () => {
    const f = answer({ name: "accounts/1/locations/2/localPosts/9", searchUrl: "https://local.google.com/place?id=9" }), before = vi.fn(async () => {});
    const { createGoogleBusinessPost } = await load();
    expect(await createGoogleBusinessPost("c", "Open this Saturday", "https://a.b/p.jpg", before)).toBe("https://local.google.com/place?id=9");
    expect(String(f.mock.calls[0][0])).toBe("https://mybusiness.googleapis.com/v4/accounts/1/locations/2/localPosts");
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toMatchObject({ summary: "Open this Saturday", topicType: "STANDARD", media: [{ mediaFormat: "PHOTO", sourceUrl: "https://a.b/p.jpg" }] });
    expect(before).toHaveBeenCalledTimes(1);
  });
  it("says why when Google refuses, and never sends a phone number", async () => {
    const f = answer({ error: { message: "Invalid image" } }, 400);
    const { createGoogleBusinessPost } = await load();
    await expect(createGoogleBusinessPost("c", "Hello", null, async () => {})).rejects.toThrow("Google Business: Invalid image");
    f.mockClear();
    await expect(createGoogleBusinessPost("c", "Call 0810 257 2652 today", null, async () => {})).rejects.toThrow("phone numbers");
    expect(f).not.toHaveBeenCalled();
  });
  it("finds an update whose answer was lost, and says so when it is not there", async () => {
    const now = new Date().toISOString();
    answer({ localPosts: [{ name: "n", summary: "Hello ", createTime: now }] });
    const { findGoogleBusinessPost } = await load();
    expect(await findGoogleBusinessPost("c", "Hello", Date.now() - 60_000)).toBe("n");
    expect(await findGoogleBusinessPost("c", "Other", Date.now() - 60_000)).toBeNull();
  });
  it("knows what fits", () => {
    const m = { captionLength: 20, images: 1, video: null };
    expect(fitFor("google_business", { ...m, kind: "IMAGE" }).state).toBe("ok");
    expect(fitFor("google_business", { ...m, kind: "VIDEO" }).state).toBe("block");
    expect(fitFor("google_business", { ...m, kind: "CAROUSEL", images: 4 }).state).toBe("warn");
    expect(fitFor("google_business", { ...m, kind: "IMAGE", captionLength: 1501 }).state).toBe("block");
    expect([hasPhone("+234 810 257 2652"), hasPhone("Prices from 250,000 in 2027"), hasPhone("3 to 5 January 2027, 10am")]).toEqual([true, false, false]);
  });
});
