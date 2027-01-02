/** Rewards, in the words the team uses. */
export type Step = "send" | "wait" | "fix" | "publish" | "live" | "over";
export const stepOf = (c: { state: string; public_key: string | null; over?: boolean }): Step => (c.over && c.state === "approved" ? "over" : c.state === "approved" ? (c.public_key ? "live" : "publish") : c.state === "in_review" ? "wait" : c.state === "changes_requested" ? "fix" : "send");
export const STEP: Record<Step, { short: string; tell: string; go: string }> = {
  send: { short: "Draft", tell: "Check the page, then send it to the client.", go: "Send to the client" },
  wait: { short: "With the client", tell: "Waiting for the client to say yes.", go: "Get the link again" },
  fix: { short: "Client wants a change", tell: "Make the change, then send it again.", go: "Send it again" },
  publish: { short: "Client said yes", tell: "Ready. Put it out for customers.", go: "Publish it" },
  over: { short: "Ended", tell: "Nobody new can take part. Codes people already won still work.", go: "Open it again" },
  live: { short: "Live", tell: "Customers can use it now.", go: "" },
};
export const GROUPS: [Step[], string][] = [[["live"], "Live now"], [["publish", "fix", "send"], "Your move"], [["wait"], "With the client"], [["over"], "Ended"]];
export const isTest = (title: string) => /^QA(?: |$)/.test(title);

export const KINDS: [string, string, string][] = [["Spin wheel", "Spin and win", "They spin for a prize"], ["Mystery box", "Mystery box", "They open a box"], ["Offer", "One offer", "Everybody gets the same thing"], ["Reward menu", "Pick your gift", "They choose from a few"], ["Quiz", "Quiz", "Their answer decides the gift"], ["Waitlist", "Waiting list", "They join before you launch"], ["Event", "Event", "They save a seat"], ["Loyalty", "Stamp card", "Buy again, earn a gift"], ["Referral", "Order reward", "They send an order, they earn"], ["Advocates", "Bring a friend", "They share, friends buy"], ["Feedback", "Feedback", "They tell you, you thank them"]];
export const kindName = (k: string) => KINDS.find(([id]) => id === k)?.[1] ?? k;

export type Prize = { name: string; odds: string; stock: string };
export const ODDS: [string, string][] = [["common", "Often"], ["uncommon", "Sometimes"], ["rare", "Rarely"], ["very rare", "Almost never"]];
const WEIGHT: Record<string, number> = { common: 50, uncommon: 25, rare: 10, "very rare": 3 };
/** One line for each prize, the way the page has always been saved: name | odds | how many. */
export const readPrizes = (t: string): Prize[] => t.split(/\r?\n/).map((l) => l.split("|").map((x) => x.trim())).filter((r) => r[0]).map(([name, odds = "", stock = ""]) => ({ name, odds: WEIGHT[odds.toLowerCase()] ? odds.toLowerCase() : "common", stock: /^\d+$/.test(stock) ? stock : "" }));
export const writePrizes = (l: Prize[], plain: boolean) => l.filter((p) => p.name.trim()).map((p) => (plain ? p.name.trim() : [p.name.trim(), p.odds, p.stock].join(" | "))).join("\n");
/** What a prize's odds come to, so "rare" means something. */
export const chance = (l: Prize[], i: number) => { const on = l.filter((p) => p.name.trim()), all = on.reduce((n, p) => n + WEIGHT[p.odds], 0); return all && l[i]?.name.trim() ? Math.max(1, Math.round((WEIGHT[l[i].odds] / all) * 100)) : 0; };
