import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { gapsIn, untouched } from "@/lib/growth/email-ready";
import { importEmailHtml } from "@/lib/growth/sanitize-email";
import { EMAIL_TEMPLATES } from "@/lib/growth/email-templates";
describe("nothing unfinished reaches a customer", () => {
  it("finds brackets and empty links, and leaves real links alone", () => {
    expect(gapsIn({ subject: "Hi {{first_name}}", preheader: "", blocks: [{ type: "text", text: "See [our page](https://x.com/a) today" }, { type: "button", label: "Go", url: "https://x.com" }] })).toEqual([]);
    expect(gapsIn({ subject: "[20% off]", preheader: "", blocks: [{ type: "button", label: "Go", url: "https://" }, { type: "image", url: "https://" }] })).toHaveLength(3);
  });
  it("every ready design and email starts with something to fill", () => {
    for (const f of readdirSync("public/email-designs").filter((x) => x.endsWith(".html"))) expect(gapsIn({ subject: "x", preheader: "", blocks: [importEmailHtml(readFileSync(`public/email-designs/${f}`, "utf8"))] }).length, f).toBeGreaterThan(0);
    for (const t of EMAIL_TEMPLATES) expect(gapsIn(t).length, t.id).toBeGreaterThan(0);
  });
  it("knows a draft nobody wrote in", () => expect(untouched({ name: "Untitled email", subject: "", blocks: [{ type: "text", text: "Write your message here. Use" }] })).toBe(true));
});
