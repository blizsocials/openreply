import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const ok = (t: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }));
const no = (status: number, e: object = {}) => new Response(JSON.stringify({ error: { message: "no", ...e } }), { status });
const day = { details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] };
let asked: string[] = [], answer: (m: string) => Response = () => ok("yes");
beforeEach(() => { vi.resetModules(); vi.stubEnv("GEMINI_API_KEY", "k"); asked = []; vi.stubGlobal("fetch", vi.fn(async (u: string) => { const m = /models\/([^:]+)/.exec(u)![1]; asked.push(m); return answer(m); })); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const ai = () => import("@/lib/growth/ai");

describe("moving between the free models", () => {
  it("uses the next model when one has nothing left today, and does not ask it again", async () => {
    answer = (m) => (m === "gemini-flash-lite-latest" ? no(429, day) : ok("2 – 3"));
    const { generate } = await ai();
    expect(await generate("x", { fast: true })).toBe("2 to 3");
    await generate("x", { fast: true });
    expect(asked).toEqual(["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.5-flash-lite"]);
  });
  it("says when the whole day is used up", async () => {
    answer = () => no(429, day);
    const { generate } = await ai();
    await expect(generate("x")).rejects.toThrow(/allowance is used up. It starts again at/);
  });
  it("skips a retired model and stops at a mistake of ours", async () => {
    answer = (m) => (m === "gemini-flash-latest" ? no(404) : no(400, { message: "bad prompt" }));
    const { generate } = await ai();
    await expect(generate("x")).rejects.toThrow("bad prompt"); expect(asked).toHaveLength(2);
  });
  it("knows when Google's day starts again", async () => {
    const { nextAllowance } = await ai();
    expect(new Date(nextAllowance(new Date("2027-01-01T21:30:00Z"))).toISOString()).toBe("2027-01-02T08:00:00.000Z");
  });
});
