import { describe, expect, it } from "vitest";
import { bookingLink, callWanted, DISCOVER_URL } from "@/lib/mercy/brain";
import { MERCY_PLAYBOOK } from "@/lib/mercy/playbook";

describe("the sales manual", () => {
  it("turns every old booking link into the discovery page", () => { for (const u of ["https://calendly.com/blizsocials/30min", "", "https://docs.google.com/forms/d/x", "https://forms.gle/x"]) expect(bookingLink(u)).toBe(DISCOVER_URL); });
  it("covers each situation the manual trains on", () => { for (const t of ["AFTER THE LINK", "They missed the call", "move a call", "Somebody else decides", "already sent them a proposal", "wants to stop", "Something went wrong", "blizsocials.com/partners", "Let me think about it", "Can I get a discount", "too expensive"]) expect(MERCY_PLAYBOOK).toContain(t); });
  it("knows that asking for the calendar is asking for a call", () => { expect(callWanted([{ from: "them", text: "Send me your Calendly please" }] as never)).toBe(true); expect(callWanted([{ from: "them", text: "How much is it?" }] as never)).toBe(false); });
  it("has no long dashes for her to copy", () => { expect(MERCY_PLAYBOOK).not.toMatch(/[\u2013\u2014]/); });
});
