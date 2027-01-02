"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Blizsocials Automations: the map of the app. Related pages live under one
 * menu item and are switched with tabs at the top of the page, so the menu
 * stays short and each job has one home. The sidebar and the tabs both read
 * this list, so they never disagree.
 */

export type Section = { label: string; icon: string; tabs: Array<{ href: string; label: string }>; staffOnly?: "rewards" };

export const SECTION_GROUPS: Array<{ title: string; sections: Section[] }> = [
  {
    title: "Work",
    sections: [
      { label: "Results", icon: "results", tabs: [{ href: "/dashboard", label: "Automation results" }, { href: "/overview", label: "Account growth" }, { href: "/reports", label: "Client reports" }] },
      { label: "Schedule", icon: "schedule", tabs: [{ href: "/schedule", label: "Schedule" }] },
      { label: "Inbox", icon: "inbox", tabs: [{ href: "/inbox", label: "Instagram and Facebook" }, { href: "/whatsapp", label: "WhatsApp" }, { href: "/social-inbox", label: "LinkedIn and Telegram" }] },
      { label: "Automations", icon: "automations", tabs: [{ href: "/campaigns", label: "Automations" }, { href: "/mercy", label: "Mercy, the DM sales agent" }, { href: "/logs", label: "Messages sent" }] },
      { label: "Ads", icon: "ads", tabs: [{ href: "/ads", label: "Ads" }] },
    ],
  },
  {
    title: "Grow",
    sections: [
      { label: "Content studio", icon: "production", tabs: [{ href: "/growth-studio", label: "Plans" }, { href: "/campaign-ideas", label: "Campaigns" }, { href: "/production", label: "Hooks and scripts" }] },
      { label: "Audience", icon: "contacts", tabs: [{ href: "/contacts", label: "Contacts" }, { href: "/email", label: "Email" }] },
      { label: "Rewards", icon: "rewards", tabs: [{ href: "/rewards", label: "Rewards" }], staffOnly: "rewards" },
      { label: "Competitor watch", icon: "competitors", tabs: [{ href: "/competitors", label: "Competitor watch" }] },
      { label: "AI assistant", icon: "assistant", tabs: [{ href: "/assistant", label: "AI assistant" }] },
    ],
  },
  {
    title: "Manage",
    sections: [
      { label: "Clients", icon: "clients", tabs: [{ href: "/clients", label: "Clients" }, { href: "/portal", label: "What clients said" }] },
      { label: "Settings", icon: "settings", tabs: [{ href: "/settings", label: "Settings" }, { href: "/diagnostics", label: "Diagnostics" }] },
    ],
  },
];

const matches = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** The section a page belongs to. Automations' sub-pages (/automations/new) count as Automations. */
export function sectionOf(pathname: string): Section | null {
  for (const g of SECTION_GROUPS) for (const s of g.sections) if (s.tabs.some((t) => matches(pathname, t.href))) return s;
  if (pathname.startsWith("/automations")) return SECTION_GROUPS[0].sections[3];
  return null;
}

/** Tabs across the top of a page whose section has more than one page. */
export function SectionTabs() {
  const pathname = usePathname();
  const section = sectionOf(pathname), bar = useRef<HTMLElement>(null);
  // On a phone the open page's tab can sit past the edge. Bring it into view without moving the page.
  useEffect(() => { const nav = bar.current, on = nav?.querySelector<HTMLElement>("[aria-current=page]"); if (nav && on) nav.scrollLeft = Math.max(0, on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2); }, [pathname]);
  // Clients carries its own two-page switch beside its title.
  if (!section || section.tabs.length < 2 || section.icon === "clients") return null;
  return (
    <nav ref={bar} aria-label={`${section.label} pages`} className="-mx-4 mb-5 relative overflow-x-auto px-4 [scrollbar-width:none] print:hidden lg:mx-0 lg:px-0">
      <ul className="flex min-w-max gap-1 border-b border-border">
        {section.tabs.map((tab) => {
          const active = matches(pathname, tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-4 text-[13.5px] font-semibold transition ${active ? "border-[#0E0E0E] text-foreground" : "border-transparent text-muted hover:text-foreground"}`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
