import { NextRequest } from "next/server";
import { getWorkspaceInstagramAccount } from "@/lib/instagram-accounts";
import { getMetaGraphApiVersion } from "@/lib/env";
import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { decodeFacebookLoginToken } from "@/lib/meta/facebook-login";
import { decryptToken } from "@/lib/meta/oauth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Temporary: times a few read-only ways of listing a slow Instagram inbox. Returns counts and timings only. */
export async function GET(req: NextRequest) {
  return withWorkspace(async (ws) => {
    const q = req.nextUrl.searchParams;
    const a = await getWorkspaceInstagramAccount(ws, q.get("account"));
    const fb = a?.accessToken ? decodeFacebookLoginToken(decryptToken(a.accessToken)) : null;
    if (!a || !fb) return bad("Not a Facebook-login account");
    const tries: Record<string, Record<string, string>> = {
      id1: { fields: "id", limit: "1" }, id5: { fields: "id,updated_time", limit: "5" }, plain: {}, people5: { fields: "id,updated_time,participants", limit: "5" },
      last3: { fields: "id,updated_time,messages.limit(1){message,from,created_time}", limit: "3" }, other: { fields: "id,updated_time", limit: "5", folder: "other" }, unread: { fields: "id,updated_time,unread_count", limit: "5" },
    };
    if (q.get("t") === "person") {
      const get = async (path: string, p: Record<string, string>) => { const u = new URL(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${path}`); for (const [n, v] of Object.entries(p)) u.searchParams.set(n, v); const t = Date.now(); const r = await fetch(u, { headers: { Authorization: `Bearer ${fb.t}` }, signal: AbortSignal.timeout(25_000), cache: "no-store" }); return { j: await r.json(), ms: Date.now() - t }; };
      const m = await get(`${fb.ig}/media`, { fields: "comments.limit(10){from,timestamp}", limit: "15" });
      const ids = [...new Set(((m.j.data ?? []) as { comments?: { data?: { from?: { id?: string } }[] } }[]).flatMap((x) => x.comments?.data ?? []).map((c) => c.from?.id).filter((x): x is string => !!x && x !== fb.ig))].slice(0, 8);
      const res = await Promise.all(ids.map(async (id) => get(`${fb.page}/conversations`, { platform: "instagram", user_id: id, fields: "id,updated_time" }).then((x) => ({ ms: x.ms, n: x.j.data?.length, newest: x.j.data?.[0]?.updated_time, error: x.j.error && `${x.j.error.code} ${String(x.j.error.message).slice(0, 80)}` })).catch((e) => ({ error: e instanceof Error ? e.name : "failed" }))));
      return ok({ mediaMs: m.ms, mediaError: m.j.error?.message, people: ids.length, res });
    }
    const which = (q.get("t") ?? "id1").split(",").filter((k) => tries[k]);
    const out = await Promise.all(which.map(async (k) => {
      const url = new URL(`https://graph.facebook.com/${q.get("v") === "old" ? "v21.0" : getMetaGraphApiVersion()}/${fb.page}/conversations`);
      for (const [n, v] of Object.entries({ platform: "instagram", ...tries[k] })) url.searchParams.set(n, v);
      const t = Date.now();
      try {
        const r = await fetch(url, { headers: { Authorization: `Bearer ${fb.t}` }, signal: AbortSignal.timeout(52_000), cache: "no-store" });
        const j = (await r.json()) as { data?: { updated_time?: string }[]; error?: { code?: number; message?: string } };
        return { k, ms: Date.now() - t, status: r.status, n: j.data?.length, newest: j.data?.[0]?.updated_time, error: j.error && `${j.error.code} ${j.error.message?.slice(0, 120)}` };
      } catch (e) { return { k, ms: Date.now() - t, error: e instanceof Error ? e.name : "failed" }; }
    }));
    return ok(out);
  });
}
