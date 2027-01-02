"use client";

import LanguageSwitcher from "@/components/language-switcher";
import { useI18n } from "@/lib/i18n/provider";
import { Suspense, useEffect, useState } from "react";
import type { AccountOption } from "@/components/account-select";
import { VideoStorage } from "@/components/video-storage";
import { Btn, field, Window } from "@/components/studio/kit";
import { InstagramConnectNotice } from "@/components/instagram-connect-notice";

interface SettingsData {
  workspace: {
    name: string;
    dmsSentThisPeriod: number;
  };
  instagramAccount: {
    id: string;
    username: string;
    instagramId: string;
    tokenExpiresAt: string | null;
    webhookSubscribed: boolean;
  } | null;
  instagramAccounts: Array<
    AccountOption & {
      provider?: "META" | "ZERNIO";
      tokenExpiresAt: string | null;
      webhookSubscribed: boolean;
    }
  >;
}

interface WorkspaceMembersData {
  currentUserRole: "OWNER" | "ADMIN" | "MEMBER";
  members: Array<{
    id: string;
    role: "OWNER" | "ADMIN" | "MEMBER";
    createdAt: string;
    user: {
      id: string;
      email: string | null;
      name: string | null;
    };
  }>;
  invitations: Array<{
    id: string;
    email: string;
    role: "OWNER" | "ADMIN" | "MEMBER";
    inviteUrl: string;
    expiresAt: string;
  }>;
}

export default function SettingsPage() {
  const { t, label, locale } = useI18n();
  const [data, setData] = useState<SettingsData | null>(null);
  const [membersData, setMembersData] = useState<WorkspaceMembersData | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"ADMIN" | "MEMBER">("MEMBER");
  const [leaving, setLeaving] = useState<{ id: string; username: string } | null>(null), [copied, setCopied] = useState("");
  const [memberError, setMemberError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/dashboard/stats").then((res) => res.json()),
      fetch("/api/workspace/members").then((res) => res.json()),
    ])
      .then(([statsPayload, membersPayload]) => {
        if (statsPayload.success) setData(statsPayload.data);
        if (membersPayload.success) setMembersData(membersPayload.data);
      })
      .finally(() => setLoading(false));
  }, []);

  async function refreshMembers() {
    const res = await fetch("/api/workspace/members");
    const payload = await res.json();
    if (payload.success) setMembersData(payload.data);
  }

  async function disconnectInstagram(instagramAccountId: string) {
    setBusy(`disconnect:${instagramAccountId}`);
    await fetch("/api/instagram/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instagramAccountId }),
    });
    window.location.reload();
  }

  async function inviteMember(event: React.FormEvent) {
    event.preventDefault();
    setMemberError(null);
    setBusy("invite");
    const res = await fetch("/api/workspace/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
    });
    const payload = await res.json();
    if (payload.success) {
      setMembersData(payload.data);
      setInviteEmail("");
    } else {
      setMemberError(payload.error ?? t("Could not invite member"));
    }
    setBusy(null);
  }

  async function removeInvitation(invitationId: string) {
    setBusy(`invite:${invitationId}`);
    await fetch("/api/workspace/members", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invitationId }),
    });
    await refreshMembers();
    setBusy(null);
  }

  if (loading) return <div className="mx-auto grid w-full max-w-[820px] gap-5" aria-label="Loading"><div className="h-[220px] animate-pulse rounded-[20px] bg-white" /><div className="h-[320px] animate-pulse rounded-[20px] bg-white" /></div>;

  const accounts = data?.instagramAccounts ?? [], canManageMembers = membersData?.currentUserRole === "OWNER" || membersData?.currentUserRole === "ADMIN";
  const day = (d: string) => new Date(d).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  const card = "rounded-[20px] border border-[#E6E6E6] bg-white p-5 sm:p-7", h2 = "text-[19px] font-semibold tracking-[-.015em]";
  const ROLE: Record<string, string> = { OWNER: "Owner", ADMIN: "Can manage", MEMBER: "Team member" };

  return <div className="mx-auto grid w-full max-w-[820px] grid-cols-[minmax(0,1fr)] gap-5">
    <h1 className="text-[28px] font-semibold tracking-[-.03em]">Settings</h1>
    {/* Says what came of a sign-in. useSearchParams needs its own boundary to build. */}
    <Suspense fallback={null}><InstagramConnectNotice /></Suspense>

    <section className={card}><h2 className={h2}>{t("Team")}</h2>
      <ul className="mt-3 divide-y divide-[#EEE]">{membersData?.members.map((m) => <li key={m.id} className="flex items-center gap-4 py-3"><span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0E0E0E] text-[14px] font-semibold text-[#FFD701]">{(m.user.name ?? m.user.email ?? "?").slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1"><b className="block truncate text-[15.5px] font-semibold">{m.user.name ?? m.user.email ?? t("Unknown member")}</b>{m.user.name && <span className="block truncate text-[14px] text-[#666]">{m.user.email}</span>}</span><span className="text-[14px] text-[#555]">{ROLE[m.role] ?? label(m.role)}</span></li>)}</ul>
      {!!membersData?.invitations.length && <><h3 className="mt-5 text-[15px] font-semibold">Invited, not joined yet</h3><ul className="mt-1 divide-y divide-[#EEE]">{membersData.invitations.map((v) => <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><span className="min-w-0 flex-1 basis-[200px]"><b className="block truncate text-[15px] font-medium">{v.email}</b><span className="text-[14px] text-[#666]">{ROLE[v.role] ?? label(v.role)}, until {day(v.expiresAt)}</span></span><Btn onClick={() => void navigator.clipboard?.writeText(v.inviteUrl).then(() => setCopied(v.id))}>{copied === v.id ? "Copied" : "Copy their link"}</Btn><Btn busy={busy === `invite:${v.id}` && "Removing"} onClick={() => void removeInvitation(v.id)}>Cancel it</Btn></li>)}</ul></>}
      {canManageMembers && <form onSubmit={inviteMember} className="mt-5 grid gap-2 border-t border-[#EEE] pt-5 sm:grid-cols-[minmax(0,1fr)_170px_auto]"><input type="email" required aria-label="Their email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="Their email" className={field} /><select aria-label="What they can do" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as "ADMIN" | "MEMBER")} className={field}><option value="MEMBER">Team member</option><option value="ADMIN">Can manage</option></select><Btn type="submit" skin="yellow" busy={busy === "invite" && "Inviting"}>Invite</Btn>{memberError && <p role="alert" className="text-[14px] font-medium text-[#8A1C1C] sm:col-span-3">{memberError}</p>}</form>}</section>

    <section className={card}><div className="flex flex-wrap items-center gap-3"><h2 className={`${h2} mr-auto`}>Instagram accounts</h2><a href="/api/facebook/connect" className="inline-flex h-11 items-center rounded-xl bg-[#0E0E0E] px-4 text-[14px] font-medium text-white hover:bg-[#2A2A2A]">Add or refresh with Facebook</a></div>
      {accounts.length ? <ul className="mt-3 divide-y divide-[#EEE]">{accounts.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><span className="min-w-0 flex-1 basis-[180px]"><b className="block truncate text-[15.5px] font-semibold">@{a.username}</b><span className="text-[14px] text-[#666]">{a.tokenExpiresAt ? `Signed in until ${day(a.tokenExpiresAt)}` : "Signed in"}{a.webhookSubscribed ? "" : ", new comments not coming in yet"}</span></span><button type="button" onClick={() => setLeaving({ id: a.id, username: a.username })} className="h-11 rounded-xl px-3 text-[14px] font-medium text-[#8A1C1C] hover:bg-[#FDECEA]">Disconnect</button></li>)}</ul> : <p className="mt-3 text-[14.5px] text-[#555]">None yet. Add one to start.</p>}
      <p className="mt-4 border-t border-[#EEE] pt-4 text-[14px] text-[#666]">Facebook not working for an account? <a href="/api/instagram/connect" className="font-medium text-[#0E0E0E] underline underline-offset-4">Sign in with Instagram</a> instead.</p></section>

    <Suspense fallback={null}><VideoStorage canManage={canManageMembers} /></Suspense>

    <section className={card}><div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"><div><h2 className={h2}>{t("Interface language")}</h2><p className="mt-0.5 text-[14px] text-[#666]">{t("Saved in this browser. Campaign messages stay unchanged.")}</p></div><LanguageSwitcher /></div><div className="mt-5 flex items-center justify-between gap-4 border-t border-[#EEE] pt-5"><span className="text-[15px]">{t("DMs sent this month")}</span><b className="text-[19px] font-semibold tabular-nums">{(data?.workspace.dmsSentThisPeriod ?? 0).toLocaleString("en-NG")}</b></div></section>
    {leaving && <Window title={`Disconnect @${leaving.username}?`} sub="Their automations, posts and inbox stop. Everything saved stays, and it all works again when they sign back in." onClose={() => setLeaving(null)} foot={<><Btn onClick={() => setLeaving(null)}>Keep it</Btn><Btn skin="black" busy={busy === `disconnect:${leaving.id}` && "Disconnecting"} onClick={() => void disconnectInstagram(leaving.id)}>Disconnect</Btn></>}><span /></Window>}
  </div>;
}
