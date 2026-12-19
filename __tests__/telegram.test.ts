import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: (s: string) => s }));

import { telegramPublish } from "@/lib/connect/telegram";

afterEach(() => vi.restoreAllMocks());

function mockFetch(result: unknown) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ ok: true, result }) };
  });
  return calls;
}

describe("telegramPublish", () => {
  it("sends words alone with sendMessage", async () => {
    const calls = mockFetch({ message_id: 7 });
    expect(await telegramPublish("T", "-100123", "Hello")).toBe("7");
    expect(calls[0].url).toContain("/botT/sendMessage");
    expect(calls[0].body.chat_id).toBe(-100123);
  });
  it("sends one image with sendPhoto and several with sendMediaGroup", async () => {
    let calls = mockFetch({ message_id: 8 });
    await telegramPublish("T", "-100123", "Hi", ["https://x/a.jpg"]);
    expect(calls[0].url).toContain("/sendPhoto");
    calls = mockFetch([{ message_id: 9 }, { message_id: 10 }]);
    expect(await telegramPublish("T", "-100123", "Hi", ["https://x/a.jpg", "https://x/b.jpg"])).toBe("9");
    expect(calls[0].url).toContain("/sendMediaGroup");
  });
});
