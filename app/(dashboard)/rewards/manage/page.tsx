import { notFound } from "next/navigation";
import { RewardsStudio } from "@/components/rewards/studio";

export default function RewardsPage() {
  if (process.env.REWARDS_ENABLE_WAITLIST !== "true") notFound();
  return <RewardsStudio />;
}
