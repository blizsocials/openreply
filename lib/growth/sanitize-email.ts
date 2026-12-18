import sanitizeHtml from "sanitize-html";
import type { Block } from "./email-render";

export const maxEmailHtmlLength = 250_000;

export function importEmailHtml(html: string): Extract<Block, { type: "html" }> {
  if (!html.trim() || html.length > maxEmailHtmlLength) throw new Error("Choose an HTML email under 250 KB.");
  const clean = sanitizeHtml(html, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "center", "font"],
    allowedAttributes: {
      "*": ["style", "align", "valign", "width", "height", "bgcolor", "role"],
      a: ["href", "title"],
      img: ["src", "alt", "title"],
      table: ["cellpadding", "cellspacing", "border"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      font: ["face", "size", "color"],
    },
    allowedSchemes: ["https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    allowedStyles: {
      "*": Object.fromEntries([
        "background-color", "border", "border-top", "border-bottom", "border-left", "border-right", "border-color", "border-radius", "border-width", "color", "display",
        "font", "font-family", "font-size", "font-style", "font-weight", "height", "letter-spacing", "line-height",
        "margin", "margin-bottom", "margin-left", "margin-right", "margin-top", "max-width", "min-width",
        "padding", "padding-bottom", "padding-left", "padding-right", "padding-top", "text-align",
        "text-decoration", "vertical-align", "width",
      ].map(property => [property, [/^[\w\s#.,%+"'/-]+$/, /^(?:rgba?|hsla?)\([\d\s.,%]+\)$/i]])),
    },
    transformTags: {
      a: (tagName, attr) => {
        if (attr.href && !/^(https:\/\/|mailto:|tel:)/i.test(attr.href)) delete attr.href;
        return { tagName, attribs: attr };
      },
      img: (tagName, attr) => {
        if (attr.src && !/^https:\/\//i.test(attr.src)) delete attr.src;
        return { tagName, attribs: attr };
      },
    },
  });
  if (!clean.trim()) throw new Error("This HTML file did not contain a supported email design.");
  const text = sanitizeHtml(clean.replace(/<\/(?:p|div|tr|h[1-6])>/gi, "$&\n").replace(/<br[^>]*>/gi, "\n"), { allowedTags: [], allowedAttributes: {} }).trim();
  return { type: "html", html: clean, text };
}
