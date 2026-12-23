import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { sendEmail, workspaceEmails } from "@/lib/notify/email";
import { plainReason } from "@/lib/publishing/reasons";

/**
 * Blizsocials: tell the team the moment a scheduled post fails for good,
 * instead of waiting for the next morning brief. Free channels only: a phone
 * push through ntfy (the same topic as the uptime alarm) and an email to the
 * workspace.
 */

const NTFY_TOPIC = process.env.NTFY_TOPIC ?? "bliz-alerts-e3da9ac37f";

export async function alertPostFailed(postId: string) {
  const post = await prisma.scheduledPost.findUnique({ where: { id: postId } });
  if (!post) return;
  const account = await prisma.instagramAccount.findUnique({ where: { id: post.instagramAccountId }, select: { username: true } });
  const client = account?.username ? `@${account.username}` : "a client";
  const when = post.scheduledAt.toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });
  const reason = plainReason(post.errorMessage);
  const link = `${getBaseUrl()}/schedule`;
  const title = `Post failed for ${client}`;
  const body = `The post planned for ${when} (Lagos) did not go out.\n${reason}\nOpen Schedule: ${link}`;

  await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, {
    method: "POST",
    headers: { Title: title, Priority: "4", Tags: "warning", Click: link },
    body,
  }).catch(() => {});
  await sendEmail(await workspaceEmails(post.workspaceId), title, body).catch(() => {});
}

/** A problem found before posting time, while there is still time to fix it. */
export async function alertPostWarning(postId: string, problems: string[]) {
  const post = await prisma.scheduledPost.findUnique({ where: { id: postId } });
  if (!post) return;
  const account = await prisma.instagramAccount.findUnique({ where: { id: post.instagramAccountId }, select: { username: true } });
  const client = account?.username ? `@${account.username}` : "a client";
  const when = post.scheduledAt.toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });
  const link = `${getBaseUrl()}/schedule`;
  const title = `Fix before ${when}: ${client}`;
  const body = `This post will fail unless it is fixed first.\n${problems.join("\n")}\nOpen Schedule: ${link}`;
  await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, {
    method: "POST",
    headers: { Title: title, Priority: "4", Tags: "hourglass", Click: link },
    body,
  }).catch(() => {});
  await sendEmail(await workspaceEmails(post.workspaceId), title, body).catch(() => {});
}
