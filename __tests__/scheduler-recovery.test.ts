import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ findMany: vi.fn(), updateMany: vi.fn() }));
const alert = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@/lib/db/client", () => ({ prisma: { scheduledPost: db } }));
vi.mock("@/lib/publishing/alerts", () => ({ alertPostFailed: alert }));

import { recoverStuckPosts } from "@/lib/publishing/publish-due";

beforeEach(() => {
  vi.clearAllMocks();
  db.findMany.mockResolvedValue([{ id: "partial-post" }, { id: "first-attempt" }]);
  db.updateMany.mockResolvedValue({ count: 1 });
});

describe("interrupted publishing recovery", () => {
  it("holds every interrupted post for review instead of automatically replaying it", async () => {
    await expect(recoverStuckPosts()).resolves.toBe(2);
    expect(db.updateMany).toHaveBeenCalledTimes(2);
    for (const call of db.updateMany.mock.calls) {
      expect(call[0].data.status).toBe("FAILED");
      expect(call[0].data.errorMessage).toMatch(/Check every selected platform/);
    }
    expect(alert).toHaveBeenCalledWith("partial-post");
    expect(alert).toHaveBeenCalledWith("first-attempt");
  });
});

