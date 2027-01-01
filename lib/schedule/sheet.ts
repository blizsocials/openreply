/**
 * Reads a table of posts pasted from Google Sheets or Excel, or from a .csv or
 * .xlsx file. Dates are read the Nigerian way, day first. Pure except readXlsx.
 */

export type Row = {
  /** The row's number as the person sees it in their sheet. */
  line: number; client: string; date: { y: number; m: number; d: number } | null; time: { h: number; m: number } | null; rawDate: string; rawTime: string;
  caption: string; where: string[]; files: string[]; tags: string[]; note: string;
};
type Field = "client" | "date" | "time" | "caption" | "where" | "files" | "tags" | "note";

const NAMES: Record<Field, string[]> = {
  client: ["client", "brand", "account", "page", "handle"], date: ["date", "day", "post date", "publish date"], time: ["time", "post time", "hour"],
  caption: ["caption", "copy", "text", "post", "content", "words"], where: ["where", "platform", "platforms", "channel", "channels"],
  files: ["picture", "pictures", "image", "images", "media", "file", "files", "file name", "video", "photo"], tags: ["tags", "tag", "pillar", "label", "labels", "campaign"], note: ["note", "notes", "team note", "comment", "comments"],
};
export const COLUMNS = ["Client", "Date", "Time", "Caption", "Where", "Picture", "Tags", "Note"];

/** Cells from pasted or comma-separated text, keeping line breaks that are inside quotes. */
export function cells(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), head = t.split("\n")[0] ?? "";
  const cut = head.includes("\t") ? "\t" : (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i], row = rows[rows.length - 1];
    if (quoted) { if (c !== '"') row[row.length - 1] += c; else if (t[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = false; }
    else if (c === '"' && row[row.length - 1] === "") quoted = true;
    else if (c === cut) row.push("");
    else if (c === "\n") rows.push([""]);
    else row[row.length - 1] += c;
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const real = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? { y, m, d } : null; };

export function readDate(raw: string, now = new Date()): Row["date"] {
  const s = raw.trim().toLowerCase().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/, "").replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/\bof\b/g, " ");
  if (/^\d{5}(\.\d+)?$/.test(s)) { const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000); return real(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return real(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/);
  let d = 0, mo = 0, y = 0;
  if (m) { d = +m[1]; mo = +m[2]; y = m[3] ? +m[3] : 0; }
  else {
    const word = s.match(/[a-z]{3,}/)?.[0].slice(0, 3) ?? "", nums = s.match(/\d+/g) ?? [];
    mo = MONTHS.indexOf(word) + 1; d = +(nums.find((n) => n.length <= 2) ?? 0); y = +(nums.find((n) => n.length === 4) ?? 0);
  }
  if (!d || !mo) return null;
  if (y && y < 100) y += 2000;
  // No year: the next time that day comes round.
  if (!y) { y = now.getFullYear(); if (Date.UTC(y, mo - 1, d) < Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) y++; }
  return real(y, mo, d);
}

export function readTime(raw: string): Row["time"] {
  // Excel keeps a time as part of a day: 0.75 is 6 in the evening.
  if (/^0?\.\d{3,}$|^0\.\d+$/.test(raw.trim())) { const f = Math.round(Number(raw) * 1440); return f < 1440 ? { h: Math.floor(f / 60), m: f % 60 } : null; }
  const s = raw.trim().toLowerCase().replace(/\s|\./g, (c) => (c === "." ? ":" : ""));
  if (!s) return null;
  if (s === "noon") return { h: 12, m: 0 };
  const m = s.match(/^(\d{1,2})(?::?(\d{2}))?(?::\d{2})?(a|p)?:?m?:?$/);
  if (!m) return null;
  let h = +m[1]; const min = +(m[2] ?? 0);
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3] === "p" ? 12 : 0); }
  return h < 24 && min < 60 ? { h, m: min } : null;
}

const list = (s: string) => s.split(/[,;\n|]+/).map((x) => x.trim()).filter(Boolean);

export function readRows(table: string[][], now = new Date()): { rows: Row[]; problem?: string } {
  const head = table[0]?.map((h) => h.toLowerCase().replace(/[^a-z ]/g, "").trim()) ?? [];
  const at = {} as Record<Field, number>;
  for (const f of Object.keys(NAMES) as Field[]) at[f] = head.findIndex((h) => NAMES[f].includes(h));
  if (at.caption < 0 || at.date < 0) return { rows: [], problem: "The first row must name the columns. It needs at least Date and Caption." };
  const get = (r: string[], f: Field) => (at[f] < 0 ? "" : r[at[f]] ?? "").trim();
  const rows = table.slice(1).map((r, i) => {
    const rawDate = get(r, "date"), rawTime = get(r, "time");
    // "5 Jan 2027 10:00" in one cell, as some sheets export it.
    const both = !rawTime && rawDate.match(/^(.*?)[ T]+(\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]m)?)$/i);
    return { line: i + 2, client: get(r, "client"), rawDate, rawTime: both ? both[2] : rawTime, date: readDate(both ? both[1] : rawDate, now), time: readTime(both ? both[2] : rawTime), caption: get(r, "caption"), where: list(get(r, "where").toLowerCase()), files: list(get(r, "files")), tags: list(get(r, "tags")).slice(0, 10).map((t) => t.slice(0, 30)), note: get(r, "note").slice(0, 1000) };
  }).filter((r) => r.caption || r.rawDate || r.files.length);
  return rows.length ? { rows } : { rows, problem: "There are no posts under the column names yet." };
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Finds the client a sheet means: the handle or name exactly, or the only one that starts the same way. */
export function matchClient<T extends { key: string; label: string; account: { username: string; name?: string | null } | null }>(name: string, clients: T[]): T | null {
  const want = plain(name);
  if (!want) return null;
  const names = (c: T) => [c.label, c.account?.username ?? "", c.account?.name ?? ""].map(plain).filter(Boolean);
  const exact = clients.filter((c) => names(c).includes(want));
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const near = want.length < 4 ? [] : clients.filter((c) => names(c).some((n) => n.startsWith(want) || (n.length >= 4 && want.startsWith(n))));
  return near.length === 1 ? near[0] : null;
}

/** Files that belong to a row: by the names written in it, or files called "3", "3-1", "3 (2)" for post 3. */
export function filesFor(row: Pick<Row, "files">, index: number, names: string[]): string[] {
  const bare = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]{2,5}$/, "").trim();
  if (row.files.length) return row.files.map((f) => names.find((n) => n.toLowerCase() === f.toLowerCase()) ?? names.find((n) => bare(n) === bare(f))).filter((n): n is string => !!n);
  return names.filter((n) => new RegExp(`^0*${index + 1}(?:[ _-]+\\(?\\d+\\)?| \\(\\d+\\))?$`).test(bare(n))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

const fold = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const toCsv = (rows: string[][]) => `\uFEFF${rows.map((r) => r.map(fold).join(",")).join("\r\n")}`;

// ---------------------------------------------------------------- Excel files

async function unzip(buf: ArrayBuffer): Promise<(name: string) => Promise<string | null>> {
  const v = new DataView(buf), u = new Uint8Array(buf), text = new TextDecoder();
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("This Excel file could not be opened. Save it as .csv and try again.");
  const found = new Map<string, { at: number; size: number; method: number }>();
  let p = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const n = v.getUint16(p + 28, true);
    found.set(text.decode(u.subarray(p + 46, p + 46 + n)), { at: v.getUint32(p + 42, true), size: v.getUint32(p + 20, true), method: v.getUint16(p + 10, true) });
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = found.get(name);
    if (!f) return null;
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = u.slice(from, from + f.size);
    return f.method === 0 ? text.decode(raw) : new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
}
const unescape = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const words = (xml: string) => unescape([...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));

/** The first sheet of an .xlsx file. Dates arrive as Excel's day numbers, which readDate understands. */
export async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const file = await unzip(buf);
  const shared = [...((await file("xl/sharedStrings.xml")) ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => words(m[1]));
  const book = (await file("xl/workbook.xml")) ?? "", rels = (await file("xl/_rels/workbook.xml.rels")) ?? "";
  const rid = book.match(/<sheet\b[^>]*r:id="([^"]+)"/)?.[1], rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${rid}"`));
  const target = rel?.match(/Target="([^"]+)"/)?.[1] ?? "worksheets/sheet1.xml";
  const xml = await file(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  if (!xml) throw new Error("This Excel file has no sheet we can read. Save it as .csv and try again.");
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(([, r]) => {
    const row: string[] = [];
    for (const [, attrs, inner = ""] of r.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = [...(attrs.match(/r="([A-Z]+)/)?.[1] ?? "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, type = attrs.match(/t="(\w+)"/)?.[1];
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
      row[col < 0 ? row.length : col] = (type === "s" ? shared[+v] ?? "" : type === "inlineStr" ? words(inner) : unescape(v)).trim();
    }
    return Array.from(row, (c) => c ?? "");
  }).filter((r) => r.some(Boolean));
}
