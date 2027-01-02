import { askWeb, canAskWeb } from "@/lib/ops/ask-web";
import { watchBank } from "@/lib/studio/bank";
import { refreshAllCompetitors } from "@/lib/growth/competitors";
import { sendWeeklyPortalEmails } from "@/lib/growth/portal";
import { processBroadcasts } from "@/lib/growth/whatsapp";
import { catchUpLeads } from "@/lib/growth/leads";
import { flushAcademyLeads } from "@/lib/growth/academy-leads";
import { refreshBank, refreshProductionLibraries } from "@/lib/growth/production";
import { processStudyQueue } from "@/lib/growth/virality";
import { refreshResults } from "@/lib/growth/results";
import { refreshTrendPitches } from "@/lib/growth/trend-pitches";
import { refreshMonthlyCampaigns } from "@/lib/growth/campaigns";
import { refreshOpenings } from "@/lib/studio/openings";
import { prepareMonths } from "@/lib/studio/planner";

/** Growth-suite jobs run by the worker (see lib/growth/tick.ts). */
export async function everyMinute() {
  await processBroadcasts();
  await flushAcademyLeads();
  await processStudyQueue(); // one viral creator studied at a time
  const { flowsMinute } = await import("@/lib/flows/tick");
  await flowsMinute(); // Telegram inbox, nudges, reminders, YouTube, Threads and LinkedIn automations
}

/** One job failing must not stop the ones after it. */
const note = (job: string) => (e: unknown) => { console.error(`[${job}]`, e instanceof Error ? e.message : e); };

export async function everyHour() {
  await catchUpLeads().catch(note("catchUpLeads")); // lead forms of every client, in case the instant notice missed one
  if (canAskWeb()) await askWeb("clean", {}).catch(note("cleanVideos")); // a video leaves our storage 48 hours after its post went up
  await refreshAllCompetitors().catch(note("refreshAllCompetitors")); // each competitor at most once every 20 hours
  await sendWeeklyPortalEmails().catch(note("sendWeeklyPortalEmails")); // only acts on Mondays at 9 AM Lagos
  await refreshProductionLibraries().catch(note("refreshProductionLibraries")); // each client's proof library once a day
  await refreshBank().catch(note("refreshBank")); // the cross-niche Hook Bank, 4 niches a day
  await refreshResults().catch(note("refreshResults")); // each client's real post results, once a day
  await refreshTrendPitches().catch(note("refreshTrendPitches")); // trends that fit each client's brand, once a day
  await refreshMonthlyCampaigns().catch(() => 0); // next month's campaign ideas, one client an hour from the 20th
  await watchBank().catch(note("watchBank")); // hears what a few more videos really say in their first seconds
  await refreshOpenings().catch(() => null); // a few new openings a day for every client
  await prepareMonths().catch(() => 0); // a private first draft of the month, one client an hour
}
