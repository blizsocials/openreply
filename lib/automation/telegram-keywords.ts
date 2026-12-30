/** A keyword or phrase must stand on its own, not occur inside another word. */
export function telegramKeywordMatches(message: string, keyword: string): boolean {
  const phrase = keyword.trim().replace(/\s+/g, " ");
  if (!phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "iu").test(message);
}

