import { describe, expect, it } from "vitest";
import { decide, fill, isOpen, type Session } from "@/lib/flows/decide";
import { configSchema } from "@/lib/flows/types";

const fresh: Session = { step: {}, human: false, isNew: true };
const noon = new Date("2027-01-06T11:00:00Z"); // Wednesday, 12:00 in Lagos
const night = new Date("2027-01-06T19:00:00Z"); // 20:00 in Lagos
const cfg = (x: object) => configSchema.parse(x);

describe("automation decisions", () => {
  const fb = cfg({ trigger: { kind: "comment", scope: "post", postId: "p1", words: ["price", "how much"] }, publicReplies: ["{first_name}, check your messages"], message: { text: "Hi {first_name}", buttons: [
    { id: "a", label: "Small parcel", then: "ask", questions: ["Pick-up area?", "Drop-off area?"] }, { id: "b", label: "Talk to a person", then: "person" }] }, handTo: "Loveth" });

  it("answers a matching comment in public and in private", () => {
    const d = decide(fb, { kind: "comment", text: "Abeg how much to Lekki?", postId: "p1", name: "chinedu okeke", at: noon }, fresh);
    expect(d).toMatchObject({ type: "act", publicReply: "Chinedu, check your messages", matched: "how much", step: { at: "menu" } });
    if (d.type === "act") expect(d.messages[0]).toMatchObject({ text: "Hi Chinedu", buttons: [{ id: "a" }, { id: "b" }] });
  });
  it("stays silent on another post, other words and repeat commenters", () => {
    expect(decide(fb, { kind: "comment", text: "price", postId: "p2" }, fresh)).toMatchObject({ reason: "other_post" });
    expect(decide(fb, { kind: "comment", text: "lovely", postId: "p1" }, fresh)).toMatchObject({ reason: "no_match" });
    expect(decide(fb, { kind: "comment", text: "price", postId: "p1" }, { ...fresh, isNew: false })).toMatchObject({ reason: "already" });
  });
  it("asks each question in turn, then hands everything to a person", () => {
    const s = (step: Session["step"]): Session => ({ step, human: false, isNew: false });
    const one = decide(fb, { kind: "message", text: "Small parcel", at: noon }, s({ at: "menu" }));
    expect(one).toMatchObject({ messages: [{ text: "Pick-up area?" }], step: { at: "asking", index: 0 } });
    const two = decide(fb, { kind: "message", text: "Ikeja", at: noon }, s({ at: "asking", buttonId: "a", index: 0, answers: [] }));
    expect(two).toMatchObject({ messages: [{ text: "Drop-off area?" }], step: { index: 1, answers: ["Ikeja"] } });
    const end = decide(fb, { kind: "message", text: "Ajah", at: noon }, s({ at: "asking", buttonId: "a", index: 1, answers: ["Ikeja"] }));
    expect(end).toMatchObject({ type: "act", step: {}, handover: expect.stringContaining("Drop-off area? Ajah") });
  });
  it("goes quiet once a person is talking to them", () => {
    expect(decide(fb, { kind: "message", text: "Small parcel" }, { step: { at: "menu" }, human: true, isNew: false })).toMatchObject({ reason: "person_talking" });
  });
  it("greets only new WhatsApp customers and changes the words after hours", () => {
    const wa = cfg({ trigger: { kind: "message", when: "first" }, message: { text: "Hello", afterHours: "We are closed" } });
    expect(decide(wa, { kind: "message", text: "hi", at: noon }, fresh)).toMatchObject({ messages: [{ text: "Hello" }] });
    expect(decide(wa, { kind: "message", text: "hi", at: night }, fresh)).toMatchObject({ messages: [{ text: "We are closed" }] });
    expect(decide(wa, { kind: "message", text: "hi", at: noon }, { ...fresh, isNew: false })).toMatchObject({ type: "ignore" });
  });
  it("never offers a private message where the platform has none", () => {
    const yt = cfg({ trigger: { kind: "comment", scope: "any", words: ["link"] }, publicReplies: ["First link below"], message: { text: "private" }, keepQuestions: true, holdSpam: true });
    expect(decide(yt, { kind: "comment", text: "link pls" }, fresh, { privateAllowed: false })).toMatchObject({ publicReply: "First link below", messages: [] });
    expect(decide(yt, { kind: "comment", text: "Does this work for a gym?" }, fresh, { privateAllowed: false })).toMatchObject({ reason: "question" });
    expect(decide(yt, { kind: "comment", text: "click my profile for $$$" }, fresh, { privateAllowed: false })).toMatchObject({ reason: "spam" });
  });
  it("leaves no gap when the name is unknown", () => {
    expect(fill("Hi {first_name}, welcome", "")).toBe("Hi, welcome");
    expect(fill("{first_name}, check your messages", "")).toBe("Check your messages");
  });
  it("knows Lagos office hours", () => {
    const h = { from: 8, to: 18, weekends: false };
    expect(isOpen(h, noon)).toBe(true); expect(isOpen(h, night)).toBe(false); expect(isOpen(h, new Date("2027-01-09T11:00:00Z"))).toBe(false);
  });
});
