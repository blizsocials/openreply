import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { readThreadsSignedRequest } from "@/lib/connect/threads-signed";

export const runtime = "nodejs";

// Threads calls this when someone removes Blizsocials from their Threads settings:
// the saved connection and its token are deleted straight away.
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const data = readThreadsSignedRequest((form?.get("signed_request") as string | null) ?? null);
  if (!data) return NextResponse.json({ success: false }, { status: 400 });
  await prisma.socialConnection.deleteMany({ where: { platform: "threads", externalId: data.user_id } });
  return NextResponse.json({ success: true });
}
