import { prisma } from "@/lib/db/client";
import { googleBusinessAccessToken } from "@/lib/connect/google-business";

/** How people found the business on Google and what they did next. Google is a few days behind. */
export type GoogleBusinessResults = { search: number | null; maps: number | null; calls: number | null; directions: number | null; website: number | null };

const SEARCH = ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"];
const MAPS = ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"];
const METRICS = [...SEARCH, ...MAPS, "CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "WEBSITE_CLICKS"];

type Series = { dailyMetric?: string; timeSeries?: { datedValues?: Array<{ value?: string }> } };
type Answer = { multiDailyMetricTimeSeries?: Array<{ dailyMetricTimeSeries?: Series[] }>; error?: { message?: string; details?: Array<{ reason?: string }> } };

/** Google leaves a day without a value out of the count. A measure with no values at all is unknown, not zero. */
export function addUp(answer: Answer): GoogleBusinessResults {
  const totals = new Map<string, number>();
  for (const s of (answer.multiDailyMetricTimeSeries ?? []).flatMap((x) => x.dailyMetricTimeSeries ?? [])) {
    const values = (s.timeSeries?.datedValues ?? []).filter((v) => v.value !== undefined).map((v) => Number(v.value));
    if (s.dailyMetric && values.length) totals.set(s.dailyMetric, (totals.get(s.dailyMetric) ?? 0) + values.reduce((a, b) => a + b, 0));
  }
  const of = (...names: string[]) => (names.some((k) => totals.has(k)) ? names.reduce((t, k) => t + (totals.get(k) ?? 0), 0) : null);
  return { search: of(...SEARCH), maps: of(...MAPS), calls: of("CALL_CLICKS"), directions: of("BUSINESS_DIRECTION_REQUESTS"), website: of("WEBSITE_CLICKS") };
}

export async function googleBusinessResults(connectionId: string, since: string, until: string): Promise<GoogleBusinessResults> {
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId }, select: { externalId: true } });
  const location = c?.externalId.match(/locations\/[^/]+$/)?.[0];
  if (!location) throw new Error("Choose a connected Google Business Profile");
  const url = new URL(`https://businessprofileperformance.googleapis.com/v1/${location}:fetchMultiDailyMetricsTimeSeries`);
  for (const k of METRICS) url.searchParams.append("dailyMetrics", k);
  for (const [name, day] of [["startDate", since], ["endDate", until]]) {
    const [y, m, d] = day.split("-").map(Number);
    url.searchParams.set(`dailyRange.${name}.year`, String(y));
    url.searchParams.set(`dailyRange.${name}.month`, String(m));
    url.searchParams.set(`dailyRange.${name}.day`, String(d));
  }
  const r = await fetch(url, { headers: { Authorization: `Bearer ${await googleBusinessAccessToken(connectionId)}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const body = (await r.json().catch(() => ({}))) as Answer;
  if (!r.ok || body.error) {
    if (body.error?.details?.some((d) => d.reason === "SERVICE_DISABLED")) throw new Error("Google's numbers are not switched on for our tool yet.");
    throw new Error(`Google Business: ${body.error?.message ?? r.status}`);
  }
  return addUp(body);
}
