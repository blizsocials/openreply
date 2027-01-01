import { describe, expect, it } from "vitest";
import { checkPlan, emptyPlan, planSchema, planText } from "@/lib/ads/plan";
import { tagged, targetingOf } from "@/lib/meta/create-ad";
import { STARTERS } from "@/lib/flows/starters";

const v = (x = {}) => ({ id: "a", name: "The offer", mediaUrl: "https://x.test/a.jpg", kind: "image" as const, text: "Send a parcel this week", headline: "We pick up today", pinId: "", ...x });
describe("ad plans", () => {
  it("lists what is missing and stops until it is there", () => {
    expect(checkPlan("meta", emptyPlan()).filter((x) => x.stop).map((x) => x.text)).toEqual(["Choose the client's Page", "Add at least one ad"]);
    expect(checkPlan("meta", { ...emptyPlan(), pageId: "1", versions: [v()] }).some((x) => x.stop)).toBe(false);
    expect(checkPlan("google", { ...emptyPlan(), goal: "calls", link: "https://x.test", versions: [v({ mediaUrl: "" })] }).find((x) => x.stop)?.text).toBe("Add what people search for");
  });
  it("warns about words that get ads rejected", () => {
    expect(checkPlan("meta", { ...emptyPlan(), pageId: "1", versions: [v({ text: "Guaranteed to clear your acne" })] }).filter((x) => !x.ok).length).toBeGreaterThanOrEqual(3);
  });
  it("keeps to the people chosen", () => {
    const t = targetingOf({ ...emptyPlan(), places: [{ key: "NG", name: "Nigeria", type: "country" }, { key: "9", name: "Ikeja", type: "city" }], gender: "women", ageMin: 25, ageMax: 45, exclude: [{ id: "7", name: "Buyers" }] });
    expect(t).toMatchObject({ geo_locations: { countries: ["NG"], cities: [{ key: "9" }] }, genders: [2], age_min: 25, age_max: 45, excluded_custom_audiences: [{ id: "7" }], targeting_automation: { advantage_audience: 0 } });
    expect(targetingOf(emptyPlan()).targeting_automation.advantage_audience).toBe(1);
  });
  it("tags links without touching tags already there", () => {
    expect(tagged("https://x.test/a?utm_source=mine", "Jan", "One")).toBe("https://x.test/a?utm_source=mine&utm_medium=paid_social&utm_campaign=Jan&utm_content=One");
  });
  it("writes a plan somebody can paste, and refuses unsafe links", () => {
    expect(planText("google", "Dispatch", { ...emptyPlan(), searches: ["dispatch rider near me"], versions: [v()] }, "NGN")).toContain("Searches: dispatch rider near me");
    expect(planSchema.safeParse({ link: "javascript:alert(1)" }).success).toBe(false);
  });
  it("has valid ready-made automations for every business", () => {
    expect(STARTERS.length).toBeGreaterThan(25);
    for (const s of STARTERS) expect(!!s.ig !== !!s.config).toBe(true);
  });
});
