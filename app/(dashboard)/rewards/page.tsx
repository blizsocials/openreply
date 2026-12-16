import { notFound } from "next/navigation";
import RewardsAccess from "@/components/rewards-access";

export default function RewardsPage() {
  if (process.env.REWARDS_ENABLE_WAITLIST !== "true") notFound();
  return <RewardsAccess mode="staff" />;
}
