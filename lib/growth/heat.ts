/** A lead's rating as Contacts keeps it: "hot lead", "warm lead" or "cold lead", never two at once. */
export function heatTags(tags: string[], heat: string | null): string[] {
  const rest = tags.filter((t) => !/^(hot|warm|cold) lead$/.test(t));
  return heat ? [...rest, `${heat.toLowerCase()} lead`] : rest;
}
