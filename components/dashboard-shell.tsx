"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/sidebar";
import TopBar from "@/components/top-bar";
import MobileTabBar from "@/components/mobile-tab-bar";
import { SectionTabs } from "@/components/sections";
import { askingAgain } from "@/lib/ask-again";

// Once for each tab, before any page asks for anything.
if (typeof window !== "undefined" && !(window as { blizAsks?: boolean }).blizAsks) {
  (window as { blizAsks?: boolean }).blizAsks = true;
  window.fetch = askingAgain(window.fetch.bind(window), window.location.origin);
}

interface DashboardShellProps {
  children: React.ReactNode;
  workspaceName: string;
  showRewards?: boolean;
  instagramUsername: string | null;
  instagramAccountCount: number;
}

export default function DashboardShell({
  children,
  workspaceName,
  showRewards = false,
  instagramUsername,
  instagramAccountCount,
}: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Computers: the sidebar can fold into an icon rail to give pages more room.
  // Each person's choice is remembered on their own browser.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem("bliz.rail") === "1") void Promise.resolve().then(() => setCollapsed(true));
    } catch {
      // Storage blocked: start expanded.
    }
  }, []);
  const toggleRail = useCallback(() => {
    setCollapsed((c) => {
      try { window.localStorage.setItem("bliz.rail", c ? "0" : "1"); } catch { /* not remembered */ }
      return !c;
    });
  }, []);

  const path = usePathname();
  // Builders use the whole screen. Automations and Ads pages are wide, on grey.
  const builder = /^\/campaigns\/(new|flow|review|[^/]+\/edit)$/.test(path) || path === "/ads/new";
  const wide = /^\/(campaigns|ads|clients|portal|schedule|growth-studio|campaign-ideas|production|competitors|assistant|contacts|email|mercy|rewards|diagnostics|logs|settings)(\/|$)/.test(path);

  // The inboxes are full-height, like a messaging app.
  const full = /^\/(inbox|whatsapp|social-inbox)$/.test(path);

  return (
    // h-dvh, not h-screen: on mobile browsers the URL bar eats into 100vh, which
    // would push the composer and pagination controls below the fold.
    <div className="bliz-shell relative flex h-dvh overflow-hidden bg-background">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        workspaceName={workspaceName}
        showRewards={showRewards}
        collapsed={collapsed || builder}
        onToggleCollapsed={toggleRail}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!builder && <div className={full ? "ib-bar lg:hidden" : wide ? "lg:hidden" : undefined}><TopBar
          onMenuClick={() => setSidebarOpen(true)}
          instagramUsername={instagramUsername}
          instagramAccountCount={instagramAccountCount}
        /></div>}

        {/* overflow-x-hidden: enabling vertical scrolling makes the browser
            allow horizontal scrolling too, which lets a wide child drag the
            whole page sideways on a phone. */}
        <main className={`relative flex-1 overflow-y-auto overflow-x-hidden${builder ? " min-[960px]:overflow-hidden" : full ? " !overflow-hidden" : ""}`} style={wide ? { background: "#F6F6F6" } : undefined}>
          {builder || full ? children : (
            <div className={`mx-auto px-4 pb-24 pt-5 sm:pt-6 lg:px-8 lg:pb-8 ${wide ? "max-w-[1720px]" : collapsed ? "max-w-[1560px]" : "max-w-7xl"}`}>
              <SectionTabs />
              {children}
            </div>
          )}
        </main>
      </div>
      {!builder && <MobileTabBar onMore={() => setSidebarOpen(true)} />}
    </div>
  );
}
