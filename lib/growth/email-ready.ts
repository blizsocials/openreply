import type { Block } from "./email-render";

/** What still has to be filled before an email may go to real people. Safe in the browser. */
const GAP = /\[[^[\]\n]{2,90}\](?!\()/g;
export const gapsInText = (s: string) => s.match(GAP) ?? [];
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
export const badLink = (u: string | undefined) => !u || /^https?:\/\/$/.test(u) || /\[|%5B/i.test(u) || !/^(https?:\/\/\S+\.\S+|mailto:|tel:)/i.test(u);

export function gapsIn(e: { subject: string; preheader: string; blocks: Block[] | null }): string[] {
  const out = [...gapsInText(e.subject), ...gapsInText(e.preheader)];
  for (const b of e.blocks ?? []) {
    if (b.type === "heading" || b.type === "text") out.push(...gapsInText(b.text));
    if (b.type === "button") { out.push(...gapsInText(b.label)); if (badLink(b.url)) out.push(`Where "${b.label}" goes`); }
    if (b.type === "image") { if (badLink(b.url)) out.push("A picture"); if (b.link && badLink(b.link)) out.push("Where the picture goes"); }
    if (b.type === "html") { out.push(...gapsInText(words(b.html))); const n = [...b.html.matchAll(/href="([^"]*)"/gi)].filter((m) => badLink(m[1])).length; if (n) out.push(n === 1 ? "Where the button goes" : `Where ${n} buttons go`); }
  }
  return out;
}
/** Somebody pressed New and never wrote anything. */
export const untouched = (e: { name: string; subject: string; blocks: Block[] | null }) => /^Untitled email/.test(e.name) && !e.subject.trim() && (e.blocks ?? []).some((b) => b.type === "text" && b.text.startsWith("Write your message here."));
