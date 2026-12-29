import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({
  prisma: {
    socialConnection: {
      findUnique: vi.fn(async () => ({
        platform: "threads",
        accessToken: "encrypted-test-token",
        expiresAt: new Date("2099-01-01"),
      })),
    },
  },
}));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: () => "test-token", encryptToken: (token: string) => token }));
vi.mock("@/lib/connect/refresh-on-web", () => ({ hasEnv: () => false, refreshOnWeb: vi.fn() }));

import { postToThreads } from "@/lib/connect/threads";

const ok = (body: object) => new Response(JSON.stringify(body), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe("Threads text publishing", () => {
  it("creates on /me, waits for the container, then publishes its ID", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: URL) => {
      const url = new URL(String(input));
      calls.push(`${url.pathname}?${url.searchParams.get("creation_id") ?? ""}`);
      if (url.pathname.endsWith("/me/threads")) return ok({ id: "container-1" });
      if (url.pathname.endsWith("/container-1")) return ok({ status: "FINISHED" });
      if (url.pathname.endsWith("/me/threads_publish")) return ok({ id: "post-1" });
      throw new Error(`Unexpected path ${url.pathname}`);
    }));

    await expect(postToThreads("connection-1", "Test text", { images: [], video: null })).resolves.toBe("post-1");
    expect(calls).toEqual([
      "/v1.0/me/threads?",
      "/v1.0/container-1?",
      "/v1.0/me/threads_publish?container-1",
    ]);
  });

  it("identifies the failing Graph operation without exposing its token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "The requested resource does not exist" } }), { status: 400 })));
    await expect(postToThreads("connection-1", "Test text", { images: [], video: null }))
      .rejects.toThrow("Threads create container: The requested resource does not exist");
  });
});

