import { refreshAllCompetitors } from "@/lib/growth/competitors";
import { sendWeeklyPortalEmails } from "@/lib/growth/portal";
import { processBroadcasts } from "@/lib/growth/whatsapp";

/** Growth-suite jobs run by the worker (see lib/growth/tick.ts). */
export async function everyMinute() {
  await processBroadcasts();
}

export async function everyHour() {
  await refreshAllCompetitors(); // each competitor at most once every 20 hours
  await sendWeeklyPortalEmails(); // only acts on Mondays at 9 AM Lagos
}
