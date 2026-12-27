import { driveSpace } from "@/lib/connect/gdrive";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";

/** Every day from 95% full, and once a week (Monday) from 80%. */
export function shouldWarn(percent: number | null, now = new Date()): boolean {
  if (percent === null) return false;
  return percent >= 95 || (percent >= 80 && now.getUTCDay() === 1);
}

/** Emails the team while there is still room, and when Drive stops answering, so scheduled videos never fail by surprise. */
export async function warnWhenDriveFills(now = new Date()) {
  const drives = await prisma.socialConnection.findMany({ where: { platform: "gdrive" }, select: { id: true, name: true, workspaceId: true } });
  for (const d of drives) {
    const link = `${getBaseUrl()}/settings`;
    try {
      const { percent } = await driveSpace(d.id);
      if (!shouldWarn(percent, now)) continue;
      await sendEmail(await workspaceEmails(d.workspaceId), `Google Drive is ${percent}% full`, `The Drive that holds scheduled videos (${d.name}) is ${percent}% full. When it is full, new videos cannot upload. Free some space, then check Settings: ${link}`);
    } catch (e) {
      await sendEmail(await workspaceEmails(d.workspaceId), "Google Drive needs connecting again", `The tool could not reach the Drive that holds scheduled videos (${d.name}).\n${e instanceof Error ? e.message : ""}\nPosts with videos will fail until it is connected again in Settings: ${link}`).catch(() => undefined);
    }
  }
}
