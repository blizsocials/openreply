import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/env";
import { readThreadsSignedRequest } from "@/lib/connect/threads-signed";

export const runtime = "nodejs";

// Threads calls this when someone asks for their data to be deleted. Blizsocials
// keeps only the connection (name, handle, picture and token), which is deleted now.
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const data = readThreadsSignedRequest((form?.get("signed_request") as string | null) ?? null);
  if (!data) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  await prisma.socialConnection.deleteMany({ where: { platform: "threads", externalId: data.user_id } });
  const code = `threads-${randomBytes(6).toString("hex")}`;
  return NextResponse.json({ url: `${getBaseUrl()}/data-deletion?code=${code}`, confirmation_code: code });
}
