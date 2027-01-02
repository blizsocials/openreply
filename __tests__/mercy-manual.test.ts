import { describe, expect, it } from "vitest";
import { bookingLink, callWanted, checkReply, DISCOVER_URL, isClient, isUpsetClient } from "@/lib/mercy/brain";
import { MERCY_PLAYBOOK } from "@/lib/mercy/playbook";

describe("the sales manual", () => {
  it("turns every old booking link into the discovery page", () => { for (const u of ["https://calendly.com/blizsocials/30min", "", "https://docs.google.com/forms/d/x", "https://forms.gle/x"]) expect(bookingLink(u)).toBe(DISCOVER_URL); });
  it("covers each situation the manual trains on", () => { for (const t of ["AFTER THE LINK", "They missed the call", "move a call", "Somebody else decides", "already sent them a proposal", "wants to stop", "Something went wrong", "blizsocials.com/partners", "Let me think about it", "Can I get a discount", "too expensive"]) expect(MERCY_PLAYBOOK).toContain(t); });
  it("knows that asking for the calendar is asking for a call", () => { expect(callWanted([{ from: "them", text: "Send me your Calendly please" }] as never)).toBe(true); expect(callWanted([{ from: "them", text: "How much is it?" }] as never)).toBe(false); });
  it("has no long dashes for her to copy", () => { expect(MERCY_PLAYBOOK).not.toMatch(/[\u2013\u2014]/); });
});

describe("somebody we already work for", () => {
  const say = (text: string) => [{ from: "them", text }] as never, ctx = (text: string) => ({ lines: say(text), step: null, link: DISCOVER_URL }) as never;
  it("is known by what they say", () => {
    for (const t of ["I am your client. Results are slow", "The post went live with the wrong price. This is embarrassing!", "I am on your Ignition package"]) expect(isClient(say(t)), t).toBe(true);
    for (const t of ["How much is your package?", "I want more clients for my shop", "My page is going wrong, can you help?", "I need a customer"]) expect(isClient(say(t)), t).toBe(false);
  });
  it("is never sold to when something is wrong", () => {
    const t = "The post went live with the wrong price. This is embarrassing!";
    expect(isUpsetClient(say(t))).toBe(true);
    expect(checkReply("So sorry! Our Ignite Starter is ₦85,000. Shall we update the post?", ctx(t)).join(" ")).toContain("Do not sell");
    expect(checkReply("Let us pull that down and fix it right away.", ctx(t)).join(" ")).toContain("cannot fix it yourself");
    expect(checkReply("Thank you for telling me. The wrong price on that post should not have happened. I am passing this to Loveth now, and she will come back to you today.", ctx(t))).toEqual([]);
  });
  it("still gives new people the price when they ask", () => { expect(checkReply("Happy to help!", ctx("How much is it?")).join(" ")).toContain("asked about price"); });
});
