import type { Metadata } from "next";
import BlizPublicShell, { Section, p, li, a } from "@/components/bliz-public-shell";

export const metadata: Metadata = {
  title: "Meta App Review · Blizsocials Automations",
  description: "How Blizsocials Automations uses each Meta permission, with a test path for reviewers.",
};

const PERMISSIONS: [string, string, string][] = [
  ["pages_show_list", "Lists the Facebook Pages a client manages so they can choose which Page and linked Instagram account to connect.", "Clients, then Connect Facebook, then pick a Page."],
  ["business_management", "Finds Pages, Instagram accounts and ad accounts that a client owns through their Business portfolio, so agency staff can manage them.", "Clients, then Connect Facebook; the Business portfolio assets appear in the list."],
  ["instagram_basic", "Shows the connected Instagram account's username, profile picture and recent posts in the dashboard.", "Results, then pick the client; their posts and profile appear."],
  ["instagram_manage_comments", "Reads comments on the client's Instagram posts so staff can reply from the shared inbox, and powers comment-to-DM campaigns.", "Inbox, then Comments; open a comment and reply."],
  ["instagram_manage_messages", "Reads and replies to the client's Instagram direct messages from the shared inbox.", "Inbox, then Messages; open a conversation and send a reply."],
  ["instagram_content_publish", "Publishes posts and reels the client approved from the content calendar to their Instagram account.", "Schedule, then New post; choose Instagram, add media and caption, then Publish now."],
  ["instagram_manage_insights", "Reads reach, views and engagement for the client's Instagram posts and account for monthly reports.", "Results, then pick the client; the reach and engagement cards load."],
  ["pages_read_engagement", "Reads posts, comments and engagement on the client's Facebook Page for the inbox and reports.", "Inbox, then Facebook; Page comments appear."],
  ["pages_manage_metadata", "Subscribes the Page to webhooks so new comments and messages reach the inbox in real time.", "Connect a Page; new comments appear in Inbox without refreshing."],
  ["pages_manage_posts", "Publishes approved posts to the client's Facebook Page from the content calendar.", "Schedule, then New post; choose Facebook and Publish now."],
  ["read_insights", "Reads reach and views for Facebook Page posts for client reports.", "Results, then Facebook; post reach appears."],
  ["ads_read", "Reads the client's ad results (spend, reach, clicks, leads) for the ads dashboard and reports.", "Ads, then pick the ad account; campaigns and results load."],
  ["ads_management", "Lets staff pause or resume an ad and see rejected ads, at the client's request.", "Ads, then a campaign, then Pause."],
  ["pages_manage_ads", "Needed with ads_management to manage ads that run from the client's Page.", "Ads, then a campaign that runs from the Page."],
  ["leads_retrieval", "Brings leads from the client's Facebook and Instagram lead forms into their Contacts so staff can follow up quickly.", "Contacts, then the button that pulls lead form leads; new entries appear in the list."],
  ["whatsapp_business_management", "Connects the client's WhatsApp Business number and message templates.", "WhatsApp, then Connect number."],
  ["whatsapp_business_messaging", "Lets staff reply to customers who message the client on WhatsApp, and send approved template broadcasts to people who opted in.", "WhatsApp, then a conversation, then Reply."],
];

export default function MetaReviewPage() {
  return (
    <BlizPublicShell>
      <article style={{ maxWidth: 860, margin: "0 auto", padding: "40px 24px 80px", display: "flex", flexDirection: "column", gap: 32 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h1 style={{ fontSize: 34, fontWeight: 700, margin: 0, fontFamily: "var(--font-display)" }}>Blizsocials Automations: Meta App Review</h1>
          <p style={{ ...p, color: "#5A5A5A" }}>Last updated 18 December 2026</p>
          <p style={p}>
            Blizsocials Automations is the internal tool operated by BLIZSOCIALS LIMITED (RC 8256259), a social media management and
            marketing agency registered at 6 Ayodele Amusa Street, Pipeline Bus Stop, Idimu Egbeda, Lagos State, Nigeria. Our team uses it
            to manage the Facebook Pages, Instagram accounts, ads and WhatsApp numbers of the businesses that hire us. Each business
            owner connects their own accounts through Facebook Login for Business, sees exactly what we can access, and can disconnect at
            any time. Contact: <a href="mailto:grace.ese@blizsocials.com" style={a}>grace.ese@blizsocials.com</a>.
          </p>
        </div>

        <Section title="How a client connects">
          <ol style={{ margin: 0, paddingLeft: 20 }}>
            <li style={li}>A team member signs in to automations.blizsocials.com and opens Clients.</li>
            <li style={li}>The business owner presses Connect Facebook, signs in with Facebook and chooses the Pages, Instagram accounts and ad accounts to share.</li>
            <li style={li}>The connected accounts appear in the dashboard. Tokens are encrypted at rest and never shown to staff.</li>
            <li style={li}>The owner can remove access in Facebook settings or ask us to delete their data at automations.blizsocials.com/data-deletion.</li>
          </ol>
        </Section>

        <Section title="What each permission is for">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {PERMISSIONS.map(([name, why, path]) => (
              <div key={name} style={{ border: "1px solid #E6E2DA", borderRadius: 14, padding: "14px 16px" }}>
                <p style={{ ...p, fontWeight: 700, margin: 0 }}><code>{name}</code></p>
                <p style={{ ...p, margin: "6px 0 0" }}>{why}</p>
                <p style={{ ...p, margin: "6px 0 0", color: "#5A5A5A" }}>Where to see it: {path}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Safety and data handling">
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            <li style={li}>We use only official Meta APIs and Facebook Login. We never ask for passwords and never scrape.</li>
            <li style={li}>Webhook signatures are verified and access tokens are encrypted.</li>
            <li style={li}>Nothing is posted, sent or changed on a client&rsquo;s account without that client&rsquo;s approval.</li>
            <li style={li}>We never sell data. Privacy policy: <a href="/privacy" style={a}>automations.blizsocials.com/privacy</a>.</li>
          </ul>
        </Section>

        <Section title="Test access for reviewers">
          <p style={p}>
            Reviewer sign-in details and a test business are provided in the App Review submission notes, not on this public page.
          </p>
        </Section>
      </article>
    </BlizPublicShell>
  );
}
