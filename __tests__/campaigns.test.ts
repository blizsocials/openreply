import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));

import { STRATEGIST_PICKS } from "@/lib/growth/campaign-picks";
import { campaignPosts, campaignPrompt, nextMonthKey, normaliseCampaigns, rewardsFrom } from "@/lib/growth/campaigns";
import { rewardsConfig } from "@/lib/growth/campaign-rewards";

describe("strategist picks", () => {
  for (const p of STRATEGIST_PICKS) {
    it(`${p.campaign.name}: every post sits in ${p.month}, on its own day, with no dashes`, () => {
      const posts = campaignPosts(p.campaign);
      expect(posts.length).toBeGreaterThanOrEqual(12);
      for (const post of posts) {
        expect(post.date?.slice(0, 7)).toBe(p.month);
        expect(post.hook).toBeTruthy();
      }
      expect(new Set(posts.map((x) => x.date)).size).toBe(posts.length);
      expect(JSON.stringify(p.campaign)).not.toMatch(/[\u2013\u2014]/);
    });
  }

  it("every strategist Rewards page passes the Rewards builder's own rules", () => {
    for (const p of STRATEGIST_PICKS) {
      expect(p.campaign.rewards, p.key).toBeTruthy();
      const cfg = rewardsConfig(p.campaign.rewards!, "Blizsocials");
      expect(cfg, p.key).not.toBeNull();
      expect(cfg!.title).toBe(p.campaign.rewards!.title);
    }
  });

  it("matches the three own accounts and nothing else", () => {
    const find = (u: string) => STRATEGIST_PICKS.filter((p) => p.match.test(u)).map((p) => p.key);
    expect(find("blizsocials")).toHaveLength(1);
    expect(find("blizstudio.create")).toHaveLength(1);
    expect(find("Schoolhub")).toHaveLength(1);
    expect(find("blizsocials_fan")).toHaveLength(0);
    expect(find("ezeelogistics")).toHaveLength(0);
  });
});

describe("AI campaign ideas", () => {
  it("keeps only posts in the month and strips dashes", () => {
    const out = normaliseCampaigns({ campaigns: [{ name: "Love Week — free", bigIdea: "x", weeks: [{ focus: "w1", posts: [{ date: "2027-02-03", hook: "Hi", format: "Reel" }, { date: "2027-03-01", hook: "Out" }] }] }] }, "2027-02");
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe("Love Week , free");
    expect(campaignPosts(out[0]).map((p) => p.date)).toEqual(["2027-02-03"]);
  });

  it("reads an AI Rewards setup and refuses an incomplete one", () => {
    expect(rewardsFrom({ type: "Spin wheel", title: "Spin for Val", copy: "Spin and win", days: 14, options: ["10% off", "Free delivery"] })).toMatchObject({ type: "Spin wheel", days: 14 });
    expect(rewardsFrom({ type: "Lottery", title: "x", copy: "y" })).toBeNull();
    expect(rewardsFrom({ type: "Quiz", title: "", copy: "y" })).toBeNull();
    const quiz = rewardsFrom({ type: "Quiz", title: "Which one?", copy: "Pick", question: "Q?", options: ["A", "B"], answers: ["a", "b"] })!;
    expect(rewardsConfig(quiz, "Ezee")).not.toBeNull();
  });

  it("drops campaigns with no usable posts", () => {
    expect(normaliseCampaigns({ campaigns: [{ name: "Empty", weeks: [] }] }, "2027-02")).toEqual([]);
  });

  it("tells the AI the campaign must cost the client nothing and use our tools", () => {
    const p = campaignPrompt({ username: "ezee", monthLabel: "February 2027", month: 2, voice: {}, brief: "", working: "" });
    expect(p).toContain("costs the client ₦0");
    expect(p).toContain("Rewards pages");
    expect(p).toContain("Valentine");
  });

  it("works out next month in Lagos", () => {
    expect(nextMonthKey(new Date("2026-12-24T12:00:00Z"))).toBe("2027-01");
    expect(nextMonthKey(new Date("2026-12-31T23:30:00Z"))).toBe("2027-02");
  });
});
