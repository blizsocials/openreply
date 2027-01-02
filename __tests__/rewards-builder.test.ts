import { describe, expect, it } from "vitest";
import { samples } from "@/components/rewards-design";
import { fromPage, fromSample, missing, payload, withKind, withLook, type Page } from "@/components/rewards/builder";
import { forAnother } from "@/components/rewards/builder";
import { captionFor, forClient, PLACES, reminder, wordsFor } from "@/components/rewards/share";
import { config, isOver, makeCode, readCode } from "@/app/api/rewards/[...path]/campaign-rules";

describe("the campaign builder", () => {
  it("makes something the server accepts out of every design", () => {
    for (const s of samples) { const d = fromSample(s, "c1"); expect(missing(d, s.brand), s.id).toBeNull(); expect(() => config(payload(d) as never), s.id).not.toThrow(); }
  });
  it("keeps everything when a saved campaign is opened and saved again", () => {
    for (const s of samples) { const once = config(payload(fromSample(s, "c1")) as never) as unknown as Page, twice = config({ ...once, ...payload(fromPage(once, "c1")) } as never); expect(twice, s.id).toEqual(once); }
  });
  it("never shows a chest for a wheel", () => {
    expect(withKind("chest", "Spin wheel").skin).not.toBe("chest"); expect(withKind("showcase", "Quiz")).toEqual({ skin: "showcase", type: "Quiz" }); expect(withLook("chest", "Quiz").type).toBe("Mystery box");
  });
  it("does not carry another client's name on the tag", () => { expect(fromSample(samples.find((x) => "badge" in x && String(x.badge).includes("NHEA"))!, "c1").badge).toBe(""); });
  it("says what is missing in plain words", () => { expect(missing(fromSample(samples[0], ""))).toBe("Choose whose campaign it is"); });
  it("asks for another hall picture, because ours carries NHEA's sign", () => { const s = samples.find((x) => x.id === "pm-eventhero")!; expect(missing(fromSample(s, "c1"), "Schoolhub")).toContain("own hall picture"); });
  it("takes everything that belongs to the first client off when it is used again", () => { const p = config({ ...payload(fromSample(samples[0], "c1")), whatsapp: "08031234567", brandName: "Ember" } as never) as unknown as Page, d = forAnother(p); expect([d.clientId, d.whatsapp, d.brandName, d.logo, d.endsOn]).toEqual(["", "", "", "", ""]); expect(d.title).toBe(p.title); });
});

describe("ending a campaign", () => {
  const noon = Date.parse("2027-01-12T11:00:00Z");
  it("runs through its last day and stops after it, Lagos time", () => {
    expect(isOver({ endsOn: "2027-01-12" }, noon)).toBe(false); expect(isOver({ endsOn: "2027-01-12" }, Date.parse("2027-01-12T22:59:00Z"))).toBe(false);
    expect(isOver({ endsOn: "2027-01-12" }, Date.parse("2027-01-12T23:01:00Z"))).toBe(true); expect(isOver({ closed: true }, noon)).toBe(true); expect(isOver({}, noon)).toBe(false); expect(isOver(null, noon)).toBe(false);
  });
  it("keeps a real date and drops a made up one", () => { const base = payload(fromSample(samples[0], "c1")); expect(config({ ...base, endsOn: "2027-02-01" } as never)).toHaveProperty("endsOn", "2027-02-01"); expect(config({ ...base, endsOn: "soon" } as never)).not.toHaveProperty("endsOn"); });
});

describe("the words we hand to staff", () => {
  const p = { title: "Moving this month? Spin for a perk", copy: "Spin once and keep what you win", type: "Spin wheel", endsOn: "2027-01-31" };
  it("has something for every place, with no long dashes", () => { for (const x of PLACES) { const t = wordsFor(x.id, p, "https://a.b/go/x"); expect(t.length).toBeGreaterThan(5); expect(t).not.toMatch(/[\u2013\u2014]|undefined/); } expect(wordsFor("WhatsApp", p, "https://a.b/go/x")).toContain("Ends 31 January. \n".trim()); expect(captionFor(p, "SPIN")).toContain("Comment SPIN"); });
  it("reminds a winner by name, with the real last day", () => { expect(reminder({ name: "Ada Obi", reward: "Free packing", expires_at: "2027-01-20T10:00:00Z" }, "Ezee Logistics")).toMatch(/^Hi Ada, your Free packing from Ezee Logistics .* before 20 January/); expect(reminder({}, "Ezee")).not.toMatch(/undefined|null/); });
  it("tells the client only what happened", () => { const t = forClient("Spin", { views: 200, entries: 50, leads: 50, rewards: 1, redeemed: 0, revenue: 0 } as never, null, null); expect(t).toContain("25 in every 100"); expect(t).toContain("1 gift was won"); expect(t).not.toMatch(/sales|came from|undefined|NaN/); });
});

describe("the winning code", () => {
  it("can be read out and typed in any way", () => { for (let i = 0; i < 200; i++) { const c = makeCode(); expect(c).toMatch(/^[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$/); expect(readCode(c.toLowerCase().replace("-", " "))).toBe(c); expect(readCode(` ${c.replace("-", "")} `)).toBe(c); } });
  it("leaves the older long codes alone", () => { expect(readCode("kspq5ODLhW7G6DxXBGW0o7pS")).toBe("kspq5ODLhW7G6DxXBGW0o7pS"); });
});
