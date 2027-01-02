"use client";

/**
 * Top Bar
 *
 * Page title, mobile hamburger, and connection status.
 */

import type { StaticMessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { usePathname } from "next/navigation";

const subtitles: Record<string, string> = {
  "/dashboard": "How every client is doing, in one place",
  "/overview": "How every client is doing, in one place",
  "/whatsapp": "Chats and broadcasts for every client number",
  "/competitors": "Who is growing, posting and winning in each client's niche",
  "/growth-studio": "Every client's month, from idea to live",
  "/production": "Openings written for each client, and scripts built on them",
  "/portal": "A private page for each client: results, approvals, weekly email",
  "/reports/monthly": "Each client's month, organic and paid kept separate",
  "/mercy": "Answers every Instagram DM in minutes, sells and hands hot leads to the team",
  "/assistant": "Ask about any client and get an answer from their real numbers",
  "/contacts": "Everyone who has talked to your clients, in one place",
  "/email": "Bulk emails on free or cheapest sending",
  "/ads": "Run, watch and protect every client's Meta ads",
  "/reports": "Detailed client reports, any period, compared side by side",
  "/schedule": "Plan and publish to every platform at once",
  "/inbox": "Every DM and comment, answered by the right person",
  "/campaigns": "Design, test and run each supported channel workflow",
  "/logs": "Every automated DM, and why any failed",
  "/clients": "Who is connected, and what each connection can do",
  "/settings": "Team, workspace and preferences",
  "/diagnostics": "Check that comments and DMs are flowing",
};

const plainTitles: Record<string, string> = {
  "/logs": "Messages sent",
  "/ads": "Ads",
  "/contacts": "Contacts",
  "/whatsapp": "WhatsApp",
  "/competitors": "Competitor watch",
  "/growth-studio": "Content studio",
  "/production": "Content studio",
  "/campaign-ideas": "Content studio",
  "/portal": "What clients said",
  "/mercy": "Mercy",
  "/reports/monthly": "Monthly client results",
  "/assistant": "AI assistant",
  "/email": "Email",
  "/reports": "Client reports",
  "/inbox": "Inbox",
  "/settings": "Settings",
  "/diagnostics": "Diagnostics",
  "/dashboard": "Results",
  "/campaigns": "Automations",
  "/campaigns/new": "New automation",
  "/campaigns/starters": "Ready-made automations",
  "/campaigns/conversations": "Waiting for a person",
  "/campaigns/results": "Automation results",
  "/campaigns/instagram": "Instagram automations",
  "/automations": "Automations",
  "/automations/new": "New automation",
  "/overview": "Results",
  "/clients": "Clients",
  "/schedule": "Schedule",
};

const pageTitles: Record<string, StaticMessageKey> = {
  "/dashboard": "Dashboard",
  "/overview": "Overview",
  "/inbox": "Inbox",
  "/campaigns/import": "Import campaigns",
  "/campaigns": "Campaigns",
  "/campaigns/new": "New Campaign",
  "/automations": "Campaigns",
  "/automations/new": "New Campaign",
  "/logs": "DM Logs",
  "/settings": "Settings",
  "/diagnostics": "Diagnostics",
};

interface TopBarProps {
  onMenuClick: () => void;
  instagramUsername: string | null;
  instagramAccountCount: number;
}

export default function TopBar({
  onMenuClick,
  instagramAccountCount,
}: TopBarProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  const title: StaticMessageKey = pageTitles[pathname] ?? (
    pathname.endsWith("/edit") ? "Edit campaign"
      : pathname.startsWith("/campaigns/") ? "Campaign details" : "Dashboard"
  );

  return (
    <header
      className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 lg:px-8 border-b border-border bg-background"
      // Installed to the home screen the app starts at the very top of the
      // display, so without this the title sits under the clock and battery.
      // The inset is 0 in a browser tab and on desktop.
      style={{
        height: "calc(4rem + env(safe-area-inset-top))",
        paddingTop: "env(safe-area-inset-top)",
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden flex shrink-0 items-center"
          aria-label={t("Toggle sidebar")}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bliz-app-logo.png" alt="" width={32} height={32} className="rounded-lg" style={{ width: 32, height: 32 }} />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold sm:text-lg" style={{ fontFamily: "var(--font-display)" }}>{plainTitles[pathname] ?? t(title)}</h1>
          {subtitles[pathname] && <p className="hidden truncate text-xs text-muted sm:block">{subtitles[pathname]}</p>}
        </div>
      </div>

      {instagramAccountCount === 0 && (
        <a
          href="/api/facebook/connect"
          className="shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold"
          style={{ background: "#0E0E0E", color: "#FFD701" }}
        >
          Connect clients
        </a>
      )}
    </header>
  );
}
