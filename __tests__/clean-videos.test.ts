import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@vercel/blob", () => ({ del: vi.fn(), list: vi.fn() }));
import { canClear, canDelete } from "@/lib/publishing/clean-videos";

const now = new Date("2027-01-10T12:00:00Z");
const old = new Date("2027-01-05T12:00:00Z");
const recent = new Date("2027-01-09T12:00:00Z");

describe("canDelete", () => {
  it("deletes once every use posted over 48 hours ago", () => {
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
  it("waits the full 48 hours", () => {
    const at = (h: number) => [{ status: "PUBLISHED", publishedAt: new Date(now.getTime() - h * 3_600_000), repeatEveryDays: null }];
    expect(canDelete(at(47), now)).toBe(false); expect(canDelete(at(49), now)).toBe(true);
  });
});

describe("emptying the older storage", () => {
  const f = (name: string, used: string[]) => ({ name, used, size: 1, at: "" });
  it("takes videos nobody is waiting for and leaves the rest", () => {
    expect(canClear(f("videos/a.mp4", []))).toBe(true); expect(canClear(f("videos/a.mp4", ["PUBLISHED", "DRAFT"]))).toBe(true);
    expect(canClear(f("videos/a.mp4", ["PUBLISHED", "SCHEDULED"]))).toBe(false); expect(canClear(f("videos/a.mp4", ["FAILED"]))).toBe(false);
    expect(canClear(f("logo.png", []))).toBe(false);
  });
});
