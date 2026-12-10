// @ts-nocheck -- measurement harness, not shipped code
/**
 * Measurement (not a test of correctness): Meta API calls and DM enqueues over a
 * simulated 24 hours. Same inputs for old and new code. Run with
 *   npx vitest run --config measure/vitest.config.ts
 */
import { describe, it, vi } from "vitest";
const { mockPrisma, queueAdd, readComments, readMedia } = vi.hoisted(() => ({
  mockPrisma: { $queryRaw: vi.fn(async () => []), automation: { findMany: vi.fn() }, dmLog: { findMany: vi.fn(async () => []) }, operationalEvent: { create: vi.fn(async () => ({})) } },
  queueAdd: vi.fn(async () => ({})), readComments: vi.fn(), readMedia: vi.fn(),
}));
vi.mock("@/lib/queue/client", () => ({ getDMQueue: () => ({ add: queueAdd }) }));
vi.mock("@/lib/instagram/provider", async (orig) => ({ ...(await orig<typeof import("@/lib/instagram/provider")>()), createInstagramContext: async (a: { id: string }) => ({ provider: "META", accessToken: a.id }), getRecentMediaComments: readComments, getUserMedia: readMedia }));
vi.mock("@/lib/db/client", () => ({ prisma: mockPrisma }));
import { reconcileComments } from "../lib/polling/comment-reconciler";

const acct = (id: string) => ({ id, instagramId: "ig" + id, username: id, accessToken: "x", provider: "META", workspaceId: "w", zernioAccountId: null });
// Diana's real setup: 5 campaigns on one account (any post), plus 2 client accounts with 1 campaign each.
const autos = [
  ...["CLAUDE", "TEST", "POERTFOLIO", "Campaign", "Leak"].map((k, i) => ({ id: "a" + i, name: k, postId: null, matchAnyPost: true, matchAnyWord: false, keywords: [k.toLowerCase()], wholeWordMatch: false, publicReplyEnabled: false, workspaceId: "w", instagramAccount: acct("grace") })),
  ...["c1", "c2"].map((a) => ({ id: "b" + a, name: "price", postId: null, matchAnyPost: true, matchAnyWord: false, keywords: ["price"], wholeWordMatch: false, publicReplyEnabled: false, workspaceId: "w", instagramAccount: acct(a) })),
];
describe("24h sweep cost", () => {
  it("measures", async () => {
    mockPrisma.automation.findMany.mockResolvedValue(autos);
    const t0 = Date.parse("2026-12-10T00:00:00Z");
    let clock = t0;
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    // 30 matching comments in a day per account, at business hours, random-ish.
    const arrivals = new Map<string, number[]>();
    for (const a of ["grace", "c1", "c2"]) arrivals.set(a, Array.from({ length: 30 }, (_, i) => t0 + (9 * 3600 + ((i * 7919) % (10 * 3600))) * 1000).sort());
    readMedia.mockImplementation(async ({ context }: { context: { accessToken: string } }) => Array.from({ length: 6 }, (_, i) => ({ id: context.accessToken + "-m" + i })));
    readComments.mockImplementation(async ({ mediaId }: { mediaId: string }) => {
      const a = mediaId.split("-")[0];
      if (!mediaId.endsWith("m0")) return [];
      const kw = a === "grace" ? "claude" : "price";
      return (arrivals.get(a) ?? []).filter((t) => t <= clock).map((t, i) => ({ id: a + "_" + i, text: "pls " + kw, timestamp: new Date(t).toISOString(), from: { id: "u" + i, username: "u" + i }, replies: { data: [] } }));
    });
    const sentIds = new Set<string>();
    queueAdd.mockImplementation(async (_n: string, d: { commentId: string }) => { sentIds.add(d.commentId); return {}; });
    mockPrisma.dmLog.findMany.mockImplementation(async ({ where }: { where: { commentId: { in: string[] } } }) => where.commentId.in.filter((id) => sentIds.has(id)).map((commentId) => ({ commentId, status: "SENT", attempts: 1, errorMessage: null, dmDeliveryUnconfirmed: false, publicReplySentAt: null, publicReplyDeliveryUnconfirmed: false })));
    const firstSeen = new Map<string, number>();
    const origAdd = queueAdd.getMockImplementation()!;
    queueAdd.mockImplementation(async (n: string, d: { commentId: string }) => { if (!firstSeen.has(d.commentId)) firstSeen.set(d.commentId, clock); return origAdd(n, d); });
    const backoff = process.env.MEASURE_BACKOFF === "1";
    let sweeps = 0;
    for (clock = t0; clock < t0 + 24 * 3600_000; clock += 90_000) {
      await (reconcileComments as (o?: { backoff?: boolean }) => Promise<void>)({ backoff });
      sweeps++;
    }
    const lat = [...firstSeen.entries()].map(([id, t]) => { const [a, n] = id.split("_"); const i = Number(n); return (t - (arrivals.get(a)![i] ?? t)) / 1000; });
    lat.sort((a, b) => a - b);
    (await import("node:fs")).appendFileSync("/tmp/measure.jsonl", JSON.stringify({ label: process.env.MEASURE_LABEL, sweeps, mediaCalls: readMedia.mock.calls.length, commentCalls: readComments.mock.calls.length, totalGraphCalls: readMedia.mock.calls.length + readComments.mock.calls.length, dmLogQueries: mockPrisma.dmLog.findMany.mock.calls.length, uniqueCommentsQueued: firstSeen.size, latencySec: { median: lat[Math.floor(lat.length / 2)], p95: lat[Math.floor(lat.length * 0.95)], max: lat[lat.length - 1] } }) + "\n");
  }, 120_000);
});
