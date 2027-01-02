import { afterEach, describe, expect, it, vi } from "vitest";
import { generate } from "@/lib/growth/ai";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("when the better models are slow", () => {
  it("still asks the quick one before a waiting customer's time is up", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const waits: number[] = [], real = AbortSignal.timeout;
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => { waits.push(ms); return real.call(AbortSignal, 60_000); });
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      if (!/lite/.test(url)) throw new Error("timeout");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Hello" }] } }] }));
    }));
    expect(await generate("hi", { timeoutMs: 20_000, deadlineMs: 30_000 })).toBe("Hello");
    expect(asked.length).toBe(3);
    // The two slow ones together leave the third at least 8 seconds.
    expect(waits[0] + waits[1]).toBeLessThanOrEqual(22_000);
    // The next message goes straight to the one that answers.
    asked.length = 0;
    await generate("hi", { timeoutMs: 20_000, deadlineMs: 30_000 });
    expect(asked[0]).not.toMatch(/models\/gemini-flash-latest/);
    expect(asked.length).toBeLessThan(3);
  });
});
