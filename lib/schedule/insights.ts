/**
 * Blizsocials Schedule: what is working for a client, from the results of its
 * published posts. Compares each tag and each format with the client's own
 * average reach, so the team sees which kinds of posts to make more of. Only
 * groups with enough posts are shown, so one lucky post never misleads.
 */

export type Measured = { tags?: string[]; mediaKind?: string; mediaAssetIds?: string[]; story?: boolean; reach: number; engaged: number };
export type Insight = { label: string; kind: "tag" | "format"; posts: number; avgReach: number; vsAverage: number; engagementRate: number };

export function formatName(m: Pick<Measured, "mediaKind" | "mediaAssetIds" | "story">): string {
  if (m.story) return "Stories";
  if (m.mediaKind === "REEL") return "Reels and videos";
  if ((m.mediaAssetIds?.length ?? 0) > 1) return "Carousels";
  return "Single images";
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * The groups that beat or trail the client's average, best first.
 * `minPosts` per group (default 2) and at least 4 measured posts overall.
 */
export function whatsWorking(posts: Measured[], minPosts = 2): { average: number; measured: number; best: Insight[]; weakest: Insight | null } {
  const measured = posts.filter((p) => Number.isFinite(p.reach) && p.reach >= 0);
  const average = avg(measured.map((p) => p.reach));
  if (measured.length < 4 || average <= 0) return { average, measured: measured.length, best: [], weakest: null };
  const groups = new Map<string, { kind: "tag" | "format"; items: Measured[] }>();
  const add = (key: string, kind: "tag" | "format", p: Measured) => {
    const g = groups.get(`${kind}:${key}`) ?? { kind, items: [] };
    g.items.push(p);
    groups.set(`${kind}:${key}`, g);
  };
  for (const p of measured) {
    add(formatName(p), "format", p);
    for (const t of new Set(p.tags ?? [])) add(t, "tag", p);
  }
  const all: Insight[] = [...groups].filter(([, g]) => g.items.length >= minPosts && g.items.length < measured.length).map(([key, g]) => {
    const avgReach = avg(g.items.map((p) => p.reach));
    const reachSum = g.items.reduce((a, p) => a + p.reach, 0);
    return {
      label: key.slice(key.indexOf(":") + 1),
      kind: g.kind,
      posts: g.items.length,
      avgReach: Math.round(avgReach),
      vsAverage: Math.round((avgReach / average) * 10) / 10,
      engagementRate: reachSum ? Math.round((g.items.reduce((a, p) => a + p.engaged, 0) / reachSum) * 1000) / 10 : 0,
    };
  });
  const sorted = all.sort((a, b) => b.vsAverage - a.vsAverage || b.posts - a.posts);
  const best = sorted.filter((i) => i.vsAverage >= 1.1).slice(0, 3);
  const low = [...sorted].reverse().find((i) => i.vsAverage <= 0.8) ?? null;
  return { average: Math.round(average), measured: measured.length, best, weakest: low };
}
