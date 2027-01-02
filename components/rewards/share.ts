/** Everything staff say about a campaign: to customers, to winners and to the client. Plain code, no AI needed. */

export type Told = { title: string; copy: string; type: string; endsOn?: string | null };
const DO: Record<string, [string, string]> = { "Spin wheel": ["Spin the wheel", "SPIN"], "Mystery box": ["Open your box", "BOX"], Quiz: ["Answer one question", "QUIZ"], "Reward menu": ["Pick your gift", "GIFT"], Offer: ["Claim it", "CLAIM"], Waitlist: ["Join the list", "JOIN"], Event: ["Save your seat", "SEAT"], Feedback: ["Tell us how we did", "REVIEW"], Loyalty: ["Collect your stamp", "STAMP"], Referral: ["Send your order", "ORDER"], Advocates: ["Get your own link", "SHARE"] };
export const doing = (type: string) => DO[type]?.[0] ?? "Take part";
export const wordFor = (type: string) => DO[type]?.[1] ?? "GIFT";
export const dayOf = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }) : "");
const end = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

export const PLACES = [
  { id: "Bio", channel: "Instagram bio", name: "Instagram bio", tell: "Put it as the link in the bio." },
  { id: "Story", channel: "Instagram", name: "Story", tell: "Add a link sticker. Use these words on it." },
  { id: "WhatsApp", channel: "WhatsApp", name: "WhatsApp", tell: "Status, groups and people who bought before." },
  { id: "Flyer", channel: "Other", name: "Flyer or shop", tell: "Print it with a QR code people can scan." },
  { id: "Ad", channel: "Other", name: "Ad", tell: "Use this link in the ad, so paid results stay on their own." },
] as const;
export type Place = (typeof PLACES)[number]["id"];

export function wordsFor(place: Place, p: Told, link: string): string {
  const last = p.endsOn ? ` Ends ${dayOf(p.endsOn)}.` : "";
  if (place === "Bio") return `${end(p.title)} ${doing(p.type)} below.`;
  if (place === "Story") return doing(p.type);
  if (place === "WhatsApp") return `${end(p.title)}\n\n${end(p.copy)}${last}\n\n${doing(p.type)} here: ${link}`;
  if (place === "Flyer") return `${end(p.title)} Scan to take part.${last}`;
  return `${end(p.title)}\n\n${end(p.copy)}${last}`;
}
export const captionFor = (p: Told, word: string) => `${end(p.title)}\n\n${end(p.copy)}${p.endsOn ? ` Ends ${dayOf(p.endsOn)}.` : ""}\n\nComment ${word} and we will send you the link.`;
export const reminder = (e: { name?: string | null; reward?: string | null; expires_at?: string | null }, client: string) => `Hi${e.name ? ` ${e.name.trim().split(/\s+/)[0]}` : ""}, your ${e.reward || "gift"} from ${client} is still waiting for you. Show us the code you got${e.expires_at ? ` before ${dayOf(e.expires_at)}` : ""} and it is yours. If you lost the code, reply here and we will help.`;

/** What the client gets: real numbers, in sentences, with nothing that is zero dressed up. */
export function forClient(title: string, t: Record<string, number>, top: string | null, best: string | null): string {
  const n = (v: number) => Number(v || 0).toLocaleString("en-NG"), people = (v: number) => `${n(v)} ${Number(v) === 1 ? "person" : "people"}`;
  return [`Here is how "${title}" is doing.`, t.views ? `The page was opened ${n(t.views)} ${Number(t.views) === 1 ? "time" : "times"} and ${people(t.entries)} took part${t.entries ? `, which is ${Math.round((t.entries / t.views) * 100)} in every 100 visits` : ""}.` : `${people(t.entries)} took part so far.`, t.leads ? `${people(t.leads)} left a number or an email you can follow up.` : "", t.rewards ? `${n(t.rewards)} ${Number(t.rewards) === 1 ? "gift was" : "gifts were"} won and ${Number(t.redeemed) ? n(t.redeemed) : "none"} ${Number(t.redeemed) > 1 ? "have" : "has"} been collected${Number(t.redeemed) ? "" : " yet"}.` : "", Number(t.revenue) ? `The sales we recorded come to ₦${n(Number(t.revenue))}.` : "", best ? `The gift won most is ${best}.` : "", top ? `Most people came from ${top}.` : ""].filter(Boolean).join(" ");
}
