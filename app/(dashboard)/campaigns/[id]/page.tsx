import { redirect } from "next/navigation";

/** Old addresses for one automation now open its results, where Edit is one tap away. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/campaigns/results?kind=instagram&id=${(await params).id}`);
}
