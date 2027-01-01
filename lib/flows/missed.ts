/** Groups the same question asked in slightly different ways, most asked first. */
export function groupMissed(rows: { text: string; person: string }[]): { words: string; example: string; people: number }[] {
  const clean = (t: string) => t.toLowerCase().replace(/https?:\/\/\S+|@\w+/g, " ").replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\b(please|pls|plz|abeg|hi|hello|good (morning|afternoon|evening)|ma|sir|oo*|dear)\b/g, " ").replace(/\s+/g, " ").trim();
  const groups = new Map<string, { example: string; people: Set<string> }>();
  for (const r of rows) {
    const words = clean(r.text).split(" ").slice(0, 5).join(" ").slice(0, 50).trim();
    if (words.length < 3) continue;
    const g = groups.get(words) ?? { example: r.text, people: new Set<string>() };
    g.people.add(r.person || r.text);
    groups.set(words, g);
  }
  return [...groups].map(([words, g]) => ({ words, example: g.example, people: g.people.size })).sort((a, b) => b.people - a.people).slice(0, 12);
}
