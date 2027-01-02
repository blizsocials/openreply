/**
 * When many people open pages in the same second, the free database is full
 * for a moment and the answer is "busy". The page asks again by itself, so
 * nobody has to press anything.
 *
 * Reading is always safe to repeat. Saving is repeated only when the server
 * says it had not started, so nothing is ever saved or sent twice.
 */
const WAITS = [600, 1400, 2800];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function mayAskAgain(method: string, url: string, r: { status: number; headers: { get(n: string): string | null } }): boolean {
  if (!/^\/api\//.test(url)) return false;
  const busy = r.headers.get("x-busy"), reading = method === "GET";
  if (busy) return reading || busy === "not-started";
  // A page that fell over before it could answer in our own words.
  return reading && r.status >= 500 && !/json/i.test(r.headers.get("content-type") ?? "");
}

export function askingAgain(real: typeof fetch, origin: string, waits = WAITS): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
    // A Request object or a stream can only be read once, so those go straight through.
    if (url === null || (typeof ReadableStream !== "undefined" && init?.body instanceof ReadableStream)) return real(input, init);
    const path = url.startsWith(origin) ? url.slice(origin.length) : url, method = (init?.method ?? "GET").toUpperCase();
    for (let i = 0; ; i++) {
      const r = await real(input, init);
      if (i >= waits.length || init?.signal?.aborted || !mayAskAgain(method, path, r)) return r;
      await wait(waits[i] + Math.random() * waits[i] * 0.5);
    }
  };
}
