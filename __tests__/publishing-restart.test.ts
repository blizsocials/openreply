import { beforeEach, describe, expect, it, vi } from "vitest";

const updateMany = vi.fn(), findMany = vi.fn(), findUnique = vi.fn(), update = vi.fn();
const alert = vi.fn(async () => undefined);
vi.mock("@/lib/db/client", () => ({ prisma: { scheduledPost: { updateMany, findMany, findUnique, findUniqueOrThrow: findUnique, findFirst: findUnique, update } } }));
vi.mock("@/lib/publishing/alerts", () => ({ alertPostFailed: alert }));

describe("a release while posts are going out", () => {
  beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); updateMany.mockResolvedValue({ count: 1 }); update.mockResolvedValue({}); });

  it("holds interrupted posts without replaying them", async () => {
    findMany.mockResolvedValue([{ id: "a", attempts: 3 }, { id: "b", attempts: 6 }]);
    const { recoverStuckPosts } = await import("@/lib/publishing/publish-due");
    await recoverStuckPosts();
    expect(updateMany.mock.calls.map((c) => [c[0].where.id, c[0].data.status])).toEqual([["a", "FAILED"], ["b", "FAILED"]]);
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it("holds what it could not finish, and takes nothing new", async () => {
    const m = await import("@/lib/publishing/publish-due");
    findUnique.mockReturnValue(new Promise(() => {}));
    findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "slow", attempts: 0, instagramAccountId: "x" }]);
    void m.publishDuePosts();
    await vi.waitFor(() => expect(findUnique).toHaveBeenCalled());
    expect(await m.finishPublishing(300)).toBe(1);
    expect(updateMany.mock.lastCall![0]).toMatchObject({ where: { id: "slow", status: "PUBLISHING" }, data: { status: "FAILED" } });
    const before = updateMany.mock.calls.length;
    findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "next", attempts: 0, instagramAccountId: "y" }]);
    await m.publishDuePosts();
    expect(updateMany.mock.calls.length).toBe(before);
  });

  it("stops at once when nothing is going out", async () => {
    const { finishPublishing } = await import("@/lib/publishing/publish-due");
    expect(await finishPublishing(5000)).toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
  });
});

