import type { Media } from "@/components/inbox/parts";

export type Platform = "ig" | "fb" | "wa" | "tg" | "li" | "tt";
export type Source = "ig" | "fb" | "igc" | "fbc";
export type Thread = {
  /** "<source>:<id>", the same key the team's notes and labels are saved under. */
  key: string;
  account: string;
  platform: Platform;
  kind: "dm" | "comment";
  id: string;
  name: string;
  contactId: string;
  time: string | null;
  preview: string;
  /** Instagram gave the chat but not its last words. */
  blind?: boolean;
  fromMe: boolean;
  replied?: boolean;
  media?: { id: string; thumb: string | null; permalink: string | null; caption: string | null };
};
export type Msg = { id: string; text: string; fromMe: boolean; createdTime: string | null; media?: Media[] };
export type State = { key: string; assigneeId: string | null; priority: boolean; followUp: boolean; note: string | null; labels?: string[]; doneAt?: string | null; remindAt?: string | null; leadId?: string | null };
export type Saved = { id: string; title: string; text: string; client: string | null; uses: number };
export type Contact = { id: string; name: string; phone: string | null; email: string | null; notes: string; tags: string[] };
/** What to say once a lead is saved. `board` is null when the client has no Client Relations board. */
export const savedLead = (board: boolean | null) => board ? "Lead saved, and sent to Client Relations." : board === false ? "Lead saved in Contacts. Client Relations did not accept it, so tell Loveth." : "Lead saved in Contacts.";
export const LABELS = ["Lead", "Order", "Question", "Complaint", "Collab"];

/** How close somebody is to buying. Kept with the chat's labels, one at a time, so the whole team sees it. */
export const HEATS = [["Hot", "Ready to buy, answer first"], ["Warm", "Interested, still asking"], ["Cold", "Just looking"]] as const;
export type Heat = (typeof HEATS)[number][0];
const isHeat = (l: string): l is Heat => HEATS.some(([h]) => h === l);
export const heatOf = (st?: State) => st?.labels?.find(isHeat) ?? null;
export const otherLabels = (labels: string[] = []) => labels.filter((l) => !isHeat(l));
export const withHeat = (labels: string[] = [], heat: Heat | null) => [...(heat ? [heat] : []), ...otherLabels(labels)];
/** Order among people waiting: Priority, then whoever is about to run out of time, then Hot, Warm, unrated and Cold. */
export const rank = (st?: State, hoursLeft = 24) => (st?.priority ? 0 : hoursLeft < 4 && heatOf(st) !== "Cold" ? 1 : { Hot: 2, Warm: 3, Cold: 5 }[heatOf(st) as string] ?? 4);

export const bare = (name: string) => name.replace(/^@/, "");
/** A friendly first name when we have one, otherwise nothing, so nobody is greeted as "tolu.beauty_99". */
export const firstName = (t: Thread, c?: Contact | null) => {
  const n = (c?.name || (t.platform !== "ig" && !["Facebook user", "A LinkedIn member", "TikTok user", "Private chat"].includes(t.name) ? t.name : "")).trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}'-]{2,}$/u.test(n) ? n : "";
};
export const fill = (text: string, name: string) => name ? text.replace(/\{name\}/gi, name) : text.replace(/[ ,]*\{name\}/gi, "");

/** Phone numbers and emails the person typed in the chat. */
export function found(texts: string[]) {
  const all = texts.join("\n");
  const phone = all.match(/(?:\+?234|0)[\s-]?[789][01]\d?(?:[\s-]?\d){7,8}/)?.[0]?.replace(/[\s-]/g, "") ?? all.match(/\+\d[\d\s-]{8,15}\d/)?.[0]?.replace(/[\s-]/g, "") ?? "";
  return { phone, email: all.match(/[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}/i)?.[0]?.replace(/\.$/, "") ?? "" };
}

/** Reminder choices in Lagos time, which has no daylight saving. */
export function reminders(now: number): [string, string, string][] {
  const H = 3_600_000, lagos = new Date(now + H), at = (addDays: number, hour: number) => Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate() + addDays, hour) - H;
  const say = (t: number) => new Date(t).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true });
  const toMonday = ((8 - lagos.getUTCDay()) % 7) || 7;
  const list: [string, number][] = [["In 2 hours", now + 2 * H]];
  if (lagos.getUTCHours() < 16) list.push(["This evening", at(0, 18)]);
  list.push(["Tomorrow morning", at(1, 9)]);
  if (toMonday > 1) list.push(["Monday morning", at(toMonday, 9)]);
  return list.map(([t, ms]) => [t, new Date(ms).toISOString(), say(ms)]);
}
