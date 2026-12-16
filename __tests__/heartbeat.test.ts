import { describe, it, expect, vi } from "vitest";

const state = { fail: false, calls: [] as unknown[] };
vi.mock("@/lib/db/client", () => ({
  prisma: {
    systemHeartbeat: {
      upsert: (arg: unknown) => {
        state.calls.push(arg);
        return state.fail ? Promise.reject(new Error("down")) : Promise.resolve({});
      },
    },
  },
}));
import { recordHeartbeat } from "@/lib/db/heartbeat";

describe("recordHeartbeat", () => {
  it("writes one row and returns true", async () => {
    state.fail = false;
    expect(await recordHeartbeat("x")).toBe(true);
    expect((state.calls[0] as { where: { id: string } }).where.id).toBe("x");
  });
  it("never throws when the database fails", async () => {
    state.fail = true;
    expect(await recordHeartbeat("x")).toBe(false);
  });
});
