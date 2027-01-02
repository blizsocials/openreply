import { describe, expect, it } from "vitest";
import { readRows, SAMPLE } from "@/lib/import-rows";

describe("adding many automations from a file", () => {
  it("reads our own example with nothing wrong", () => {
    const r = readRows(SAMPLE);
    expect(r.problem).toBeNull(); expect(r.rows).toHaveLength(2); expect(r.rows.flatMap((x) => x.wrong)).toEqual([]);
    expect(r.rows[0].row.keywords).toEqual(["PRICE", "HOW MUCH"]);
  });
  it("reads cells copied from a spreadsheet, commas and all", () => {
    const r = readRows("keywords\tdm_message\nPRICE, COST\tHi, here you go");
    expect(r.rows[0].row).toMatchObject({ keywords: ["PRICE", "COST"], dmMessage: "Hi, here you go" });
  });
  it("says what is wrong on which line", () => {
    const r = readRows("keywords,dm_message,tracked_url\n,Hello,\nGO,Here: {link},\nGO,Hi,blizsocials");
    expect(r.rows.map((x) => [x.line, x.wrong.length])).toEqual([[2, 1], [3, 1], [4, 1]]);
  });
  it("explains a file with no column names", () => { expect(readRows("PRICE,Hello\nCOST,Hi").problem).toContain("column names"); expect(readRows("  ").problem).toBeNull(); });
});
