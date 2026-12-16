import { describe, it, expect, vi, beforeEach } from "vitest";
const upsert = vi.fn();
vi.mock("@/lib/db/client", () => ({ prisma: { systemHeartbeat: { upsert: (a: unknown) => upsert(a) } } }));
import { recordHeartbeat } from "@/lib/db/heartbeat";

describe("recordHeartbeat", () => {
  beforeEach(() => upsert.mockReset());
  it("writes one row and returns true", async () => {
    upsert.mockResolvedValue({});
    expect(await recordHeartbeat("x")).toBe(true);
    expect(upsert.mock.calls[0][0].where.id).toBe("x");
  });
  it("never throws when the database fails", async () => {
    upsert.mockImplementation(async () => { throw new Error("down"); });
    expect(await recordHeartbeat("x")).toBe(false);
  });
});
