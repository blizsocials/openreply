import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/academy/intake", () => ({ sendLeadToAcademy: vi.fn() }));
vi.mock("@/lib/instagram/provider", () => ({ createInstagramContext: vi.fn() }));
vi.mock("@/lib/instagram/read-inbox", () => ({ getConversations: vi.fn(), getConversationMessages: vi.fn() }));
vi.mock("@/lib/instagram/send-messages", () => ({ sendDirectMessage: vi.fn() }));
vi.mock("@/lib/growth/contacts", () => ({ upsertContact: vi.fn() }));
vi.mock("@/lib/notify/email", () => ({ sendEmail: vi.fn(), workspaceEmails: vi.fn() }));

import { bookingLink, callWanted, checkReply, clean, DISCOVER_URL, offerInsteadOfLink, stripLinks, type ChatLine } from "@/lib/mercy/brain";
import { followUpDue } from "@/lib/mercy/run";

const ctx = (lines: ChatLine[], step: null | "nudge" | "never_booked" | "day3" | "day7" = null) => ({ lines, step, link: DISCOVER_URL });
const them = (text: string): ChatLine => ({ from: "them", text });
const us = (text: string): ChatLine => ({ from: "us", text });

describe("a full brief", () => { it("earns a fuller answer, and a short one is sent back", () => { const long = them("We need an agency to run our marketing. ".repeat(12)); expect(checkReply("word ".repeat(100), ctx([long]))).toEqual([]); expect(checkReply("Yes we can do that.", ctx([long]))[0]).toMatch(/full brief/); expect(checkReply("word ".repeat(100), ctx([them("Hi")]))[0]).toMatch(/Too long/); }); });
describe("Mercy house rules (sales manual)", () => {
  it("uses the discovery page instead of the old Calendly link", () => {
    expect(bookingLink("https://calendly.com/blizsocials/30min")).toBe(DISCOVER_URL);
    expect(bookingLink("")).toBe(DISCOVER_URL);
    expect(clean("Book here: https://calendly.com/blizsocials/30min")).toContain("blizsocials.com/discover");
  });

  it("flags the call link in a first reply", () => {
    const p = checkReply(`Hi! Book a free call here: ${DISCOVER_URL}`, ctx([them("Hi, I need help with my page")]));
    expect(p.some((x) => x.startsWith("Do not send the call link yet"))).toBe(true);
  });

  it("allows the link when they ask for a call", () => {
    expect(callWanted([them("Can we talk on a call?")])).toBe(true);
    expect(checkReply(`Wonderful! Pick a time here: ${DISCOVER_URL} Tell me once you have booked.`, ctx([them("Can we talk on a call?")]))).toEqual([]);
  });

  it("allows the link when they say yes to the offered session", () => {
    const lines = [them("I run a salon"), us("Would you like a free 30 minute Strategy Session with our team?"), them("Yes please")];
    expect(callWanted(lines)).toBe(true);
  });

  it("does not treat a plain yes as a call request when no call was offered", () => {
    expect(callWanted([us("Do you post every day?"), them("yes")])).toBe(false);
  });

  it("requires a price when they ask how much", () => {
    const lines = [them("How much is your social media management?")];
    expect(checkReply("Thanks for reaching out! What is your budget?", ctx(lines)).some((x) => x.includes("asked about price"))).toBe(true);
    expect(checkReply("Ignition is ₦350,000 a month and covers content, posting and replies. What result do you want most?", ctx(lines))).toEqual([]);
  });

  it("allows only one question", () => {
    expect(checkReply("What do you sell? And who are your customers?", ctx([them("hello")]))).toContain("Ask only ONE question in the message.");
  });

  it("blocks fake urgency, guarantees and discounts", () => {
    expect(checkReply("Book now, slots are finishing today.", ctx([them("ok")])).length).toBeGreaterThan(0);
    expect(checkReply("We guarantee more bookings in 30 days.", ctx([them("ok")])).length).toBeGreaterThan(0);
    expect(checkReply("I can give you 10% off if you pay today.", ctx([them("ok")])).some((x) => x.includes("discount"))).toBe(true);
  });

  it("blocks other booking links", () => {
    expect(checkReply("Fill this form https://forms.gle/abc", ctx([them("Can we talk on a call?")])).length).toBeGreaterThan(0);
  });

  it("the never-booked nudge may carry the link again", () => {
    expect(checkReply(`Hi Ada, you mentioned more weekend sales. Your link is here whenever you are ready: ${DISCOVER_URL}`, ctx([us("..."), them("ok")], "never_booked"))).toEqual([]);
  });

  it("strips a link sentence when a rewrite still sends it early", () => {
    expect(stripLinks(`Thank you! Book here: ${DISCOVER_URL} What do you sell?`)).toBe("Thank you! What do you sell?");
  });

  it("turns a premature booking message into an offer of the call", () => {
    const out = offerInsteadOfLink(`Wonderful! Share a few quick details, then pick a time: ${DISCOVER_URL} It takes about three minutes and the call is free. Tell me once you have booked.`);
    expect(out).not.toContain("discover");
    expect(out).toContain("Would you like a free 30 minute Strategy Session");
    expect(out.startsWith("Wonderful!")).toBe(true);
  });
});

describe("Mercy follow-up loop", () => {
  const H = 3600_000;
  const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * H);

  it("sends one in-window nudge about 20 hours after their last message", () => {
    expect(followUpDue({ stage: "warm", followUps: 0, lastInboundAt: at(10) }, Date.now())).toBeNull();
    expect(followUpDue({ stage: "warm", followUps: 0, lastInboundAt: at(21) }, Date.now())).toMatchObject({ step: "nudge", auto: true });
    expect(followUpDue({ stage: "warm", followUps: 1, lastInboundAt: at(21) }, Date.now())).toBeNull();
  });

  it("uses the never-booked nudge after the link went out", () => {
    expect(followUpDue({ stage: "link_sent", followUps: 0, lastInboundAt: at(21) }, Date.now())).toMatchObject({ step: "never_booked" });
  });

  it("drafts the day 3 and day 7 follow-ups for the team", () => {
    expect(followUpDue({ stage: "qualifying", followUps: 1, lastInboundAt: at(73) }, Date.now())).toMatchObject({ step: "day3", auto: false });
    expect(followUpDue({ stage: "qualifying", followUps: 2, lastInboundAt: at(160) }, Date.now())).toMatchObject({ step: "day7", auto: false });
    expect(followUpDue({ stage: "qualifying", followUps: 3, lastInboundAt: at(160) }, Date.now())).toBeNull();
  });

  it("stops for booked, lost, handed over and non-leads", () => {
    for (const stage of ["booked", "lost", "handoff", "not_a_lead"]) expect(followUpDue({ stage, followUps: 0, lastInboundAt: at(21) }, Date.now())).toBeNull();
  });
});
