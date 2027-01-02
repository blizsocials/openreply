import { beforeEach, describe, expect, it, vi } from "vitest";
import { addUp } from "@/lib/connect/google-business-results";
import { reportDays } from "@/lib/connect/for-client";
import { tiktokResults } from "@/lib/connect/tiktok-results";

const zernio = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/connect/zernio-tiktok", () => ({ zernio, open: async () => ({ key: "k", accountId: "a1" }) }));

beforeEach(() => zernio.mockReset());

describe("TikTok results", () => {
  it("asks for the unpaid counts only, in the chosen days", async () => {
    zernio.mockResolvedValueOnce({ data: [{ metrics: { followers: 12, postCount: 1, views: 40, likes: 0, comments: null } }] }).mockResolvedValueOnce({ data: [] });
    const r = await tiktokResults("c1", "2027-01-01", "2027-01-02");
    for (const [, path] of zernio.mock.calls) { expect(path).not.toContain("IncludingPaid"); expect(path).toContain("fromDate=2027-01-01"); expect(path).toContain("accountId=a1"); }
    expect(r).toMatchObject({ followers: 12, videos: 1, views: 40, likes: 0, comments: null, shares: null });
  });
  it("gives unknowns, not zeros, before the first reading", async () => {
    zernio.mockResolvedValue({ data: [] });
    expect(await tiktokResults("c1", "2027-01-01", "2027-01-02")).toMatchObject({ followers: null, views: null, top: [] });
  });
});

describe("Google Business results", () => {
  const s = (dailyMetric: string, ...v: Array<string | undefined>) => ({ dailyMetric, timeSeries: { datedValues: v.map((value) => ({ value })) } });
  it("adds phone and computer together and keeps unknown apart from zero", () => {
    expect(addUp({ multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [s("BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "2", undefined), s("BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "3"), s("CALL_CLICKS", "0"), s("WEBSITE_CLICKS", undefined)] }] }))
      .toEqual({ search: 5, maps: null, calls: 0, directions: null, website: null });
  });
});

describe("report days", () => {
  it("takes real days in order only", () => {
    const d = (a: string, b: string) => reportDays(new URLSearchParams({ since: a, until: b }));
    expect(d("2027-01-01", "2027-01-02")).toEqual({ since: "2027-01-01", until: "2027-01-02" });
    expect(d("2027-01-03", "2027-01-02")).toBeNull();
    expect(d("x", "2027-01-02")).toBeNull();
  });
});
