import { getBaseUrl, getMetaGraphApiVersion } from "@/lib/env";

type AppSubscription = { object?: string; callback_url?: string; fields?: string[]; active?: boolean };
export type FacebookWebhookReadiness = { ready: boolean; callbackMatches: boolean; feed: boolean; messages: boolean; leadgen: boolean; active: boolean };

/** App-level subscription is separate from each Page's subscribed_apps edge. */
export async function getFacebookWebhookReadiness(): Promise<FacebookWebhookReadiness> {
  const appId = process.env.FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  if (!appId || !appSecret) throw new Error("Facebook app credentials are not configured");
  const response = await fetch(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${encodeURIComponent(appId)}/subscriptions`, {
    headers: { Authorization: `Bearer ${appId}|${appSecret}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({})) as { data?: AppSubscription[]; error?: { message?: string } };
  if (!response.ok || body.error) throw new Error(body.error?.message ?? "Could not check Facebook app webhooks");
  const expected = `${getBaseUrl().replace(/\/$/, "")}/api/webhook`;
  const page = body.data?.find((subscription) => subscription.object === "page");
  const status = {
    callbackMatches: page?.callback_url?.replace(/\/$/, "") === expected,
    feed: page?.fields?.includes("feed") === true,
    messages: page?.fields?.includes("messages") === true,
    // This callback also receives Academy lead-form events. Require the field
    // before enabling Page replies so setup cannot silently omit lead intake.
    leadgen: page?.fields?.includes("leadgen") === true,
    active: page?.active === true,
  };
  return { ...status, ready: Object.values(status).every(Boolean) };
}
