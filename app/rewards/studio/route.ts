import { brotliDecompressSync } from "node:zlib";
import { compressedStudio } from "./staff-bundle";
import { createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const source = "https://rewards-pilot-preview.blizsocials-frontend-test.pages.dev/";
const approvedSha256 = "6a2745e4d1d24c25392dafeadd154dd2ecc084a90424dc8177d3fb3eb814782f";
const staffScript = brotliDecompressSync(Buffer.from(compressedStudio, "base64")).toString("utf8").replace(/<\/script/gi, "<\\/script");
let approvedBytes: Promise<Uint8Array> | undefined;

function loadApprovedDesign() {
  if (!approvedBytes) {
    approvedBytes = (async () => {
      const page = await fetch(source, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) });
      if (!page.ok) throw new Error("Rewards design could not be loaded.");
      const bytes = new Uint8Array(await page.arrayBuffer());
      if (createHash("sha256").update(bytes).digest("hex") !== approvedSha256)
        throw new Error("Rewards design does not match the approved preview.");
      return bytes;
    })().catch(error => { approvedBytes = undefined; throw error; });
  }
  return approvedBytes;
}

const headers = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(request: Request) {
  if (process.env.REWARDS_STAFF_TRIAL !== "true" || process.env.REWARDS_ENABLE_WAITLIST !== "true")
    return new Response("Rewards Studio is unavailable.", { status: 404, headers });
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    const login = new URL("/login",request.url);
    login.searchParams.set("callbackUrl","/rewards/studio");
    return new Response(null,{status:303,headers:{...headers,Location:login.href}});
  }
  if (user.email?.toLowerCase() !== "blizsocials@gmail.com")
    return new Response("Rewards staff access required.", { status: 403, headers });
  const [owner] = await prisma.$queryRaw<{ allowed:boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM public."Workspace" w JOIN public."WorkspaceMember" m
      ON m."workspaceId"=w.id AND m."userId"=w."ownerId"
      WHERE m."userId"=${user.id} AND m.role='OWNER'
    ) AS allowed
  `;
  if (!owner?.allowed)
    return new Response("Rewards staff access required.", { status: 403, headers });
  try {
    const bytes = await loadApprovedDesign();
    const html = new TextDecoder().decode(bytes);
    const scriptStart = html.indexOf("<script>");
    if (scriptStart < 0 || !html.endsWith("</script></body></html>"))
      throw new Error("Approved Rewards shell has an unexpected format.");
    const shell = html.slice(0, scriptStart)
      .replace("connect-src 'none'", "connect-src 'self'")
      .replace("img-src data: blob:", "img-src 'self' data: blob:");
    return new Response(shell + "<script>" + staffScript + "</script></body></html>",{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
  } catch {
    return new Response("The approved Rewards design is temporarily unavailable.", { status: 503, headers });
  }
}
