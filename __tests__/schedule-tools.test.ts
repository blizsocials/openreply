import { describe, expect, it } from "vitest";
import { easter, upcomingMoments } from "@/lib/growth/moments";
import { readFeed, useful } from "@/lib/growth/searches";
import { rankPosts } from "@/lib/schedule/best-posts";
import { cells, filesFor, matchClient, readDate, readRows, readTime, toCsv } from "@/lib/schedule/sheet";
import { dated, spread } from "@/lib/schedule/spread";

const now = new Date("2027-01-01T12:00:00Z"), H = 3_600_000;

describe("reading a sheet", () => {
  it("reads dates day first, and a date without a year as the next one", () => {
    expect(readDate("5/1/2027", now)).toEqual({ y: 2027, m: 1, d: 5 });
    expect(readDate("Tue, 5th January 2027", now)).toEqual({ y: 2027, m: 1, d: 5 });
    expect(readDate("2027-02-14", now)).toEqual({ y: 2027, m: 2, d: 14 });
    expect(readDate("Feb 14", now)).toEqual({ y: 2027, m: 2, d: 14 });
    expect(readDate("30 Dec", now)).toEqual({ y: 2027, m: 12, d: 30 });
    expect(readDate("30 Dec", new Date("2027-12-31T12:00:00Z"))).toEqual({ y: 2028, m: 12, d: 30 });
    expect(readDate("46392", now)).toEqual({ y: 2027, m: 1, d: 5 });
    expect(readDate("31/2/2027", now)).toBeNull();
    expect(readDate("soon", now)).toBeNull();
  });
  it("reads times the way people type them", () => {
    for (const [s, h, m] of [["10am", 10, 0], ["6:30 PM", 18, 30], ["12pm", 12, 0], ["12am", 0, 0], ["14:05", 14, 5], ["18", 18, 0], ["9.30am", 9, 30], ["0.75", 18, 0], ["10:00:00", 10, 0], ["6 p.m.", 18, 0]] as const) expect([s, readTime(s)]).toEqual([s, { h, m }]);
    expect(readTime("25:00")).toBeNull();
    expect(readTime("later")).toBeNull();
  });
  it("keeps line breaks and commas inside a caption, and survives a round trip", () => {
    const table = [["Client", "Date", "Time", "Caption"], ["Schoolhub", "5 Jan 2027", "10am", 'First line\nSecond, with "quotes"']];
    expect(cells(toCsv(table))).toEqual(table);
    expect(readRows(cells(toCsv(table)), now).rows[0]).toMatchObject({ line: 2, client: "Schoolhub", caption: 'First line\nSecond, with "quotes"', date: { d: 5 }, time: { h: 10 } });
  });
  it("says what is missing when there are no column names", () => {
    expect(readRows(cells("hello\tthere"), now).problem).toMatch(/Date and Caption/);
  });
  it("only matches a client when it is sure", () => {
    const c = (label: string, username: string) => ({ key: username, label, account: { username } });
    const all = [c("Schoolhub", "schoolhub_africa"), c("Bliz Studio", "blizstudio"), c("Blizsocials", "blizsocials")];
    expect(matchClient("@schoolhub_africa", all)?.key).toBe("schoolhub_africa");
    expect(matchClient("school hub", all)?.key).toBe("schoolhub_africa");
    expect(matchClient("bliz", all)).toBeNull();
    expect(matchClient("", all)).toBeNull();
  });
  it("finds pictures by name or by number", () => {
    const names = ["Price list.jpg", "2-1.png", "2-2.png", "12.jpg", "1.mp4"];
    expect(filesFor({ files: ["price list"] }, 0, names)).toEqual(["Price list.jpg"]);
    expect(filesFor({ files: [] }, 1, names)).toEqual(["2-1.png", "2-2.png"]);
    expect(filesFor({ files: [] }, 0, names)).toEqual(["1.mp4"]);
  });
});

describe("spreading posts", () => {
  it("keeps to the weekly number, the best hour first, and clear of what is planned", () => {
    const best = [{ weekday: 2, hour: 18, score: 9, posts: 3 }];
    const t = spread(4, 1, best, [], now);
    expect(t).toHaveLength(4);
    for (const d of t) { expect(d.getUTCDay()).toBe(2); expect(d.getUTCHours()).toBe(17); }
    const busy = t[0].getTime() + H;
    const moved = spread(1, 1, best, [busy], now)[0].getTime();
    expect(Math.abs(moved - busy)).toBeGreaterThanOrEqual(3 * H);
  });
  it("never plans in the past or twice in one day", () => {
    const t = spread(9, 3, [], [], now).map((d) => d.getTime());
    expect(Math.min(...t)).toBeGreaterThan(now.getTime());
    for (let i = 1; i < t.length; i++) expect(t[i] - t[i - 1]).toBeGreaterThanOrEqual(20 * H);
  });
  it("spots words that date a post", () => {
    expect(dated("20% off this weekend only")).toBe(true);
    expect(dated("Logo from ₦50,000")).toBe(true);
    expect(dated("Three ways to pack a fridge")).toBe(false);
  });
});

describe("best posts", () => {
  const m = (id: string, likes: number, days: number) => ({ id, caption: "x", media_type: "IMAGE", media_url: "u", timestamp: new Date(now.getTime() - days * 24 * H).toISOString(), like_count: likes });
  it("keeps older posts that clearly beat the usual", () => {
    const list = [m("a", 100, 60), m("fresh", 500, 3), m("b", 10, 90), m("c", 10, 80), m("d", 12, 70), m("e", 9, 65), m("f", 30, 50)];
    expect(rankPosts(list, now.getTime()).map((p) => p.id)).toEqual(["a", "f"]);
  });
  it("stays quiet with too little history", () => expect(rankPosts([m("a", 5, 60)], now.getTime())).toEqual([]));
});

describe("moments and searches", () => {
  it("works out the moving days", () => {
    expect(easter(2027).toISOString().slice(0, 10)).toBe("2027-03-28");
    const all = upcomingMoments(now, 364), on = (name: string) => all.find((x) => x.name === name)?.date;
    expect([on("Good Friday"), on("Mothering Sunday"), on("Mother's Day"), on("Father's Day"), on("Black Friday")]).toEqual(["2027-03-26", "2027-03-07", "2027-05-09", "2027-06-20", "2027-11-26"]);
    expect(all.find((x) => x.name === "Eid-el-Fitr")).toMatchObject({ date: "2027-03-10", expected: true });
  });
  it("uses the Lagos day", () => expect(upcomingMoments(new Date("2027-02-13T23:30:00Z"), 1)[0].name).toBe("Valentine's Day"));
  it("leaves out fixtures and puts the biggest first", () => {
    const s = (term: string, traffic: number, headline = "") => ({ id: term, term, traffic, headline, url: "" });
    expect(useful([s("wrexham vs bolton", 900), s("resumption date", 100), s("new year messages", 500), s("leeds", 200, "Leeds: Championship stats & head-to-head")]).map((x) => x.term)).toEqual(["new year messages", "resumption date"]);
  });
  it("reads Google's feed", () => {
    expect(readFeed(`<rss><item><title>Super Eagles</title><ht:approx_traffic>20K+</ht:approx_traffic><ht:news_item><ht:news_item_title>Eagles &amp; Ghana draw</ht:news_item_title></ht:news_item></item></rss>`)).toEqual([{ id: "gt:super eagles", term: "Super Eagles", traffic: 20000, headline: "Eagles & Ghana draw", url: "https://www.google.com/search?q=Super%20Eagles&tbm=nws" }]);
  });
});
