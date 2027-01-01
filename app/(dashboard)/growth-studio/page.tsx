"use client";

/** Content studio: every client's month, then one client's month from idea to live. */

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Everyone } from "@/components/studio/everyone";
import { Month, type StudioTab } from "@/components/studio/month";
import { addMonths, lagosToday } from "@/lib/studio/types";

/** Late in the month, the next one is what matters. */
const usual = () => { const t = lagosToday(); return Number(t.slice(8)) >= 24 ? addMonths(t.slice(0, 7), 1) : t.slice(0, 7); };

function Studio() {
  const q = useSearchParams(), id = q.get("client") ?? "", month = q.get("month") ?? usual(), t = q.get("tab"), tab: StudioTab = t === "brand" || t === "worked" ? t : "month";
  const go = (next: { client?: string; month?: string; tab?: string }) => {
    const p = new URLSearchParams(Object.entries({ client: id, month, tab, ...next }).filter(([k, v]) => v && !(k === "tab" && v === "month"))), to = `/growth-studio?${p}`;
    if (next.client !== undefined) window.history.pushState(null, "", to); else window.history.replaceState(null, "", to);
    if (next.client !== undefined) document.querySelector("main")?.scrollTo(0, 0);
  };
  // The client chosen here is the one the other studio pages open with.
  useEffect(() => { if (id) try { window.localStorage.setItem("bliz.studio", id); } catch { /* not remembered */ } }, [id]);
  return id ? <Month key={id} id={id} month={month} tab={tab} onMonth={(m) => go({ month: m })} onTab={(x) => go({ tab: x })} onBack={() => go({ client: "", tab: "" })} /> : <Everyone month={month} onMonth={(m) => go({ month: m })} onOpen={(c, x) => go({ client: c, tab: x ?? "" })} />;
}
export default function Page() { return <Suspense><Studio /></Suspense>; }
