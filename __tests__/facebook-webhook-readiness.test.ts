import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ getBaseUrl: () => "https://automations.blizsocials.com", getMetaGraphApiVersion: () => "v25.0" }));
import { getFacebookWebhookReadiness } from "@/lib/meta/facebook-webhook-readiness";

describe("Facebook app webhook readiness", () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => { process.env.FACEBOOK_APP_ID = "app-1"; process.env.FACEBOOK_APP_SECRET = "test-secret"; });
  afterEach(() => { globalThis.fetch = originalFetch; delete process.env.FACEBOOK_APP_ID; delete process.env.FACEBOOK_APP_SECRET; });

  it("fails closed when the Page object has no app callback", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
    expect(await getFacebookWebhookReadiness()).toEqual({ ready: false, callbackMatches: false, feed: false, messages: false, leadgen: false, active: false });
  });

  it("requires the exact callback, both fields and an active subscription", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ object: "page", callback_url: "https://automations.blizsocials.com/api/webhook", fields: ["leadgen", "feed", "messages"], active: true }] }) });
    globalThis.fetch = fetchMock;
    expect((await getFacebookWebhookReadiness()).ready).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v25.0/app-1/subscriptions");
    expect(init.headers.Authorization).toBe("Bearer app-1|test-secret");
    expect(url).not.toContain("test-secret");
  });

  it("refuses a callback pointed at another service", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ object: "page", callback_url: "https://elsewhere.example/api/webhook", fields: ["leadgen", "feed", "messages"], active: true }] }) });
    expect((await getFacebookWebhookReadiness()).ready).toBe(false);
  });

  it("holds Facebook replies if Academy leadgen is missing", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ object: "page", callback_url: "https://automations.blizsocials.com/api/webhook", fields: ["feed", "messages"], active: true }] }) });
    expect(await getFacebookWebhookReadiness()).toMatchObject({ ready: false, leadgen: false });
  });
});
