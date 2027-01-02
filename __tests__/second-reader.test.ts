import { describe, expect, it } from "vitest";
import { keptBy } from "@/lib/studio/openings";
describe("the second reader", () => {
  it("keeps only real numbers, in the order given", () => { expect([...keptBy('{"keep":[3,0,"1",99,-1,2.5]}', 5)!]).toEqual([3, 0, 1]); });
  it("says nothing rather than letting unchecked lines through", () => { expect(keptBy("sorry", 5)).toBeNull(); expect(keptBy("", 5)).toBeNull(); expect(keptBy('{"keep":"all"}', 5)).toBeNull(); expect(keptBy('{"keep":[]}', 5)!.size).toBe(0); });
});
