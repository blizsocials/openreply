import { z } from "zod";

/** One ad as the team plans it, on any network. Shared by the builder and the API. */
export const NETWORKS = ["meta", "google", "tiktok", "snapchat", "pinterest"] as const;
export type Network = (typeof NETWORKS)[number];
export const NETWORK_NAMES: Record<Network, string> = { meta: "Facebook and Instagram", google: "Google", tiktok: "TikTok", snapchat: "Snapchat", pinterest: "Pinterest" };

const url = z.string().trim().max(900).refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "Links must start with https://");
const named = z.object({ id: z.string().max(60), name: z.string().max(200) });
export const versionSchema = z.object({
  id: z.string().min(1).max(40), name: z.string().trim().max(80).default(""), mediaUrl: url.default(""), kind: z.enum(["image", "video"]).default("image"),
  text: z.string().trim().max(2000).default(""), headline: z.string().trim().max(100).default(""), seconds: z.number().min(0).max(3600).nullish(), ratio: z.number().min(0).max(10).nullish(), pinId: z.string().max(40).default(""),
});
export type Version = z.infer<typeof versionSchema>;
export const planSchema = z.object({
  goal: z.string().max(30).default("whatsapp"),
  pageId: z.string().max(40).default(""), pageName: z.string().max(200).default(""), instagramId: z.string().max(40).default(""), instagram: z.string().max(100).default(""),
  places: z.array(z.object({ key: z.string().max(60), name: z.string().max(200), type: z.enum(["country", "region", "city"]) })).max(20).default([{ key: "NG", name: "Nigeria", type: "country" }]),
  ageMin: z.number().int().min(18).max(65).default(18), ageMax: z.number().int().min(18).max(65).default(65), gender: z.enum(["all", "women", "men"]).default("all"),
  interests: z.array(named).max(25).default([]), include: z.array(named).max(10).default([]), exclude: z.array(named).max(10).default([]),
  budget: z.number().min(0).max(100_000_000).default(3000), days: z.number().int().min(0).max(365).default(14),
  versions: z.array(versionSchema).max(5).default([]),
  link: url.default(""), cta: z.string().max(30).default(""), greeting: z.string().trim().max(300).default(""), formId: z.string().max(40).default(""),
  searches: z.array(z.string().trim().min(1).max(80)).max(50).default([]), avoid: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  maxCost: z.number().min(0).max(10_000_000).default(0), notes: z.string().trim().max(2000).default(""),
});
export type Plan = z.infer<typeof planSchema>;
export const emptyPlan = (): Plan => planSchema.parse({});

export type Goal = { id: string; label: string; result: string; needs: "none" | "link" | "form" | "instagram"; cta: string };
export const GOALS: Record<Network, Goal[]> = {
  meta: [
    { id: "whatsapp", label: "WhatsApp chats", result: "chat", needs: "none", cta: "Send WhatsApp message" },
    { id: "instagram", label: "Instagram messages", result: "chat", needs: "instagram", cta: "Send message" },
    { id: "messenger", label: "Messenger chats", result: "chat", needs: "none", cta: "Send message" },
    { id: "leads", label: "leads from a form", result: "lead", needs: "form", cta: "Sign up" },
    { id: "website", label: "website visits", result: "visit", needs: "link", cta: "Learn more" },
  ],
  google: [
    { id: "calls", label: "phone calls", result: "call", needs: "link", cta: "Call now" },
    { id: "website", label: "website visits", result: "visit", needs: "link", cta: "Visit website" },
    { id: "maps", label: "visits to the shop", result: "visit", needs: "link", cta: "Get directions" },
    { id: "video", label: "people to watch on YouTube", result: "view", needs: "link", cta: "Watch" },
  ],
  tiktok: [
    { id: "leads", label: "leads from a form", result: "lead", needs: "none", cta: "Sign up" },
    { id: "website", label: "website visits", result: "visit", needs: "link", cta: "Learn more" },
    { id: "messages", label: "messages", result: "chat", needs: "none", cta: "Send message" },
    { id: "views", label: "more people to watch", result: "view", needs: "none", cta: "Watch now" },
  ],
  snapchat: [
    { id: "website", label: "website visits", result: "visit", needs: "link", cta: "Shop now" },
    { id: "leads", label: "leads from a form", result: "lead", needs: "none", cta: "Sign up" },
    { id: "views", label: "more people to see us", result: "view", needs: "none", cta: "More" },
  ],
  pinterest: [
    { id: "website", label: "website visits", result: "visit", needs: "link", cta: "Learn more" },
    { id: "saves", label: "more people to save us", result: "save", needs: "none", cta: "Save" },
    { id: "sales", label: "sales on the website", result: "order", needs: "link", cta: "Shop now" },
  ],
};
export const goalOf = (n: Network, id: string) => GOALS[n].find((g) => g.id === id) ?? GOALS[n][0];
export const isSearch = (n: Network, p: Pick<Plan, "goal">) => n === "google" && p.goal !== "video";

/** The smallest daily budgets that make sense, and words that ad reviewers usually refuse. */
const CLAIMS = /\b(guaranteed?|100%|instant(ly)? (cure|results)|lose \d+ ?kg|cure[sd]?|double your money|get rich|no side effects?|miracle|before and after)\b/i;
const YOU = /\b(are you (fat|broke|sick|poor|single|pregnant|diabetic|hiv|black|muslim|christian|gay)|your (debt|acne|belly fat|diabetes|depression))\b/i;
export type Checked = { ok: boolean; text: string; stop?: boolean };
export function checkPlan(n: Network, p: Plan): Checked[] {
  const g = goalOf(n, p.goal), out: Checked[] = [];
  const search = isSearch(n, p);
  const vs = p.versions.filter((v) => v.text || v.headline || v.mediaUrl || v.pinId);
  if (n === "meta" && !p.pageId) out.push({ ok: false, stop: true, text: "Choose the client's Page" });
  if (g.needs === "instagram" && !p.instagramId) out.push({ ok: false, stop: true, text: "This Page has no Instagram account linked" });
  if (!vs.length) out.push({ ok: false, stop: true, text: "Add at least one ad" });
  const bare = vs.find((v) => (search ? !v.headline : n === "pinterest" ? !v.mediaUrl && !v.pinId : !v.mediaUrl));
  if (bare) out.push({ ok: false, stop: true, text: search ? "Every ad needs a headline" : `“${bare.name || "One ad"}” has no picture or video` });
  if (vs.some((v) => !v.text && !v.headline)) out.push({ ok: false, stop: true, text: "One ad has no words yet" });
  if (g.needs === "link" && !p.link) out.push({ ok: false, stop: true, text: "Add the website link" });
  if (g.needs === "form" && !p.formId) out.push({ ok: false, stop: true, text: "Choose the lead form" });
  if (!(p.budget > 0)) out.push({ ok: false, stop: true, text: "Set how much to spend a day" });
  if (!p.places.length) out.push({ ok: false, stop: true, text: "Choose where the ad shows" });
  if (p.ageMin > p.ageMax) out.push({ ok: false, stop: true, text: "The youngest age is above the oldest" });
  if (search && !p.searches.length) out.push({ ok: false, stop: true, text: "Add what people search for" });
  if (!out.length) out.push({ ok: true, text: "Nothing is missing" });
  const words = vs.map((v) => `${v.headline} ${v.text}`).join(" ");
  const claim = words.match(CLAIMS)?.[0], you = words.match(YOU)?.[0];
  if (claim) out.push({ ok: false, text: `“${claim}” often gets an ad rejected. Say it with proof instead.` });
  if (you) out.push({ ok: false, text: `“${you}” points at a person's private life. Ad reviewers refuse that.` });
  if (!claim && !you && words.trim()) out.push({ ok: true, text: "No words that usually get rejected" });
  if (!search && n !== "pinterest" && vs.length === 1) out.push({ ok: false, text: "One ad only. Add a second with a different message, so you learn what works." });
  if (vs.length > 1 && new Set(vs.map((v) => v.text.toLowerCase())).size < vs.length) out.push({ ok: false, text: "Two ads say the same thing. Change the message, not only the picture." });
  if (n !== "google" && vs.some((v) => v.ratio && v.ratio > 1.05)) out.push({ ok: false, text: "A wide picture shows small on phones. Use a tall one if you have it." });
  if ((n === "tiktok" || n === "snapchat") && vs.some((v) => v.kind === "image" && v.mediaUrl)) out.push({ ok: false, text: "Videos do much better than pictures here" });
  if (n !== "google" && vs.some((v) => v.seconds && v.seconds > 30)) out.push({ ok: false, text: "A video is over 30 seconds. Try a shorter cut beside it." });
  return out;
}

/** Plain text of the plan, to paste into a network's own ads manager. */
export function planText(n: Network, name: string, p: Plan, currency: string) {
  const g = goalOf(n, p.goal);
  return [
    `${name} (${NETWORK_NAMES[n]})`, `Goal: ${g.label}`, `Where: ${p.places.map((x) => x.name).join(", ")}`, `Who: ${p.gender === "all" ? "everyone" : p.gender}, ${p.ageMin} to ${p.ageMax}${p.ageMax === 65 ? " and above" : ""}`,
    p.interests.length ? `They care about: ${p.interests.map((i) => i.name).join(", ")}` : "", p.searches.length ? `Searches: ${p.searches.join(", ")}` : "", p.avoid.length ? `Never show for: ${p.avoid.join(", ")}` : "",
    `Budget: ${currency} ${p.budget.toLocaleString("en-NG")} a day${p.days ? ` for ${p.days} days` : ""}`, p.maxCost ? `Most to pay for one click: ${currency} ${p.maxCost.toLocaleString("en-NG")}` : "", p.link ? `Link: ${p.link}` : "", `Button: ${p.cta || g.cta}`,
    ...p.versions.map((v, i) => `\nAd ${i + 1}: ${v.name}\nHeadline: ${v.headline}\nWords: ${v.text}${v.mediaUrl ? `\nFile: ${v.mediaUrl}` : ""}`),
  ].filter(Boolean).join("\n");
}
