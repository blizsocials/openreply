import type { ImportRow } from "@/lib/import-queue";
import { parseCsv } from "@/lib/utils/csv";

/** What each column is called in the file, and what people call it. */
export const COLUMNS = [
  { key: "keywords", name: "Words people comment", need: true },
  { key: "dm_message", name: "Message they get", need: true },
  { key: "name", name: "Name for your team", need: false },
  { key: "public_reply", name: "Reply under the comment", need: false },
  { key: "tracked_url", name: "Link to send", need: false },
  { key: "opening_dm", name: "First message, before the link", need: false },
  { key: "opening_dm_button", name: "Button on the first message", need: false },
] as const;

const SAMPLE_ROWS = [
  { keywords: "PRICE, HOW MUCH", dm_message: "Here is our price list: {link}", name: "Price list", public_reply: "Sent. Please check your messages.", tracked_url: "https://blizsocials.com/packages", opening_dm: "Hi! Tap below and I will send it.", opening_dm_button: "Send it" },
  { keywords: "AUDIT", dm_message: "Here is your free brand audit: {link}", name: "Free audit", public_reply: "On its way to you.", tracked_url: "https://blizsocials.com/free-brand-audit", opening_dm: "", opening_dm_button: "" },
];
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const SAMPLE = [COLUMNS.map((c) => c.key).join(","), ...SAMPLE_ROWS.map((r) => COLUMNS.map((c) => cell(r[c.key])).join(","))].join("\n");

export type Read = { row: ImportRow; line: number; wrong: string[] };

/** Reads the file and says, row by row, what is missing. Copying out of Excel or Sheets (tabs) works too. */
export function readRows(text: string): { rows: Read[]; problem: string | null } {
  const clean = text.replace(/^\uFEFF/, "").trim();
  if (!clean) return { rows: [], problem: null };
  const first = clean.split("\n", 1)[0];
  const csv = first.includes("\t") && !first.includes(",") ? clean.split("\n").map((l) => l.replace(/\r$/, "").split("\t").map((c) => (/^".*"$/.test(c) ? c : cell(c))).join(",")).join("\n") : clean;
  const found = parseCsv(csv);
  const heads = Object.keys(found[0] ?? {});
  if (!found.length) return { rows: [], problem: "There is only one line here. Keep the first line with the column names, then add one automation on each line under it." };
  if (!heads.includes("keywords") || !(heads.includes("dm_message") || heads.includes("message"))) return { rows: [], problem: "The first line must have the column names, with at least keywords and dm_message. Download the example to see how it looks." };
  return {
    problem: null,
    rows: found.map((r, i) => {
      const keywords = (r.keywords ?? "").split(/[,;]/).map((k) => k.trim()).filter(Boolean).slice(0, 10), dmMessage = (r.dm_message ?? r.message ?? "").trim(), trackedUrl = (r.tracked_url ?? "").trim(), wrong: string[] = [];
      if (!keywords.length) wrong.push("No word to comment");
      if (!dmMessage) wrong.push("No message");
      if (dmMessage.length > 1000) wrong.push("The message is over 1,000 letters");
      if (trackedUrl && !/^https?:\/\/\S+\.\S+$/i.test(trackedUrl)) wrong.push("The link must start with https://");
      if (dmMessage.includes("{link}") && !trackedUrl) wrong.push("The message says {link} but there is no link");
      return { line: i + 2, wrong, row: { name: (r.name ?? "").trim(), keywords, dmMessage, publicReply: (r.public_reply ?? "").trim(), trackedUrl, openingDmMessage: (r.opening_dm ?? "").trim(), openingDmButtonLabel: (r.opening_dm_button ?? "").trim() } };
    }),
  };
}
