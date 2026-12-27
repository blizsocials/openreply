import { NextRequest } from "next/server";
import { driveFile, openDriveFile } from "@/lib/connect/gdrive";
import { validVideoSignature } from "@/lib/schedule/drive-link";

export const runtime = "nodejs";
export const maxDuration = 60;

type Params = { params: Promise<{ connection: string; file: string; sig: string }> };

async function allowed({ params }: Params) {
  const { connection, file, sig } = await params;
  return validVideoSignature(connection, file, sig.replace(/\.mp4$/, "")) ? { connection, file } : null;
}

// Public but signed: Instagram and Facebook collect a post's video here. The
// file stays private in Google Drive and is passed through as it is read.
export async function GET(request: NextRequest, context: Params) {
  const v = await allowed(context);
  if (!v) return new Response("Not found", { status: 404 });
  const source = await openDriveFile(v.connection, v.file, request.headers.get("range")).catch(() => null);
  if (!source?.ok || !source.body) return new Response("Not found", { status: source?.status === 416 ? 416 : source?.status === 404 ? 404 : 502 });
  const headers = new Headers({ "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" });
  for (const h of ["content-type", "content-length", "content-range"]) {
    const value = source.headers.get(h);
    if (value) headers.set(h, value);
  }
  return new Response(source.body, { status: source.status, headers });
}

export async function HEAD(_request: NextRequest, context: Params) {
  const v = await allowed(context);
  const file = v ? await driveFile(v.connection, v.file).catch(() => null) : null;
  if (!file) return new Response(null, { status: 404 });
  return new Response(null, { headers: { "Accept-Ranges": "bytes", "Content-Type": file.mimeType, "Content-Length": String(file.size) } });
}
