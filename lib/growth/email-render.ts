/** Email HTML renderer, safe to use in the browser for live previews. */

export type Block =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "image"; url: string; link?: string; alt?: string }
  | { type: "button"; label: string; url: string }
  | { type: "html"; html: string; text: string }
  | { type: "divider" }
  | { type: "spacer" };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const merge = (s: string, vars: Record<string, string>) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? "");
/** **bold** and [text](https://link) in text blocks; everything else is escaped. */
function inline(s: string, link: (u: string) => string) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${esc(link(u.replace(/&amp;/g, "&")))}" style="color:#0E0E0E;text-decoration:underline">${t}</a>`)
    .replace(/\n/g, "<br>");
}

export function renderEmail(opts: { blocks: Block[]; preheader?: string; fromName: string; vars?: Record<string, string>; link?: (u: string) => string; unsubscribeUrl?: string; pixelUrl?: string; accent?: string }) {
  const link = opts.link ?? ((u: string) => u);
  const vars = opts.vars ?? {};
  const accent = opts.accent ?? "#FFD701";
  const body = opts.blocks.map((b) => {
    switch (b.type) {
      case "heading": return `<tr><td style="padding:8px 32px 4px;font:700 24px/1.3 Arial,sans-serif;color:#0E0E0E">${inline(merge(b.text, vars), link)}</td></tr>`;
      case "text": return `<tr><td style="padding:6px 32px;font:400 16px/1.6 Arial,sans-serif;color:#27272A">${inline(merge(b.text, vars), link)}</td></tr>`;
      case "image": {
        const img = `<img src="${esc(b.url)}" alt="${esc(b.alt ?? "")}" width="536" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:12px">`;
        return `<tr><td style="padding:10px 32px">${b.link ? `<a href="${esc(link(b.link))}">${img}</a>` : img}</td></tr>`;
      }
      case "button": return `<tr><td style="padding:14px 32px"><a href="${esc(link(b.url))}" style="display:inline-block;background:${accent};color:#0E0E0E;font:700 16px Arial,sans-serif;text-decoration:none;padding:14px 26px;border-radius:10px">${esc(merge(b.label, vars))}</a></td></tr>`;
      case "divider": return `<tr><td style="padding:14px 32px"><hr style="border:0;border-top:1px solid #E8E6DF;margin:0"></td></tr>`;
      case "spacer": return `<tr><td style="height:20px"></td></tr>`;
      case "html": return `<tr><td>${b.html.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => esc(vars[key] ?? ""))}</td></tr>`;
    }
  }).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F4F2EC">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(opts.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F2EC"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#FFFFFF;border-radius:16px">
<tr><td style="height:24px"></td></tr>${body}<tr><td style="height:24px"></td></tr></table>
<p style="font:12px/1.6 Arial,sans-serif;color:#71717A;margin:16px 0 0">You are getting this because you signed up to hear from ${esc(opts.fromName)}.${opts.unsubscribeUrl ? ` <a href="${esc(opts.unsubscribeUrl)}" style="color:#71717A">Unsubscribe</a>` : ""}</p>
</td></tr></table>${opts.pixelUrl ? `<img src="${esc(opts.pixelUrl)}" width="1" height="1" alt="" style="display:block;border:0">` : ""}</body></html>`;
  const text = opts.blocks.map((b) => (b.type === "heading" || b.type === "text" || b.type === "html" ? merge(b.text, vars).replace(/\*\*/g, "") : b.type === "button" ? `${merge(b.label, vars)}: ${b.url}` : "")).filter(Boolean).join("\n\n") + (opts.unsubscribeUrl ? `\n\nUnsubscribe: ${opts.unsubscribeUrl}` : "");
  return { html, text };
}

