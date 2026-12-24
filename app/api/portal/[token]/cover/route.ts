import { NextRequest, NextResponse } from "next/server";
import { chooseCover, uploadCover } from "@/lib/growth/portal";

export const dynamic = "force-dynamic";

// Public: the client's portal link is the key.
// POST JSON { postId, assetId } picks one of the offered covers;
// POST image/jpeg to ?postId=… uploads the client's own cover and picks it.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    if ((req.headers.get("content-type") ?? "").startsWith("image/jpeg")) {
      const postId = req.nextUrl.searchParams.get("postId") ?? "";
      const id = await uploadCover(token, postId, Buffer.from(await req.arrayBuffer()));
      return NextResponse.json({ success: true, data: { id, url: `/api/media/${id}` } });
    }
    const b = await req.json().catch(() => ({}));
    await chooseCover(token, String(b.postId ?? ""), String(b.assetId ?? ""));
    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
