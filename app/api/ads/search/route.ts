import { NextRequest } from "next/server";
import { ok, withWorkspace } from "@/lib/growth/http";
import { leadForms, searchPlaces } from "@/lib/meta/create-ad";
import { searchInterests } from "@/lib/meta/promote";

export const dynamic = "force-dynamic";
/** Looks things up on Meta while building an ad: places, interests and lead forms. */
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const q = req.nextUrl.searchParams.get("q") ?? "", kind = req.nextUrl.searchParams.get("kind");
    if (kind === "forms") return ok(await leadForms(ws, q));
    if (q.trim().length < 2) return ok([]);
    return ok(kind === "place" ? await searchPlaces(ws, q) : await searchInterests(ws, q));
  });
}
