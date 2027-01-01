import { describe, expect, it, vi } from "vitest";
import { sendOnce, Unconfirmed, unsureKeys, wasRefused, type Ids } from "@/lib/publishing/send-once";
import { plainReason } from "@/lib/publishing/reasons";

const base = (ids: Ids = {}) => { const saved: Ids[] = []; return { key: "c1", name: "LinkedIn (Blizsocials)", ids, saved, save: async (i: Ids) => { saved.push({ ...i }); } }; };
const lost = async (mark: () => Promise<void>) => { await mark(); throw new TypeError("fetch failed"); };

describe("sending once", () => {
  it("writes the note before the post is public, and the id after", async () => {
    const b = base();
    await sendOnce({ ...b, send: async (m) => { await m("box"); expect(unsureKeys(b.saved[0])).toEqual(["c1"]); return "id1"; } });
    expect(b.saved.at(-1)).toEqual({ c1: "id1" });
  });
  it("does not send again when the answer was lost and nobody can tell", async () => {
    const b = base(), again = vi.fn();
    await expect(sendOnce({ ...b, send: lost })).rejects.toThrow("fetch failed");
    await expect(sendOnce({ ...b, send: again })).rejects.toBeInstanceOf(Unconfirmed);
    expect(again).not.toHaveBeenCalled();
  });
  it("records it when the platform has it, and sends it when it certainly does not", async () => {
    const b = base(), send = vi.fn(async () => "new");
    await sendOnce({ ...b, send: lost }).catch(() => {});
    expect(await sendOnce({ ...b, send, look: async () => "there" })).toBe("there");
    expect(send).not.toHaveBeenCalled();
    const c = base();
    await sendOnce({ ...c, send: lost }).catch(() => {});
    expect(await sendOnce({ ...c, send, look: async () => null })).toBe("new");
  });
  it("tries again freely after a refusal, or a fault before anything was public", async () => {
    const b = base();
    await expect(sendOnce({ ...b, send: async (m) => { await m(); throw new Error("LinkedIn: The text is too long"); } })).rejects.toThrow();
    expect(unsureKeys(b.ids)).toEqual([]);
    await expect(sendOnce({ ...b, send: async () => { throw new TypeError("fetch failed"); } })).rejects.toThrow();
    expect(await sendOnce({ ...b, send: async (m) => { await m(); return "ok"; } })).toBe("ok");
  });
  it("keeps the note when the post went out but the database would not save it", async () => {
    const b = base(); let n = 0;
    const save = async () => { if (++n > 1) throw new Error("database is full"); };
    await expect(sendOnce({ ...b, save, send: async (m) => { await m(); return "out"; } })).rejects.toThrow("full");
    expect(unsureKeys(b.ids)).toEqual(["c1"]);
  });
  it("sends nothing when the note itself cannot be saved", async () => {
    const pub = vi.fn();
    await expect(sendOnce({ ...base(), save: async () => { throw new Error("down"); }, send: async (m) => { await m(); pub(); return "x"; } })).rejects.toThrow("down");
    expect(pub).not.toHaveBeenCalled();
  });
  it("knows a refusal from a lost answer", () => {
    expect(wasRefused(new Error("Meta 100: Invalid parameter"))).toBe(true);
    for (const m of ["Meta 2: An unexpected error has occurred", "Facebook 1: unknown", "LinkedIn: 502", "The operation timed out"]) expect(wasRefused(new Error(m))).toBe(false);
  });
  it("says it plainly", () => expect(plainReason(new Unconfirmed("LinkedIn (Blizsocials)").message)).toMatch(/^The connection dropped while sending to LinkedIn \(Blizsocials\)/));
});
