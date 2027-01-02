import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { readConnectState } from "@/lib/connect/state";
import { googleTokenRequest } from "@/lib/connect/youtube";
import { listGoogleBusinessLocations } from "@/lib/connect/google-business";
import { getBaseUrl } from "@/lib/env";
import { encryptToken } from "@/lib/meta/oauth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const base = getBaseUrl();
  const state = readConnectState(request.nextUrl.searchParams.get("state"));
  const back = (value: string) => NextResponse.redirect(state?.l ? `${base}/connect/${state.l}?google_business=${value}` : `${base}/clients?google_business=${value}`);
  if (!state) return NextResponse.redirect(`${base}/clients?google_business=invalid`);
  if (request.nextUrl.searchParams.get("error")) return back("denied");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return back("invalid");
  try {
    let clientName = "";
    let instagramAccountId: string | null = null;
    if (state.l) {
      const link = await prisma.connectLink.findUnique({ where: { token: state.l } });
      if (!link || link.workspaceId !== state.w || link.expiresAt < new Date()) return back("invalid");
      clientName = link.clientName;
      instagramAccountId = link.instagramAccountId;
    }
    const tokens = await googleTokenRequest({ code, redirect_uri: `${base}/api/connect/google-business/callback`, grant_type: "authorization_code" });
    const locations = await listGoogleBusinessLocations(tokens.access_token);
    if (!locations.length) return back("no_locations");
    // One Google account often manages several businesses. They are only given to
    // the client whose link this was when there is exactly one; the rest wait on
    // Clients, under "Whose are these?", for a person to say.
    const sure = locations.length === 1;
    for (const location of locations) {
      const data = {
        name: location.title,
        accessToken: encryptToken(tokens.access_token),
        expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
        ...(tokens.refresh_token ? { refreshToken: encryptToken(tokens.refresh_token) } : {}),
        ...(sure && clientName ? { clientName } : {}),
        ...(sure && instagramAccountId ? { instagramAccountId } : {}),
      };
      await prisma.socialConnection.upsert({
        where: { workspaceId_platform_externalId: { workspaceId: state.w, platform: "google_business", externalId: location.resource } },
        update: data,
        create: { ...data, workspaceId: state.w, platform: "google_business", externalId: location.resource, clientName: (sure && clientName) || location.title },
      });
    }
    return back("connected");
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    console.error("[Google Business Profile connect]", detail);
    return back(`failed&reason=${encodeURIComponent(detail.slice(0, 150))}`);
  }
}
