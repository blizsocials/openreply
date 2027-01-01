import { describe, expect, it } from "vitest";
import { heatOf, rank, withHeat, type State } from "@/components/inbox/types";
import { heatTags } from "@/lib/growth/heat";

const st = (labels: string[], priority = false) => ({ key: "k", assigneeId: null, priority, followUp: false, note: null, labels }) as State;

describe("lead rating", () => {
  it("keeps one rating at a time and never loses other labels", () => {
    expect(withHeat(["Hot", "Lead", "Order"], "Cold")).toEqual(["Cold", "Lead", "Order"]);
    expect(withHeat(["Hot", "Lead"], null)).toEqual(["Lead"]);
    expect(heatOf(st(["Lead", "Warm"]))).toBe("Warm");
  });
  it("puts Priority first, then Hot, and Cold last", () => {
    const order = [st(["Cold"]), st([]), st(["Warm"]), st(["Hot"]), st([], true)].sort((a, b) => rank(a) - rank(b));
    expect(order.map((s) => (s.priority ? "Priority" : heatOf(s)))).toEqual(["Priority", "Hot", "Warm", null, "Cold"]);
  });
  it("never lets a Hot lead with time to spare hide somebody about to run out", () => {
    expect(rank(st([]), 2)).toBeLessThan(rank(st(["Hot"]), 22));
    expect(rank(st(["Cold"]), 2)).toBeGreaterThan(rank(st(["Hot"]), 22));
  });
  it("writes one rating in Contacts and leaves other tags alone", () => {
    expect(heatTags(["lead", "hot lead", "customer"], "Warm")).toEqual(["lead", "customer", "warm lead"]);
    expect(heatTags(["lead", "cold lead"], null)).toEqual(["lead"]);
  });
});
