import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askWeb, canAskWeb, fromWorker } from "@/lib/ops/ask-web";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("the worker asking the website", () => {
  it("only the worker, signed with the shared key, for five minutes", async () => {
    vi.stubEnv("ENCRYPTION_KEY", "k".repeat(64)); vi.stubEnv("NEXTAUTH_URL", "https://x.test"); expect(canAskWeb()).toBe(false); vi.stubEnv("BLIZ_WORKER", "1"); expect(canAskWeb()).toBe(true);
    let seen: RequestInit = {}; vi.stubGlobal("fetch", async (_: string, i: RequestInit) => { seen = i; return new Response(JSON.stringify({ success: true, data: "hi" })); });
    expect(await askWeb("ai", { prompt: "x" })).toBe("hi");
    const h = seen.headers as Record<string, string>, body = seen.body as string;
    expect(fromWorker(h["x-bliz-at"], h["x-bliz-sign"], body)).toBe(true);
    expect(fromWorker(h["x-bliz-at"], h["x-bliz-sign"], body + " ")).toBe(false);
    expect(fromWorker(h["x-bliz-at"], h["x-bliz-sign"], body, Date.now() + 400_000)).toBe(false);
    expect(fromWorker(h["x-bliz-at"], createHmac("sha256", "other").update(`${h["x-bliz-at"]}.${body}`).digest("hex"), body)).toBe(false);
    expect(fromWorker(null, null, body)).toBe(false);
  });
});
