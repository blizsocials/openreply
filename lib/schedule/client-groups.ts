import type { Account, Channel } from "@/components/schedule/types";

export type ClientGroup = { key: string; label: string; account: Account | null; channels: Channel[] };
export type ClientLink = { clientName: string; instagramAccountId: string | null };

const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function clearNameMatch(left: string, right: string): boolean {
  if (left.length < 5 || right.length < 5) return false;
  if (left === right || left.startsWith(right) || right.startsWith(left)) return true;
  let shared = 0;
  while (shared < Math.min(left.length, right.length) && left[shared] === right[shared]) shared++;
  return shared >= 8 && shared / Math.min(left.length, right.length) >= 0.6;
}

/** One client in Schedule, regardless of how many social accounts they connected. */
export function groupScheduleClients(accounts: Account[], channels: Channel[], links: ClientLink[] = []): ClientGroup[] {
  const groups: ClientGroup[] = accounts.map((account) => ({ key: account.id, label: `@${account.username}`, account, channels: [] }));
  const accountGroups = [...groups];
  const byAccount = new Map(groups.map((group) => [group.key, group]));
  // A name can occur on more than one client. Never use the last matching
  // record as an implicit assignment when the name is ambiguous.
  const byName = new Map<string, ClientGroup | null>();
  const rememberName = (name: string, group: ClientGroup) => {
    if (!name) return;
    const previous = byName.get(name);
    byName.set(name, previous && previous !== group ? null : previous === null ? null : group);
  };

  for (const link of links) {
    const group = link.instagramAccountId ? byAccount.get(link.instagramAccountId) : null;
    if (group && normalized(link.clientName)) {
      rememberName(normalized(link.clientName), group);
      if (group.label.startsWith("@")) group.label = link.clientName.trim();
    }
  }
  for (const group of groups) {
    rememberName(normalized(group.account!.username), group);
    const display = normalized(group.account!.name ?? "");
    if (display) rememberName(display, group);
  }

  for (const channel of channels) {
    // An ad account is not a client.
    if (channel.platform === "meta_ads") continue;
    const name = channel.clientName?.trim() || channel.name?.trim() || "Unassigned";
    const key = name === "Unassigned" ? "" : normalized(name);
    let group = channel.instagramAccountId ? byAccount.get(channel.instagramAccountId) : undefined;
    group ??= byName.get(key) ?? undefined;
    // Older connections did not always retain the Instagram link. Match only a
    // single clear handle prefix; staff can explicitly assign all other cases.
    if (!group && key.length >= 5) {
      const matches = accountGroups.filter((candidate) => {
        const handle = normalized(candidate.account!.username);
        const display = normalized(candidate.account!.name ?? "");
        return clearNameMatch(handle, key) || clearNameMatch(display, key);
      });
      if (matches.length === 1) group = matches[0];
    }
    if (!group) {
      group = { key: `conn:${key || channel.id}`, label: name, account: null, channels: [] };
      groups.push(group);
    }
    group.channels.push(channel);
    // X and TikTok give a handle, not the business name.
    if (group.account && group.label.startsWith("@") && name !== "Unassigned" && channel.platform !== "x" && channel.platform !== "tiktok") group.label = name;
    if (key) rememberName(key, group);
  }
  return groups;
}

/** Enforce the same client boundary in the API that the composer shows. */
export function selectionBelongsToClient(groups: ClientGroup[], instagramAccountId: string | null, connectionIds: string[]): boolean {
  if (!connectionIds.length) return true;
  const selected = new Set(connectionIds);
  const matches = groups.filter((group) => group.channels.some((channel) => selected.has(channel.id)));
  return matches.length === 1
    && matches[0].channels.filter((channel) => selected.has(channel.id)).length === selected.size
    && (!instagramAccountId || matches[0].account?.id === instagramAccountId);
}
