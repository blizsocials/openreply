import AdBuilder from "@/components/ads/ad-builder";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <AdBuilder network={q.network} id={q.id} idea={q.idea?.slice(0, 400)} like={q.like?.slice(0, 200)} />;
}
