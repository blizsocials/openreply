import { remember } from "@/lib/growth/once";

/** What Nigerians are searching for on Google today, from Google's own public feed. Free, no key. */
export type Search = { id: string; term: string; traffic: number; headline: string; url: string };

const clean = (s = "") => s.replace(/^<!\[CDATA\[|\]\]>$/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
const tag = (xml: string, name: string) => clean(xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]);

export function readFeed(xml: string): Search[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const term = tag(item, "title");
    const n = tag(item, "ht:approx_traffic").replace(/[,+\s]/g, "");
    return { id: `gt:${term.toLowerCase().slice(0, 120)}`, term: term.slice(0, 160), traffic: Math.round(parseFloat(n) * (/k$/i.test(n) ? 1e3 : /m$/i.test(n) ? 1e6 : 1)) || 0, headline: tag(item, "ht:news_item_title").slice(0, 220), url: `https://www.google.com/search?q=${encodeURIComponent(term)}&tbm=nws` };
  }).filter((s) => s.term);
}

/** On a match day the feed is mostly fixtures, which no client can post about. Biggest first. */
export const useful = (list: Search[]) => list.filter((s) => !/\b(vs?\.?|versus)\s/i.test(s.term) && !/head-to-head|\b(championship|league) (stats|table)\b/i.test(s.headline)).sort((a, b) => b.traffic - a.traffic);

export const nigeriaSearches = () => remember("searches:NG:2", 3600, async () => {
  const r = await fetch("https://trends.google.com/trending/rss?geo=NG", { headers: { "User-Agent": "Mozilla/5.0 (compatible; BlizsocialsAutomations/1.0)" }, signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`Google answered ${r.status}`);
  return useful(readFeed(await r.text()));
});
