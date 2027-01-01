import { describe, expect, it, vi } from "vitest";

const { prisma, add, metaFetch } = vi.hoisted(() => ({ prisma: { automation: { findMany: vi.fn() }, dmLog: { groupBy: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() }, dmAgent: { findMany: vi.fn() } }, add: vi.fn(), metaFetch: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ prisma }));
vi.mock("@/lib/queue/client", () => ({ getDMQueue: () => ({ add }), POSTBACK_JOB_NAME: "process-postback", MESSAGE_JOB_NAME: "process-message" }));
vi.mock("@/lib/meta/facebook-login", async (o) => ({ ...(await o<typeof import("@/lib/meta/facebook-login")>()), metaFetch }));
vi.mock("@/lib/instagram/provider", () => ({ createInstagramContext: async () => ({ provider: "META", accessToken: "t" }) }));
const { hear, sweepTaps } = await import("@/lib/polling/tap-sweep");
const { worthReading, __resetSweepState } = await import("@/lib/polling/comment-reconciler");

const now = Date.parse("2027-01-02T12:00:00Z"), ago = (min: number) => new Date(now - min * 60_000).toISOString();
const rule = (id: string, o = {}) => ({ id, requireFollow: true, followPromptButtonLabel: "I follow, send it", openingDmEnabled: false, openingDmButtonLabel: null, dmTriggerEnabled: false, keywords: ["AUTO"], matchAnyWord: false, wholeWordMatch: true, ...o });
const them = (message: string, min = 1) => ({ id: `m${min}`, message, created_time: ago(min), from: { id: "fan" } }), us = (min = 5) => ({ id: `u${min}`, message: "", created_time: ago(min), from: { id: "me" } });

describe("hearing a tap in the chat", () => {
  it("knows the button's words, however Instagram writes them back", () => {
    expect(hear([them("I follow, send it"), us()], "me", [rule("a")], now)).toMatchObject({ kind: "tap", options: [{ payload: "followcheck:a" }] });
    expect(hear([them("I\u2019m following, send it"), us()], "me", [rule("a", { followPromptButtonLabel: null })], now)?.kind).toBe("tap");
    expect(hear([them("I'm following, send"), us()], "me", [rule("a", { followPromptButtonLabel: "I'm following, send it" })], now)?.kind).toBe("tap");
  });
  it("does nothing once we have answered, or after the day Instagram allows", () => {
    expect(hear([us(1), them("I follow, send it", 3)], "me", [rule("a")], now)).toBeNull();
    expect(hear([them("I follow, send it", 1440), us(2000)], "me", [rule("a")], now)).toBeNull();
  });
  it("routes an opening message's button to the right step", () => {
    expect(hear([them("Send it"), us()], "me", [rule("a", { openingDmEnabled: true, openingDmButtonLabel: "Send it" })], now)).toMatchObject({ options: [{ payload: "followcheck:a:open" }] });
    expect(hear([them("Send it"), us()], "me", [rule("a", { requireFollow: false, openingDmEnabled: true, openingDmButtonLabel: "Send it" })], now)).toMatchObject({ options: [{ payload: "reveal:a:open" }] });
  });
  it("understands people who type it instead, but not everything they type", () => {
    for (const t of ["Done", "done 🙏", "I have followed", "I've already followed you", "Followed", "ok done"]) expect(hear([them(t), us()], "me", [rule("a")], now)?.kind, t).toBe("said-followed");
    for (const t of ["How much is it?", "I am not following", "what is done with the money", "ok"]) expect(hear([them(t), us()], "me", [rule("a")], now), t).toBeNull();
  });
  it("answers a keyword in a message only where that is switched on", () => {
    expect(hear([them("auto please"), us()], "me", [rule("a", { dmTriggerEnabled: true })], now)?.kind).toBe("keyword");
    expect(hear([them("auto please"), us()], "me", [rule("a")], now)).toBeNull();
    expect(hear([them("hello"), us()], "me", [rule("a", { dmTriggerEnabled: true, matchAnyWord: true })], now)).toBeNull();
  });
});

describe("the sweep", () => {
  const account = { id: "acc", instagramId: "me", username: "grace" };
  const chats = (said: string) => metaFetch.mockImplementation(async (u: string) => new Response(JSON.stringify(u.includes("/conversations") ? { data: [{ id: "c1", updated_time: ago(1), participants: { data: [{ id: "me" }, { id: "fan", username: "kankade" }] } }] } : { messages: { data: [them(said), us()] } })));
  it("hands the tap to the automation that wrote to them, once", async () => {
    vi.clearAllMocks(); chats("I follow, send it");
    prisma.automation.findMany.mockResolvedValue([{ ...rule("first"), instagramAccount: account }, { ...rule("second"), instagramAccount: account }]);
    prisma.dmLog.groupBy.mockResolvedValue([{ instagramAccountId: "acc" }]); prisma.dmAgent.findMany.mockResolvedValue([]); prisma.dmLog.findFirst.mockResolvedValue({ automationId: "second" });
    expect(await sweepTaps(now)).toEqual({ taps: 1, keywords: 0 });
    expect(add).toHaveBeenCalledWith("process-postback", expect.objectContaining({ payload: "followcheck:second", userId: "fan", accountConnectionId: "acc", mid: "m1" }), { jobId: "postback_me_fan_m1" });
    await sweepTaps(now + 25_000);
    expect(add).toHaveBeenCalledTimes(1);
  });
});

describe("which posts to open for comments", () => {
  it("opens an old post the moment its comments move, and leaves quiet ones alone", () => {
    __resetSweepState();
    const posts = (n: number) => Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, comments_count: i === 10 ? n : 0 }));
    expect(worthReading(posts(0), now)).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"]);
    expect(worthReading(posts(0), now + 90_000)).toEqual([]);
    expect(worthReading(posts(3), now + 180_000)).toEqual(["p10"]);
    expect(worthReading(posts(3), now + 270_000)).toEqual(["p10"]);
    expect(worthReading(posts(3), now + 45 * 60_000)).not.toContain("p10");
  });
});
