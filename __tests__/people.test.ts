import { describe, expect, it } from "vitest";
import { answersOf, cameFrom, groupOf, inShort, showPhone, stageOf, withStage } from "@/lib/growth/people";
const LEAD = 'Filled the lead form "Retail Bundle Shelen Essentials Form" on Lumibusiness  (ad: Promoting lead generation: Create an account). are you looking for an inventory management software or pos?: yes; do you use any tools?: no; country: NG; company name: Ahsani provision  store; state: Jigawa';
describe("contacts in plain words", () => {
  it("reads a lead form", () => { expect(answersOf(LEAD).map((a) => a.a)).toEqual(["Yes", "No", "Ahsani provision  store", "Jigawa"]); expect(inShort(LEAD)).toBe("Ahsani provision store, Jigawa"); });
  it("makes a booking date readable", () => expect(answersOf('Filled the lead form "b" on B (ad: New). pick a date to get started: 2026-12-10T15:00:00+0100; country: NG')).toEqual([{ q: "Pick a date to get started", a: "Thu 10 December, 3 pm" }]));
  it("leaves other activity as it was said", () => { expect(inShort('Commented "CLAUDE" and got the CLAUDE DM on @x')).toBe('Said "CLAUDE"'); expect(inShort('Filled the lead form "b" on B')).toBe(""); expect(answersOf("Saved as a lead. budget: 5")).toEqual([]); });
  it("keeps one stage and every other tag", () => { expect(withStage(["VIP", "hot lead", "form: A"], "customer")).toEqual(["VIP", "form: A", "customer"]); expect(withStage(["hot lead"], "new")).toEqual([]); expect(stageOf(["cold lead", "customer"])).toBe("customer"); expect(stageOf(["lead ad"])).toBe("new"); });
  it("says where they came from", () => { expect(cameFrom("lead_ad", ["lead ad", "form: Retail Bundle Form"])).toBe("Retail Bundle form"); expect(cameFrom("whatsapp message", [])).toBe("WhatsApp"); });
  it("shows numbers and days the Nigerian way", () => { expect(showPhone("+2348031234567")).toBe("+234 803 123 4567"); expect(groupOf("2027-01-01T23:30:00Z", Date.parse("2027-01-02T08:00:00Z"))).toBe("Today"); expect(groupOf("2026-12-10T12:00:00Z", Date.parse("2027-01-02T08:00:00Z"))).toBe("December 2026"); });
});
