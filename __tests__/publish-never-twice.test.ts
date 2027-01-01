import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// One post in a pretend database, and a pretend Instagram that remembers what was published.
type Row = Record<string, unknown>;
let row: Row = {};
const linkedin = vi.fn();
vi.mock("@/lib/db/client", () => ({ prisma: {
  scheduledPost: {
    findUnique: async () => ({ ...row }), findFirst: async () => null,
    findMany: async (q: { where: { status?: string; scheduledAt?: { lte?: Date } } }) => (q.where.status === row.status && q.where.scheduledAt?.lte ? [{ ...row }] : []),
    update: async ({ data }: { data: Row }) => { Object.assign(row, data); },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => { if (where.status && where.status !== row.status) return { count: 0 }; const { attempts, ...rest } = data; Object.assign(row, rest); if (attempts) row.attempts = (row.attempts as number) + 1; return { count: 1 }; },
  },
  instagramAccount: { findUnique: async () => ({ instagramId: "ig", accessToken: "x" }) },
  socialConnection: { findUnique: async () => ({ id: "li", platform: "linkedin", name: "Blizsocials", externalId: "1" }) },
} }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: () => "token" }));
vi.mock("@/lib/publishing/alerts", () => ({ alertPostFailed: vi.fn(async () => {}) }));
vi.mock("@/lib/connect/linkedin", () => ({ linkedinAccessToken: async () => "t", linkedinPublish: linkedin }));

const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status });
let live: { id: string; caption: string; timestamp: string }[] = [], container = "FINISHED", publishes = 0, drop = false;
beforeEach(() => {
  live = []; container = "FINISHED"; publishes = 0; drop = false; linkedin.mockReset();
  row = { id: "p", status: "SCHEDULED", attempts: 0, caption: "Happy New Year", platforms: ["instagram"], socialConnectionIds: [], mediaAssetIds: ["m"], mediaKind: "IMAGE", instagramAccountId: "a", externalPostIds: null, publishedMediaId: null, facebookPostId: null, createdAt: new Date(Date.now() - 48 * 3600_000), scheduledAt: new Date(Date.now() - 1000), platformSettings: null };
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
    const u = new URL(String(input)), path = u.pathname.split("/").slice(2).join("/");
    if (path === "ig/media_publish") {
      publishes++; container = "PUBLISHED"; live.push({ id: `live${publishes}`, caption: String(row.caption), timestamp: new Date().toISOString() });
      if (drop) throw new TypeError("fetch failed");
      return json({ id: `live${publishes}` });
    }
    if (path === "ig/media" && u.searchParams.get("limit")) return json({ data: live });
    if (path === "ig/media") { container = "FINISHED"; return json({ id: "box" }); }
    if (path === "box") return json({ status_code: container });
    return json({ permalink: "https://www.instagram.com/p/x/" });
  }));
});
afterEach(() => vi.unstubAllGlobals());
const run = async () => { row.scheduledAt = new Date(Date.now() - 1000); return (await import("@/lib/publishing/publish-due")).publishDuePosts(); };

describe("a post never goes out twice", () => {
  it("goes out once when all is well", async () => {
    await run();
    expect(row).toMatchObject({ status: "PUBLISHED", publishedMediaId: "live1", permalink: "https://www.instagram.com/p/x/" });
    await run(); expect(publishes).toBe(1);
  });
  it("finds a post whose answer was lost, by itself, instead of sending it again", async () => {
    drop = true; await run();
    expect(row.status).toBe("SCHEDULED");
    drop = false; await run();
    expect(row).toMatchObject({ status: "PUBLISHED", publishedMediaId: "live1" }); expect(publishes).toBe(1);
  });
  it("finds a Story too, which has no words to search for", async () => {
    row.platformSettings = { instagram: { format: "STORY" } };
    drop = true; await run(); drop = false; await run();
    expect(publishes).toBe(1); expect(row.status).toBe("PUBLISHED");
  });
  it("finds a post that went out days before somebody pressed Retry", async () => {
    live = [{ id: "old", caption: "Happy New Year", timestamp: new Date(Date.now() - 30 * 3600_000).toISOString() }];
    row.attempts = 1; await run();
    expect(publishes).toBe(0); expect(row).toMatchObject({ status: "PUBLISHED", publishedMediaId: "old" });
  });
  it("still sends when LinkedIn is down, and then asks only about LinkedIn", async () => {
    row.socialConnectionIds = ["li"];
    linkedin.mockImplementation(async (...a: unknown[]) => { await (a[4] as () => Promise<void>)(); throw new TypeError("fetch failed"); });
    await run();
    expect(publishes).toBe(1); expect(row).toMatchObject({ status: "SCHEDULED", publishedMediaId: "live1" });
    await run();
    expect(row.status).toBe("FAILED"); expect(String(row.errorMessage)).toMatch(/^Could not confirm LinkedIn \(Blizsocials\)/);
    expect(linkedin).toHaveBeenCalledTimes(1); expect(publishes).toBe(1);
  });
  it("heals by itself from a fault before anything was public", async () => {
    row = { ...row, platforms: [], socialConnectionIds: ["li"] };
    linkedin.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce("urn:li:share:1");
    await run(); expect(row.status).toBe("SCHEDULED");
    await run(); expect(row).toMatchObject({ status: "PUBLISHED", externalPostIds: { li: "urn:li:share:1" } });
  });
});
