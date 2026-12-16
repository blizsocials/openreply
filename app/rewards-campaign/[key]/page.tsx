import { notFound } from "next/navigation";
import RewardsAccess from "@/components/rewards-access";

export const metadata = { title: "Campaign waitlist", robots: { index: false, follow: false }, referrer: "strict-origin" };

export default async function CampaignPage({params}:{params:Promise<{key:string}>}) {
  const {key}=await params;
  if (process.env.REWARDS_ENABLE_WAITLIST !== "true" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) notFound();
  return <RewardsAccess mode="customer" linkKey={key}/>;
}
