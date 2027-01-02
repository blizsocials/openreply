import { describe, expect, it, vi } from "vitest";
import { askingAgain } from "@/lib/ask-again";
import { withWorkspace } from "@/lib/growth/http";
import { getCurrentWorkspaceId } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({ getCurrentWorkspaceId: vi.fn() }));
const res = (status: number, h: Record<string, string> = {}) => new Response("{}", { status, headers: { "content-type": "application/json", ...h } });
const run = async (answers: Response[], url: string, init?: RequestInit) => { const real = vi.fn(async () => answers.shift()!); const r = await askingAgain(real as never, "https://a.b", [1, 1, 1])(url, init); return [r.status, real.mock.calls.length]; };

describe("asking again when it is busy", () => {
  it("reads again until it answers, and gives up in the end", async () => {
    expect(await run([res(503, { "x-busy": "started" }), res(200)], "/api/x")).toEqual([200, 2]);
    expect(await run([1, 2, 3, 4].map(() => res(503, { "x-busy": "started" })), "https://a.b/api/x")).toEqual([503, 4]);
  });
  it("saves again only when nothing had started", async () => {
    expect(await run([res(503, { "x-busy": "not-started" }), res(200)], "/api/x", { method: "POST", body: "{}" })).toEqual([200, 2]);
    expect(await run([res(503, { "x-busy": "started" })], "/api/x", { method: "POST", body: "{}" })).toEqual([503, 1]);
    expect(await run([res(500, { "content-type": "text/html" })], "/api/x", { method: "POST", body: "{}" })).toEqual([500, 1]);
  });
  it("leaves real errors and other websites alone", async () => {
    expect(await run([res(500)], "/api/x")).toEqual([500, 1]);
    expect(await run([res(503, { "x-busy": "started" })], "https://other.com/api/x")).toEqual([503, 1]);
  });
  it("is told by the server how far it got", async () => {
    vi.mocked(getCurrentWorkspaceId).mockRejectedValueOnce(new Error("too many clients already"));
    expect((await withWorkspace(async () => res(200))).headers.get("x-busy")).toBe("not-started");
    vi.mocked(getCurrentWorkspaceId).mockResolvedValue("w");
    expect((await withWorkspace(async () => { throw new Error("remaining connection slots are reserved"); })).headers.get("x-busy")).toBe("started");
    expect((await withWorkspace(async () => { throw new Error("No such post"); })).status).toBe(500);
  });
});
