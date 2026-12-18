import { notFound } from "next/navigation";
import AmbassadorPage from "@/components/rewards-ambassador";

export const metadata = { title: "My ambassador page", robots: { index: false, follow: false }, referrer: "strict-origin" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (process.env.REWARDS_ENABLE_WAITLIST !== "true" || !/^[A-Za-z0-9_-]{6,16}$/.test(code)) notFound();
  return <AmbassadorPage code={code} />;
}
