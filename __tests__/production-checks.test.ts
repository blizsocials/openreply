import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/connect/youtube", () => ({ youtubeAccessToken: vi.fn() }));
import { checkHook, checkScript, inventedNumbers, overlap, scoreOf } from "@/lib/growth/production";

describe("Production Suite checks", () => {
  it("flags numbers the brief never gave", () => {
    expect(inventedNumbers("We saved 47% for 3,000 clients", "3,000 clients served")).toEqual(["47%"]);
    expect(inventedNumbers("3 mistakes", "")).toEqual([]);
  });
  it("measures copying", () => {
    expect(overlap("nobody tells you this about delivery", "nobody tells you this about delivery")).toBe(1);
    expect(overlap("your rider is costing you sales", "nobody tells you this about delivery")).toBeLessThan(0.3);
  });
  it("fails a long, invented hook and passes a tight one", () => {
    const long = checkHook({ spoken: "So today I want to talk to you about something that I think is really very important for 90% of you", onScreen: "x", visual: "me", type: "question", why: "" }, "", undefined, undefined);
    expect(long.find((c) => c.id === "first3")?.pass).toBe(false);
    expect(long.find((c) => c.id === "truth")?.pass).toBe(false);
    const tight = checkHook({ spoken: "Your rider is losing you Friday sales", onScreen: "Friday deliveries fail", visual: "rider stuck in traffic", type: "mistake", why: "" }, "", undefined, { clearIn3s: true, specific: true, curiosity: true, sendable: true, note: "" });
    expect(scoreOf(tight)).toBe(100);
  });
  it("scores script structure: payoff late, but/therefore, re-hooks", () => {
    const beats = Array.from({ length: 6 }, (_, i) => ({ time: `${i * 5}-${i * 5 + 5}s`, purpose: "", spoken: "Short line here", onScreen: "", visual: "v", link: i === 0 ? "" : i % 2 ? "but" : "therefore", technique: i % 2 ? "re-hook reveal" : "show" }));
    const good = checkScript({ title: "t", lengthSeconds: 30, emotion: "excitement", openLoop: { question: "why?", closedAtBeat: 5 }, peakBeat: 4, beats, ending: "loops back to the first line", sendReason: "your business partner", caption: "" }, "", null);
    expect(good.every((c) => c.pass)).toBe(true);
    const early = checkScript({ title: "t", lengthSeconds: 30, emotion: "", openLoop: { question: "why?", closedAtBeat: 1 }, peakBeat: 1, beats: beats.map((b, i) => (i ? { ...b, link: "and then" } : b)), ending: "thanks", sendReason: "", caption: "" }, "", null);
    expect(early.find((c) => c.id === "gap")?.pass).toBe(false);
    expect(early.find((c) => c.id === "butTherefore")?.pass).toBe(false);
  });
});
