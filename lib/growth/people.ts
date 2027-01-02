/** Contacts, read the way a person would say it. Pure, so the page and the API agree. */

/** Where somebody stands. Kept as an ordinary tag, so campaigns and the inbox can use it too. */
export const STAGES = [
  { id: "new", tag: "", label: "New", about: "Nobody has sorted them yet" },
  { id: "hot", tag: "hot lead", label: "Hot", about: "Ready to buy" },
  { id: "warm", tag: "warm lead", label: "Warm", about: "Interested, not ready" },
  { id: "follow", tag: "follow up", label: "Follow up", about: "You owe them a message" },
  { id: "customer", tag: "customer", label: "Customer", about: "They have paid" },
  { id: "cold", tag: "cold lead", label: "Cold", about: "Went quiet or said no" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];
export const STAGE_TAGS: string[] = STAGES.map((s) => s.tag).filter(Boolean);
/** The furthest one wins when somebody carries two. */
const ORDER: StageId[] = ["customer", "hot", "follow", "warm", "cold"];
export const stageOf = (tags: string[]): StageId => ORDER.find((id) => tags.includes(STAGES.find((s) => s.id === id)!.tag)) ?? "new";
export const withStage = (tags: string[], id: StageId) => { const t = STAGES.find((s) => s.id === id)!.tag; return [...tags.filter((x) => !STAGE_TAGS.includes(x)), ...(t ? [t] : [])]; };

const SYSTEM = new Set(["lead", "lead ad", "whatsapp chat", "comment automation"]);
export const tagKind = (t: string): "form" | "auto" | "stage" | "system" | "own" => (/^form: /.test(t) ? "form" : /^auto: /.test(t) ? "auto" : STAGE_TAGS.includes(t) ? "stage" : SYSTEM.has(t) ? "system" : "own");
export const tagName = (t: string) => t.replace(/^(form|auto): /, "").replace(/\s+/g, " ").trim();

const SOURCE: Record<string, string> = { comment_automation: "Commented on Instagram", lead_ad: "Filled a form", import: "From a spreadsheet", manual: "Added by the team", whatsapp: "WhatsApp", "whatsapp message": "WhatsApp", email_signup: "Signed up for emails" };
export const cameFrom = (source: string, tags: string[]) => {
  const form = tags.find((t) => tagKind(t) === "form"), auto = tags.find((t) => tagKind(t) === "auto");
  if (source === "lead_ad" && form) return `${tagName(form)} form`.replace(/ form form$/i, " form");
  if (source === "comment_automation" && auto) return `Commented ${tagName(auto)}`;
  return SOURCE[source] ?? source.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
};

const nice = (s: string) => { const t = s.replace(/\s+/g, " ").trim(); return t && t === t.toLowerCase() ? t.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : t; };
export type Answer = { q: string; a: string };
/** What they typed on the form, out of the saved sentence. Dates are made readable and the country is left out. */
export function answersOf(summary: string): Answer[] {
  const at = summary.search(/\. [^.;]{2,200}?: /);
  if (!/^Filled the lead form/.test(summary) || at < 0) return [];
  return summary.slice(at + 2).split(/; (?=[^:;]{2,200}: )/).map((x) => { const i = x.indexOf(": "); return i < 1 ? null : { q: x.slice(0, i).trim(), a: x.slice(i + 2).trim() }; }).filter((x): x is Answer => !!x?.a && x.q !== "country" && !/^(n\/?a|nil|none|-+|\.+)$/i.test(x.a)).map((x) => {
    const d = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(x.a);
    const q = x.q.replace(/^./, (c) => c.toUpperCase());
    return { q, a: d ? `${new Date(`${d[1]}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" })}, ${Number(d[2]) % 12 || 12}${d[3] === "00" ? "" : `:${d[3]}`} ${Number(d[2]) < 12 ? "am" : "pm"}` : /^(yes|no)$/i.test(x.a) ? x.a.toLowerCase().replace(/^./, (c) => c.toUpperCase()) : x.a.replace(/_/g, " ") };
  });
}
/** One line for the list: who they are and where, or the last thing that happened. */
export function inShort(summary: string | undefined): string {
  if (!summary) return "";
  const a = answersOf(summary), get = (r: RegExp) => a.find((x) => r.test(x.q))?.a;
  if (a.length) { const who = [get(/company|business name|brand/i), get(/^state|^city|location/i)].filter(Boolean).map((x) => nice(x!)).join(", "); return who || a.map((x) => x.a).filter((x) => !/^(yes|no)$/i.test(x))[0] || ""; }
  if (/^Filled the lead form/.test(summary)) return "";
  const c = /^Commented "([^"]*)"/.exec(summary); if (c) return `Said "${c[1]}"`;
  return summary.replace(/^Saved as a lead from [^:]+: /, "").replace(/^WhatsApp: "(.*)"$/, 'Said "$1"').replace(/^(Added by the team|Imported from a spreadsheet.*)$/, "");
}
/** +2348031234567 as +234 803 123 4567. */
export const showPhone = (p: string) => { const m = /^\+?234(\d{3})(\d{3})(\d{4})$/.exec(p.replace(/[^\d+]/g, "")); return m ? `+234 ${m[1]} ${m[2]} ${m[3]}` : p; };
export const showName = (c: { name: string; instagramUsername: string | null; email: string | null; phone: string | null }) => nice(c.name) || (c.instagramUsername ? `@${c.instagramUsername}` : c.email ?? (c.phone ? showPhone(c.phone) : "No name"));
/** Today, Yesterday, This week, then the month. In Lagos time, which has no daylight saving. */
export function groupOf(iso: string, now: number): string {
  const d = (t: number) => Math.floor((t + 3_600_000) / 86_400_000), gap = d(now) - d(Date.parse(iso));
  return gap <= 0 ? "Today" : gap === 1 ? "Yesterday" : gap < 7 ? "This week" : gap < 14 ? "Last week" : new Date(iso).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Africa/Lagos" });
}
