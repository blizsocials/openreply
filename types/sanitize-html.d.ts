declare module "sanitize-html" {
  type Transform = (tagName: string, attribs: Record<string, string>) => {
    tagName: string;
    attribs: Record<string, string>;
  };

  type Options = {
    allowedTags?: string[];
    allowedAttributes?: Record<string, string[]>;
    allowedSchemes?: string[];
    allowedSchemesByTag?: Record<string, string[]>;
    allowProtocolRelative?: boolean;
    allowedStyles?: Record<string, Record<string, RegExp[]>>;
    transformTags?: Record<string, Transform>;
  };

  const sanitizeHtml: {
    (html: string, options?: Options): string;
    defaults: { allowedTags: string[] };
  };
  export default sanitizeHtml;
}
