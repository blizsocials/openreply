import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeFacebookLoginToken } from "@/lib/meta/facebook-login";
import { subscribeFacebookPageAutomation, subscribeFacebookPageFields } from "@/lib/meta/facebook-inbox";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Facebook Page webhook subscription", () => {
  it("preserves the existing leadgen field while adding feed and messages", async () => {
    vi.stubEnv("FACEBOOK_APP_ID", "our-app");
    const requests: Array<{ url: URL; method: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
      requests.push({ url: new URL(input), method: init?.method ?? "GET" });
      return new Response(JSON.stringify(requests.length === 1
        ? { data: [{ id: "our-app", subscribed_fields: ["leadgen"] }] }
        : { success: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const token = encodeFacebookLoginToken({ ig: "ig-1", page: "page-1", t: "page-token" });
    expect(await subscribeFacebookPageAutomation(token)).toEqual({ success: true });
    expect(requests).toHaveLength(2);
    expect(requests[0].url.pathname).toContain("/page-1/subscribed_apps");
    expect(requests[1].method).toBe("POST");
    expect(requests[1].url.searchParams.get("subscribed_fields")).toBe("leadgen,feed,messages");
  });

  it("does not replace fields when requested fields are already present", async () => {
    vi.stubEnv("FACEBOOK_APP_ID", "our-app");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "our-app", subscribed_fields: ["leadgen", "feed"] }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const token = encodeFacebookLoginToken({ ig: "ig-1", page: "page-1", t: "page-token" });
    expect(await subscribeFacebookPageFields(token, ["feed"])).toEqual({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
