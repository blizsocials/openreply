import { decryptToken } from "@/lib/meta/oauth";

export type LinkedinPending = {
  w: string;
  l: string | null;
  clientName: string;
  instagramAccountId: string | null;
  t: { access_token: string; refresh_token: string | null; expires_in: number };
  pages: { id: string; name: string; vanity: string | null }[];
  exp: number;
};

/** The LinkedIn Pages waiting for the person to choose, from the short-lived cookie. */
export function readLinkedinPending(cookie: string | undefined): LinkedinPending | null {
  if (!cookie) return null;
  try {
    const p = JSON.parse(decryptToken(cookie)) as LinkedinPending;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}
