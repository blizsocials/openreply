/**
 * What to look for on YouTube for each brand, in the words their own customers
 * use. Three a day, in turn, so the bank keeps meeting new videos without using
 * more of the free allowance.
 */
const SEARCHES: Record<string, string[]> = {
  ezeelogistics: ["moving house tips", "packing for moving", "movers funny", "house hunting Lagos", "moving into new apartment", "how to pack a kitchen", "delivery rider Nigeria", "landlord and tenant Nigeria", "office relocation", "moving day"],
  blizsocials: ["social media marketing tips", "small business marketing Nigeria", "instagram growth tips", "why your business is not selling online", "content ideas for small business", "branding tips for small business", "social media manager day in the life", "customer psychology marketing", "instagram reels hooks"],
  brandwithgrace_ese: ["canva tips", "personal branding tips", "social media manager tips", "ai tools for creators", "content creator tips Nigeria", "how to get clients freelancer", "canva design tricks", "instagram caption tips"],
  schoolhub_africa: ["school owner Nigeria", "private school Nigeria", "teacher life Nigeria", "school fees Nigeria", "teacher classroom tips", "school proprietor advice", "parents and teachers", "classroom management", "first day of school"],
  lumibusiness: ["small business owner Nigeria", "POS business Nigeria", "shop owner tips", "customer service mistakes", "business cash flow tips", "restaurant owner life", "how to price your product", "supermarket business Nigeria", "business mistakes to avoid"],
  nigerianhealthcareawards: ["nurse life Nigeria", "doctor day in the life Nigeria", "Nigerian hospital", "pharmacist life", "healthcare workers appreciation", "award ceremony Nigeria", "medical facts", "nurse story", "surgeon day in the life"],
  infoblizmedia: ["nollywood news", "nigerian celebrities", "nollywood actress interview", "nollywood movie scene", "afrobeats news", "nigerian entertainment news", "nollywood behind the scenes", "nigerian skit"],
  trivogames: ["trivia quiz", "nigerian trivia", "guess the song nigerian", "game night with friends", "board game funny moments", "riddles with answers", "general knowledge quiz Nigeria", "card game party"],
};
export function searchesFor(username: string | null | undefined, day = Math.floor(Date.now() / 86_400_000)): string[] | null {
  const l = SEARCHES[username ?? ""];
  return l ? [0, 1, 2].map((i) => l[(day * 3 + i) % l.length]) : null;
}
