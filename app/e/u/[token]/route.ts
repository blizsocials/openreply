import { unsubscribe } from "@/lib/growth/email";

export const dynamic = "force-dynamic";

const page = (body: string) =>
  new Response(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email preferences</title></head><body style="font-family:Arial,sans-serif;background:#F4F2EC;margin:0;display:grid;place-items:center;min-height:100vh"><div style="background:#fff;border-radius:16px;padding:32px;max-width:420px;text-align:center">${body}</div></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return page(`<h2 style="margin:0 0 8px">Stop these emails?</h2><p style="color:#555">Press the button and you will not get any more of these emails.</p><form method="post"><button style="background:#FFD701;border:0;border-radius:10px;padding:12px 22px;font-weight:700;font-size:16px;cursor:pointer">Unsubscribe me</button></form>`);
}

// Also handles Gmail and Apple's one-click "List-Unsubscribe-Post" requests.
export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const done = await unsubscribe(token).catch(() => false);
  return page(done ? `<h2 style="margin:0 0 8px">You are unsubscribed</h2><p style="color:#555">Sorry to see you go. You will not get these emails again.</p>` : `<h2>Link not found</h2><p style="color:#555">This unsubscribe link is not valid any more.</p>`);
}
