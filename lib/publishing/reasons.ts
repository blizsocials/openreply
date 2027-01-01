/** Turns platform error text into a next step a team member can act on. */
export function plainReason(raw: string | null): string {
  const m = (raw ?? "").toLowerCase();
  const unsure = [...(raw ?? "").matchAll(/Could not confirm ([^.]+)\./g)].map((x) => x[1]);
  if (unsure.length) return `The connection dropped while sending to ${unsure.join(" and ")}, so we cannot tell if it went out. Open it and look.${m.replace(/could not confirm [^.]+\.[^.]+\./g, "").trim() ? " Another platform also had a problem." : ""}`;
  if (/190|session has been invalidated|expired|reconnect|no longer connected/.test(m))
    return "The account's login has expired. Reconnect it on the Clients page, then press Retry.";
  if (/rate|limit|too many|50 posts/.test(m)) return "The platform's posting limit was reached. Retry in an hour.";
  if (/aspect|\bratio\b|resolution|duration|format|process the media/.test(m))
    return "The platform rejected the media (size, shape or length). Re-export it and replace it on the post.";
  if (/needs a video/.test(m)) return "This platform needs a video. Add one or untick the platform.";
  if (/missed its time/.test(m)) return "It missed its time while the system was down. Check it is still right, then press Retry now.";
  if (/interrupted/.test(m)) return "Publishing was interrupted. Check the platform to see if it went out, then retry if not.";
  return raw ? raw.slice(0, 200) : "Unknown error.";
}

