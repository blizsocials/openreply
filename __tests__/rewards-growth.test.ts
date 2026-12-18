import { describe, expect, it } from "vitest";
import { config, contact, entry, pick } from "../app/api/rewards/[...path]/campaign-rules";

const wheel = (extra: Record<string, unknown> = {}) => config({ type: "Spin wheel", title: "Win", copy: "Spin to win", options: ["Big", "Small"], ...extra })!;

describe("rewards growth rules", () => {
  it("keeps old campaigns working with safe defaults", () => {
    const page = wheel();
    expect(page.weights).toEqual([1, 1]);
    expect(page.stock).toEqual([null, null]);
    expect(page.perPerson).toBe(1);
    expect(page.collect).toEqual([]);
  });
  it("never picks a prize that is out of stock", () => {
    for (let i = 0; i < 200; i++) expect(pick(["Big", "Small"], [1000, 1], [false, true])).toBe(1);
    expect(pick(["Big"], [1], [false])).toBe(-1);
    expect(entry(wheel(), {}, [false, false])).toBeNull();
  });
  it("respects odds", () => {
    let big = 0;
    for (let i = 0; i < 4000; i++) if (pick(["Big", "Small"], [3, 50], [true, true]) === 0) big++;
    expect(big).toBeLessThan(400);
  });
  it("rejects bad odds and stock", () => {
    expect(wheel({ weights: [0, 1] })).toBeNull();
    expect(wheel({ stock: [-1, null] })).toBeNull();
  });
  it("normalises Nigerian phone numbers and enforces required details", () => {
    const page = wheel({ collect: ["name", "phone"], phoneRequired: true, fields: ["Area"] });
    expect(contact(page, { name: "Ada", phone: "0803 123 4567", answers: { Area: "Ikeja" } })).toEqual({ name: "Ada", company: "", phone: "2348031234567", answers: { Area: "Ikeja" } });
    expect(contact(page, { name: "Ada", phone: "", answers: { Area: "Ikeja" } })).toBeNull();
    expect(contact(page, { name: "Ada", phone: "08031234567", answers: {} })).toBeNull();
  });
  it("advocate sign-ups become advocates", () => {
    const page = config({ type: "Advocates", title: "Refer", copy: "Refer friends", reward: "N5,000 credit" })!;
    expect(entry(page, {})?.state).toBe("advocate");
  });
  it("limits entries to chosen country codes", () => {
    const page = wheel({ collect: ["phone"], countries: ["234"] });
    expect(contact(page, { phone: "08031234567" })?.phone).toBe("2348031234567");
    expect(contact(page, { phone: "+44 7700 900123" })).toBeNull();
    expect(contact(page, {})).toBeNull();
  });
});

describe("premium designs", () => {
  it("keeps premium skin, tiers, badge and brand name, and lets optional questions be skipped", () => {
    const page = config({ type: "Waitlist", title: "Be a founding parent", copy: "Join the list", skin: "pass", badge: "Launching soon", brandName: "Schoolhub", tiers: ["Guest | Seat", "VIP | Front"], collect: ["name", "phone"], fields: ["Child's class (optional)", "City"] });
    const pg = page as unknown as Record<string, unknown>;
    expect(pg?.skin).toBe("pass");
    expect(pg?.badge).toBe("Launching soon");
    expect(pg?.brandName).toBe("Schoolhub");
    expect(pg?.tiers).toBe("Guest | Seat\nVIP | Front");
    expect(contact(page!, { name: "Ada", phone: "08031234567", answers: { City: "Lagos" } })?.answers).toEqual({ City: "Lagos" });
    expect(contact(page!, { name: "Ada", phone: "08031234567", answers: {} })).toBeNull();
  });
  it("rejects a logo that is not an image", () => {
    expect(config({ type: "Waitlist", title: "T", copy: "C", logo: "data:text/html;base64,PGI+" })).toBeNull();
  });
});
