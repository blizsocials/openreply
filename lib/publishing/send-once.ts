/**
 * Nothing goes out twice, and nothing waits for a person when it does not have to.
 *
 * Just before the one call that makes a post public, we write down that we are
 * about to make it. If the answer is then lost (a dropped connection, a
 * release, a full database), the next try sees that note and looks on the
 * platform first. Found: it is recorded. Certainly not there: it is sent.
 * Cannot tell: a person is asked about that one platform, and the others carry on.
 *
 * Notes live beside the finished ids, in externalPostIds, under "~" + key.
 */

export type Ids = Record<string, string>;
export type Note = { at: number; ref: string };
/** An id a person vouched for when we could not read it ourselves. */
export const CONFIRMED = "confirmed";

export const noteKey = (key: string) => `~${key}`;
export const unsureKeys = (ids: Ids | null | undefined) => Object.keys(ids ?? {}).filter((k) => k.startsWith("~")).map((k) => k.slice(1));
function readNote(ids: Ids, key: string): Note | null {
  const raw = ids[noteKey(key)];
  if (!raw) return null;
  const [at, ref = ""] = raw.split("|");
  return { at: Number(at) || 0, ref };
}

/** We cannot tell whether it went out, and only a person looking can. */
export class Unconfirmed extends Error {
  constructor(name: string) { super(`Could not confirm ${name}. The connection dropped while it was being sent, so it may already be there.`); this.name = "Unconfirmed"; }
}

/**
 * True when the platform itself said no, so the post is certainly not there.
 * Network faults, timeouts, server errors and Meta's "unknown error" (1, 2)
 * prove nothing: the post may have been made before the answer was lost.
 */
export function wasRefused(e: unknown): boolean {
  if (!(e instanceof Error) || e instanceof TypeError || e instanceof SyntaxError) return false;
  if (/abort|timeout/i.test(e.name)) return false;
  return !/fetch failed|network|socket|econn|epipe|enotfound|timed? ?out|terminated|aborted|\b5\d\d\b|(?:meta|facebook) -?[12]:|unknown error|unexpected error|internal error|try again|temporar|request failed|cannot read|unavailable/i.test(e.message);
}

export type Send = (beforePublic: (ref?: string) => Promise<void>) => Promise<string>;

export async function sendOnce(o: {
  key: string;
  name: string;
  ids: Ids;
  /** Saves the notes and ids. Must throw if it could not. */
  save: (ids: Ids) => Promise<void>;
  send: Send;
  /** The id if it is there, null if it certainly is not, undefined when it cannot be told. */
  look?: (note: Note) => Promise<string | null | undefined>;
}): Promise<string> {
  const { key, ids } = o;
  if (ids[key]) return ids[key];
  const note = readNote(ids, key);
  if (note) {
    const found = o.look ? await o.look(note).catch(() => undefined) : undefined;
    if (found === undefined) throw new Unconfirmed(o.name);
    if (found) { await finish(found); return found; }
    await drop();
  }
  let id: string;
  try {
    id = await o.send(async (ref = "") => {
      ids[noteKey(key)] = `${Date.now()}|${ref}`;
      try { await o.save(ids); } catch (e) { delete ids[noteKey(key)]; throw e; }
    });
  } catch (e) {
    // A note that cannot be cleared only means we look before the next try.
    if (ids[noteKey(key)] && wasRefused(e)) await drop().catch(() => {});
    throw e;
  }
  await finish(id || CONFIRMED);
  return ids[key];

  async function drop() { const was = ids[noteKey(key)]; delete ids[noteKey(key)]; try { await o.save(ids); } catch (e) { ids[noteKey(key)] = was; throw e; } }
  async function finish(value: string) { const was = ids[noteKey(key)]; ids[key] = value; delete ids[noteKey(key)]; try { await o.save(ids); } catch (e) { delete ids[key]; if (was) ids[noteKey(key)] = was; throw e; } }
}
