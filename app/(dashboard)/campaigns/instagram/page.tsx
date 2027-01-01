import Link from "next/link";
import InstagramAutomations from "@/components/instagram-automations";

/** The detailed Instagram list: reel previews, copyable links and click counts. */
export default function Page() {
  return <div><Link href="/campaigns" className="mb-4 inline-block font-semibold underline underline-offset-4">Back to all automations</Link><InstagramAutomations /></div>;
}
