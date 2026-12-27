/**
 * Blizsocials video delivery (Cloudflare Worker, free plan).
 *
 * Instagram and Facebook collect a post's video here, so the bytes never pass
 * through Vercel. Each address holds a sealed ticket made by the tool: which
 * Drive file, a short-lived Google pass, and when it ends. Only this Worker
 * and the tool can open a ticket, and it stops working within the hour.
 *
 * Settings: one secret, DELIVERY_KEY (Automations, Settings, Video storage).
 */

const unbase64 = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function openTicket(ticket, keyHex) {
  const raw = unbase64(ticket);
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(keyHex.trim().match(/../g), (h) => parseInt(h, 16)), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, key, raw.slice(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

const worker = {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed", { status: 405 });
    const match = new URL(request.url).pathname.match(/^\/v\/([A-Za-z0-9_-]+)\.mp4$/);
    if (!match) return new Response("Not found", { status: 404 });
    let ticket;
    try {
      ticket = await openTicket(match[1], env.DELIVERY_KEY);
    } catch {
      return new Response("Not found", { status: 404 });
    }
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(ticket.f) || Date.now() > ticket.x) return new Response("Expired", { status: 410 });

    const range = request.method === "HEAD" ? "bytes=0-0" : request.headers.get("range");
    const source = await fetch(`https://www.googleapis.com/drive/v3/files/${ticket.f}?alt=media`, {
      headers: { Authorization: `Bearer ${ticket.t}`, ...(range ? { Range: range } : {}) },
    });
    if (!source.ok) return new Response("Not available", { status: source.status === 416 ? 416 : 502 });

    const headers = new Headers({ "Accept-Ranges": "bytes", "Cache-Control": "private, no-store" });
    headers.set("Content-Type", source.headers.get("content-type") ?? "video/mp4");
    if (request.method === "HEAD") {
      const total = source.headers.get("content-range")?.split("/")[1];
      if (total) headers.set("Content-Length", total);
      await source.body?.cancel();
      return new Response(null, { headers });
    }
    for (const name of ["content-length", "content-range"]) {
      const value = source.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(source.body, { status: source.status, headers });
  },
};

export default worker;
