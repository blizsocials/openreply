import { bad, ok, withWorkspace } from "@/lib/growth/http";
import { importEmailHtml, maxEmailHtmlLength } from "@/lib/growth/sanitize-email";

export async function POST(request: Request) {
  return withWorkspace(async () => {
    if (Number(request.headers.get("content-length")) > maxEmailHtmlLength * 4) return bad("Choose an HTML email under 250 KB.");
    try {
      return ok(importEmailHtml(await request.text()));
    } catch (error) {
      return bad(error instanceof Error ? error.message : "Could not import the email HTML.");
    }
  });
}
