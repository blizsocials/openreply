import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortalView } from "@/components/growth/portal-view";
import { portalData } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your Blizsocials portal", robots: { index: false, follow: false } };

export default async function PortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await portalData(token);
  if (!data) notFound();
  return <PortalView token={token} data={JSON.parse(JSON.stringify(data))} />;
}
