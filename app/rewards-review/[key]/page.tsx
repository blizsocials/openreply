import { notFound } from "next/navigation";
import RewardsAccess from "@/components/rewards-access";

export const metadata = { title: "Private campaign review", robots: { index: false, follow: false }, referrer: "same-origin" };

export default async function ReviewPage({params}:{params:Promise<{key:string}>}) {
  const {key}=await params;
  if (process.env.REWARDS_ENABLE_WAITLIST !== "true" || !/^[\w-]{43}$/.test(key)) notFound();
  return <RewardsAccess mode="review" linkKey={key}/>;
}

