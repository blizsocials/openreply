import { afterEach, describe, expect, it, vi } from "vitest";
import { generate } from "@/lib/growth/ai";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("when the better models are slow", () => {
  it("still asks the quick one before a waiting customer's time is up", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const waits: number[] = [], real = AbortSignal.timeout;
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => { waits.push(ms); return real.call(AbortSignal, ms); } /* the real one, so a wait it refuses fails here too */);
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      if (!/lite/.test(url)) throw new Error("timeout");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Hello" }] } }] }));
    }));
    expect(await generate("hi", { timeoutMs: 20_000, deadlineMs: 30_000 })).toBe("Hello");
    expect(asked.length).toBe(3);
    expect(waits.every(Number.isInteger)).toBe(true);
    // The two slow ones together leave the third at least 8 seconds.
    expect(waits[0] + waits[1]).toBeLessThanOrEqual(22_000);
    // The next message goes straight to the one that answers.
    asked.length = 0;
    await generate("hi", { timeoutMs: 20_000, deadlineMs: 30_000 });
    expect(asked[0]).not.toMatch(/models\/gemini-flash-latest/);
    expect(asked.length).toBeLessThan(3);
  });

  it("asks the next model when the first is busy, for long writing too", async () => {
    vi.resetModules();
    const fresh = await import("@/lib/growth/ai");
    vi.stubEnv("GEMINI_API_KEY", "test");
    const asked: string[] = []; let clock = 1_800_000_000_000;
    const now = vi.spyOn(Date, "now").mockImplementation(() => (clock += 1237)); // odd times make fractions
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { asked.push(url); return asked.length === 1 ? new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Written" }] } }] })); }));
    expect(await fresh.generate("hi", { timeoutMs: 50_000 })).toBe("Written");
    expect(asked.length).toBe(2);
    now.mockRestore();
  });
});
