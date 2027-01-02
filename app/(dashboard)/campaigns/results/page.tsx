import { redirect } from "next/navigation";
import Results from "@/components/flows/results";
export default async function Page({ searchParams }: { searchParams: Promise<{ kind?: string; id?: string }> }) {
  const q = await searchParams;
  if (!q.id) redirect("/campaigns");
  return <Results kind={q.kind === "instagram" ? "instagram" : "flow"} id={q.id ?? ""} />;
}
