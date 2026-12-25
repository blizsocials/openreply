import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@vercel/blob", () => ({ del: vi.fn() }));
import { canDelete } from "@/lib/publishing/clean-videos";

const now = new Date("2027-01-10T12:00:00Z");
const old = new Date("2027-01-05T12:00:00Z");
const recent = new Date("2027-01-09T12:00:00Z");

describe("canDelete", () => {
  it("deletes once every use posted over 3 days ago", () => {
    expect(canDelete([{ status: "PUBLISHED", publishedAt: old, repeatEveryDays: null }], now)).toBe(true);
  });
  it("keeps a video posted recently", () => {
    expect(canDelete([{ status: "PUBLISHED", publishedAt: recent, repeatEveryDays: null }], now)).toBe(false);
  });
  it("keeps a video another post still needs", () => {
    expect(canDelete([{ status: "PUBLISHED", publishedAt: old, repeatEveryDays: null }, { status: "SCHEDULED", publishedAt: null, repeatEveryDays: null }], now)).toBe(false);
  });
  it("keeps a repeating post's video", () => {
    expect(canDelete([{ status: "PUBLISHED", publishedAt: old, repeatEveryDays: 30 }], now)).toBe(false);
  });
  it("keeps a failed post's video", () => {
    expect(canDelete([{ status: "FAILED", publishedAt: null, repeatEveryDays: null }], now)).toBe(false);
  });
});
