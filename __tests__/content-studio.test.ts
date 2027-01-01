import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/growth/once", () => ({ onceADay: vi.fn(), remember: vi.fn() }));
const { brainGaps, editorNotes, mixOf, monthSlots, planWeeks, slotForDay, stepOf, withoutHook } = await import("@/lib/studio/types");
const { timesFrom } = await import("@/lib/studio/evidence");
const { honest, tidy } = await import("@/lib/studio/openings");
const { worthLearning } = await import("@/lib/growth/production");
const { aboutThem, mergePosts } = await import("@/lib/growth/competitors");
const { postsOf, sideOf } = await import("@/lib/growth/rivals");

describe("planning a month", () => {
  it("plans the month we are in from the day after tomorrow, not only the next one", () => {
    const s = monthSlots("2027-01", 3, { today: "2027-01-01" });
    expect(s[0].date).toBe("2027-01-05");
    expect(s.every((x) => x.date.startsWith("2027-01"))).toBe(true);
    expect(new Set(s.map((x) => x.date)).size).toBe(s.length);
    expect(monthSlots("2027-01", 3, { today: "2027-01-30" })).toEqual([]);
  });
  it("uses the client's best day and hours and keeps the posts apart", () => {
    const s = monthSlots("2027-02", 3, { today: "2027-01-01", times: { days: [4], hours: [21, 11] } });
    expect(s.some((x) => new Date(x.date).getUTCDay() === 5)).toBe(true);
    for (let i = 1; i < s.length; i++) expect((Date.parse(s[i].date) - Date.parse(s[i - 1].date)) / 86_400_000).toBeGreaterThan(1);
    expect(s[0].time).toBe("21:00");
  });
  it("moves a post onto a special day only when nobody is there", () => {
    const s = monthSlots("2027-02", 3, { today: "2027-01-01" }), i = s.findIndex((x) => x.date === "2027-02-13");
    expect(slotForDay(s, i, "2027-02-14")[i].date).toBe("2027-02-14");
    expect(slotForDay(s, 0, s[1].date)).toEqual(s);
  });
  it("groups posts into weeks without changing their positions", () => {
    const w = planWeeks([{ date: "2027-01-12", time: "10:00" }, { date: "2027-01-05", time: "10:00" }, { date: "2027-01-04", time: "10:00" }]);
    expect(w.map((x) => x.posts)).toEqual([[2, 1], [0]]);
  });
  it("only trusts hours seen more than once, and never the middle of the night", () => {
    const at = (d: string, reach: number) => ({ at: new Date(d), reach });
    expect(timesFrom([at("2027-01-01T17:00:00Z", 900)]).hours).toEqual([]);
    const rows = [...Array(4)].flatMap((_, i) => [at(`2026-12-0${i + 1}T17:00:00Z`, 200), at(`2026-12-1${i}T02:00:00Z`, 900), at(`2026-12-2${i}T10:00:00Z`, 50)]);
    expect(timesFrom(rows).hours).toEqual([18, 11]);
  });
});

describe("the editor", () => {
  const ok = { hook: "Your landlord wants the keys by noon", caption: "Send us your date.", cta: "Send us your date", date: "2027-01-15" };
  it("passes honest writing and lets [brackets] through", () => {
    expect(editorNotes(ok, "")).toEqual([]);
    expect(editorNotes({ ...ok, caption: "From [N45,000] a trip." }, "")).toEqual([]);
    expect(editorNotes({ ...ok, caption: "From N45,000 a trip." }, "Weekend price 45000")).toEqual([]);
  });
  it("catches invented numbers, tired phrases, no ask and repeats", () => {
    expect(editorNotes({ ...ok, caption: "We moved 350 families." }, "").join()).toContain("350");
    expect(editorNotes({ ...ok, caption: "Elevate your brand today." }, "").join()).toContain("tired");
    expect(editorNotes({ ...ok, cta: "" }, "").join()).toContain("next step");
    expect(editorNotes(ok, "", ["Your landlord wants the rent"]).join()).toContain("same way");
  });
  it("keeps the opening out of the caption, once", () => {
    expect(withoutHook("Stop here.\n\nThen read.", "Stop here")).toBe("Then read.");
    expect(withoutHook("Another start.", "Stop here")).toBe("Another start.");
  });
  it("says where each post has got to", () => {
    const live = { status: "DRAFT", permalink: null, thumb: null, reach: null, hasMedia: false, scheduledAt: "" };
    expect(stepOf({ written: false })).toBe("idea");
    expect(stepOf({}, undefined, { reaction: "change" })).toBe("changes");
    expect(stepOf({}, live)).toBe("schedule");
    expect(stepOf({}, { ...live, status: "PUBLISHED" }, { reaction: "change" })).toBe("live");
  });
  it("counts what the month is for and what we still do not know", () => {
    expect(mixOf([{ stage: "reach" }, { stage: "reach" }, { stage: "buy" }, {}]).map((m) => m.pct)).toEqual([67, 0, 33]);
    expect(brainGaps({ summary: "x", offers: [" "], tone: ["calm"] }).known).toBe(2);
  });
});

describe("the openings bank", () => {
  it("learns only from real openings in our languages", () => {
    for (const bad of ["#viral #fyp #trending", "Advice for life", "to kya aapke bhi Instagram me views aana band", "это просто видео для вас"]) expect(worthLearning(bad)).toBe(false);
    expect(worthLearning("The mistake everybody makes on moving day")).toBe(true);
  });
  it("does not call a tiny channel's one hit a miracle", () => {
    expect(honest({ source: "youtube", baseline: 11, value: 1_500_000 })).toBe(false);
    expect(honest({ source: "youtube", baseline: 4000, value: 60_000 })).toBe(true);
    expect(honest({ source: "instagram", baseline: 47, value: 180 })).toBe(true);
  });
  it("lets untouched openings go after 30 days and remembers refusals", () => {
    const o = (id: string, added: string, state: "live" | "used" | "no") => ({ id, added, state, line: id, show: "", type: "story", stage: "reach" as const, why: "", proof: null });
    expect(tidy([o("new", "2026-12-20", "live"), o("old", "2026-11-01", "live"), o("used", "2026-11-01", "used"), o("no", "2026-10-01", "no")], "2027-01-01").map((x) => x.id)).toEqual(["new", "used", "no"]);
  });
});

describe("competitor watch", () => {
  it("does not blame a competitor when our own client is signed out", () => {
    expect(aboutThem({ code: 100, message: "Unsupported get request. Object with ID '178414' does not exist, cannot be loaded due to missing permissions" }, "chowdeck")).toBe(false);
    expect(aboutThem({ code: 190, message: "Error validating access token" }, "chowdeck")).toBe(false);
    expect(aboutThem({ code: 110, error_subcode: 2207013, message: "Invalid user id", error_user_msg: "The user with username: chowdek cannot be found." }, "chowdek")).toBe(true);
  });
  const now = Date.parse("2027-01-01T12:00:00Z"), m = (i: number, likes?: number, type = "IMAGE") => ({ id: `p${i}`, like_count: likes, comments_count: 1, timestamp: new Date(now - i * 86_400_000).toISOString(), media_type: type, permalink: "u", caption: `\n🔥\nPost ${i} here` });
  it("measures each post against that account's own usual", () => {
    const p = postsOf("x", [m(1, 600), m(2, 100), m(3, 100), m(4, 90), m(5, 110)], now);
    expect(p[0]).toMatchObject({ times: 6, opening: "Post 1 here", kind: "Photo" });
    expect(postsOf("x", [m(1, 600), m(2)], now)[0].times).toBeNull();
  });
  it("compares fairly by size and says nothing when it cannot know", () => {
    const s = sideOf([...Array(10)].map((_, i) => m(i, 50)), 5000, [{ date: "2026-12-05", followers: 4800 }, { date: "2027-01-01", followers: 5000 }], now);
    expect(s).toMatchObject({ perThousand: 10, grew: 200, likes: 50 });
    expect(sideOf([], null, [], now)).toMatchObject({ grew: null, perThousand: null, perWeek: null, likes: null });
  });
  it("keeps old posts after they leave the newest thirty", () => {
    expect(mergePosts([m(50, 5), m(2, 1)], [m(2, 9), m(1, 3)], now).map((p) => [p.id, p.like_count])).toEqual([["p1", 3], ["p2", 9], ["p50", 5]]);
    expect(mergePosts([m(130, 5)], [], now)).toEqual([]);
  });
});
