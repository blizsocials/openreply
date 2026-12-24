"use client";

import { useCallback, useEffect, useState } from "react";
import Sidebar from "@/components/sidebar";
import TopBar from "@/components/top-bar";
import MobileTabBar from "@/components/mobile-tab-bar";
import { SectionTabs } from "@/components/sections";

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

  return (
    // h-dvh, not h-screen: on mobile browsers the URL bar eats into 100vh, which
    // would push the composer and pagination controls below the fold.
    <div className="bliz-shell relative flex h-dvh overflow-hidden bg-background">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        workspaceName={workspaceName}
        showRewards={showRewards}
        collapsed={collapsed}
        onToggleCollapsed={toggleRail}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          onMenuClick={() => setSidebarOpen(true)}
          instagramUsername={instagramUsername}
          instagramAccountCount={instagramAccountCount}
        />

        {/* overflow-x-hidden: enabling vertical scrolling makes the browser
            allow horizontal scrolling too, which lets a wide child drag the
            whole page sideways on a phone. */}
        <main className="relative flex-1 overflow-y-auto overflow-x-hidden">
          <div className={`mx-auto px-4 pb-24 pt-5 sm:pt-6 lg:px-8 lg:pb-8 ${collapsed ? "max-w-[1560px]" : "max-w-7xl"}`}>
            <SectionTabs />
            {children}
          </div>
        </main>
      </div>
      <MobileTabBar onMore={() => setSidebarOpen(true)} />
    </div>
  );
}
