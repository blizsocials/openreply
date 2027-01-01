import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/client";
import { threadsRecent } from "@/lib/connect/threads";
import { facebookToken } from "@/lib/flows/facebook";
import { withMember } from "@/lib/flows/http";
import { linkedinPosts } from "@/lib/flows/linkedin";
import { recentVideos } from "@/lib/flows/youtube";
import { bad, ok } from "@/lib/growth/http";
import { listFacebookPageAutomationPosts } from "@/lib/meta/facebook-inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** The account's recent posts, so people pick from pictures instead of pasting links. */
export async function GET(req: NextRequest) {
  return withMember(async (c) => {
    const platform = req.nextUrl.searchParams.get("platform") ?? "", id = req.nextUrl.searchParams.get("connectionId") ?? "";
    if (platform === "facebook") return ok(await listFacebookPageAutomationPosts(await facebookToken(c.workspaceId, id)));
    const conn = await prisma.socialConnection.findFirst({ where: { id, workspaceId: c.workspaceId, platform }, select: { id: true } });
    if (!conn) return bad("Choose a connected account first.");
    if (platform === "youtube") return ok(await recentVideos(id));
    if (platform === "linkedin") return ok(await linkedinPosts(c.workspaceId, id, 25));
    if (platform === "threads") return ok((await threadsRecent(id)).map((t) => ({ id: t.id, label: t.text.slice(0, 90) || "Thread", createdAt: t.at, permalink: t.permalink, thumb: t.thumb })));
    return ok([]);
  });
}
