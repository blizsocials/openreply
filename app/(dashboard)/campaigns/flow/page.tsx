import FlowBuilder from "@/components/flows/flow-builder";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <FlowBuilder platform={q.platform} id={q.id} starter={q.starter} goal={q.goal} moment={q.moment} />;
}
