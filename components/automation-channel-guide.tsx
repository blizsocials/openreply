"use client";

import Link from "next/link";

export type AutomationChannel = "instagram" | "facebook" | "whatsapp" | "telegram" | "linkedin" | "youtube" | "pinterest" | "tiktok" | "threads" | "snapchat" | "x";

type Guide = {
  state: "Buildable" | "Draft builder" | "Operational tool" | "Access pending" | "Connection pending";
  trigger: string;
  action: string;
  safeguards: string;
  verify: string;
  gate: string;
  actionLabel: string;
  actionHref: string;
};

type Recipe = { surface: string; source: string; match: string; response: string; control: string; outcome: string; canRun: boolean };

const recipes: Record<AutomationChannel, Recipe> = {
  instagram: { surface: "Connected professional account and one post, reel, or DM inbox", source: "New comment or incoming DM", match: "One or more keywords; choose exact post or account-wide scope in the builder", response: "Full private message, optional public comment, follow prompt and tracked link", control: "Preview copy, save inactive, then activate after a test", outcome: "Matched, sent, skipped, failed and link-click records", canRun: true },
  facebook: { surface: "A Meta-linked Facebook Page and a selected recent post or all posts", source: "New Page comment or incoming Messenger message", match: "Whole-word keyword or phrase, checked against the chosen post scope", response: "One authored private Messenger reply to the comment, or one chat reply", control: "Dry-run sample text, inactive save, deliberate activation, duplicate claim and uncertain-send hold", outcome: "Per-rule event and delivery history; test on the Blizsocials Page first", canRun: true },
  whatsapp: { surface: "Connected Business number and opted-in contact", source: "Customer opens a chat; staff can also choose an approved template", match: "A keyword-to-reply rule has not been implemented", response: "Staff chat reply or approved template through the WhatsApp workspace", control: "Customer-service window, template approval, opt-in and possible Meta charges", outcome: "Inspect the real conversation and delivery state in WhatsApp", canRun: false },
  telegram: { surface: "Connected client bot and a private chat", source: "New private message to the bot", match: "Whole-word keyword or phrase, tested against a sample message", response: "One complete saved reply in that chat", control: "Inactive save, manual activation, duplicate claim and failed-send hold", outcome: "Latest delivery results per rule; verify in a separate test chat", canRun: true },
  linkedin: { surface: "Connected Company Page", source: "A comment on a Page post after Community Management access", match: "Planned keyword rule tied to the Page and post", response: "Planned public Page reply; no automatic send is enabled", control: "Require approved social-action permissions and a tested comment read/write path", outcome: "Planned comment ID, reply ID and moderation audit", canRun: false },
  youtube: { surface: "Connected channel and a selected video", source: "A new top-level video comment after approved Data API access", match: "Planned keyword or phrase rule, scoped to that video", response: "Planned public reply to the matching comment; no automatic send is enabled", control: "Requires comment read/write OAuth scope, quota budget and duplicate protection", outcome: "Planned comment ID, reply ID and status audit on a Blizsocials test video", canRun: false },
  pinterest: { surface: "Connected account and selected board", source: "A scheduled Pin reaches publish time", match: "No comment keyword or private-message trigger is enabled", response: "Publish the approved Pin after Standard access; no comment reply action", control: "Keep Trial failures terminal and verify board ownership", outcome: "Published Pin URL and reporting after Standard approval", canRun: false },
  tiktok: { surface: "Blizsocials account after Login Kit succeeds", source: "Scheduled video reaches publish time", match: "No comment keyword rule is enabled", response: "Direct Post after Content Posting review; no comment reply action", control: "Consent, privacy selection, status polling and review gate", outcome: "Confirmed video status on the authorized profile", canRun: false },
  threads: { surface: "Connected client Threads profile", source: "Scheduled text post reaches publish time", match: "No comment keyword or DM trigger is enabled", response: "Publish text to the selected profile", control: "Check published status and external URL before retry", outcome: "Public post and insights; Blizsocials text publishing has been tested", canRun: false },
  snapchat: { surface: "Public Profile after partner access and OAuth", source: "Eligible Public Profile event after API access", match: "No comment keyword rule is enabled", response: "No automated reply or publishing action is enabled", control: "Partner allowlist and a verified connection are required", outcome: "Controlled Blizsocials test after an action is implemented", canRun: false },
  x: { surface: "Authorized X account after usable developer API access", source: "Eligible reply or mention after API setup", match: "No comment keyword rule is enabled", response: "No automated reply or publishing action is enabled", control: "Free setup constraint; no API credit purchase is authorized", outcome: "Controlled Blizsocials test after an action is implemented", canRun: false },
};

const guides: Record<AutomationChannel, Guide> = {
  instagram: {
    state: "Buildable",
    trigger: "A comment on a chosen post or reel matches your keyword, or a matching direct message arrives.",
    action: "Send the configured DM and optional public reply. A follow prompt and tracked link can be added in the builder.",
    safeguards: "Choose the exact client account and post; preview the message; review delivery and skipped logs. Keep new campaigns inactive until the test passes.",
    verify: "Use a Blizsocials test post and a separate test account. Confirm one matched event, one DM, the correct link and no duplicate reply.",
    gate: "A connected account with message access and a successful controlled test.",
    actionLabel: "Build Instagram rule",
    actionHref: "/campaigns/new",
  },
  facebook: {
    state: "Draft builder",
    trigger: "A visitor comments a keyword on a connected Page post, or sends a matching Messenger message.",
    action: "Send one private Messenger reply to the commenter, or reply in the incoming Messenger chat.",
    safeguards: "Choose the exact Page. Rules save inactive. The app-level Page webhook must preserve Academy leadgen before activation; failed or uncertain sends are held for review rather than blindly retried.",
    verify: "On the Blizsocials Page, use a separate test account for one fresh comment and one Messenger message. Check the private reply, delivery history and duplicate protection.",
    gate: "A linked Page, published Meta app, Page feed/messages/leadgen webhooks, required permissions and a successful Blizsocials delivery test before client activation.",
    actionLabel: "Build Facebook rule",
    actionHref: "/campaigns?platform=facebook#facebook-studio",
  },
  whatsapp: {
    state: "Operational tool",
    trigger: "A customer messages a connected Business number, or staff deliberately starts an approved-template broadcast.",
    action: "Reply within the allowed customer-service window; send approved templates to opted-in contacts through the WhatsApp workspace.",
    safeguards: "A broadcast needs an approved template and opted-in audience. Meta may charge per template message; no broadcast starts automatically from this studio.",
    verify: "Use the Blizsocials number and an opted-in test recipient; confirm the chat, template status, delivery record and actual Meta charge before a wider send.",
    gate: "A verified number and a separate approved automation design for any future automatic replies.",
    actionLabel: "Open WhatsApp workspace",
    actionHref: "/whatsapp",
  },
  telegram: {
    state: "Buildable",
    trigger: "A new private message to a connected client bot contains a whole-word keyword or phrase after the rule is activated.",
    action: "Send the saved reply once. Group and channel messages are excluded.",
    safeguards: "Rules save inactive; the delivery claim blocks duplicates; failed attempts are held for review instead of blindly retried.",
    verify: "Test a sample phrase in the builder, then use a separate private Telegram chat and inspect one sent delivery in the audit.",
    gate: "A connected bot, reviewed reply and successful real private-chat test.",
    actionLabel: "Open Telegram rules",
    actionHref: "/campaigns?platform=telegram",
  },
  linkedin: {
    state: "Access pending",
    trigger: "A member comments or engages with a connected Company Page.",
    action: "Page publishing and organic reporting have been tested. Automatic comment or message actions are not enabled.",
    safeguards: "Use the correct Company Page and honor LinkedIn's approved API scope; do not show an automation activation switch before review.",
    verify: "After Community Management access is granted, test a Blizsocials Page comment, one response and a visible audit record.",
    gate: "LinkedIn Community Management/API approval plus an implemented and tested action.",
    actionLabel: "Review LinkedIn connection",
    actionHref: "/clients",
  },
  youtube: {
    state: "Access pending",
    trigger: "A new comment appears on a connected channel video.",
    action: "Video reporting is available; automatic comment moderation or replies are not enabled here.",
    safeguards: "Tie each rule to the selected channel and video, and keep moderation actions off until API access and quotas are verified.",
    verify: "After approval, test on one Bliz Socials video comment and confirm the response or moderation state in YouTube.",
    gate: "Required YouTube Data API access and a tested comment action.",
    actionLabel: "Open YouTube results",
    actionHref: "/results",
  },
  pinterest: {
    state: "Access pending",
    trigger: "A scheduled Pin reaches its publish time.",
    action: "Board choice, draft and reporting work. Pinterest Trial currently blocks production Pin creation; there is no comment or DM automation here.",
    safeguards: "Keep the board/client association explicit and stop retrying Trial-tier publishing refusals.",
    verify: "After Standard access, publish one Blizsocials Pin to a test board and verify its public URL and report.",
    gate: "Pinterest Standard access decision and a successful production Pin test.",
    actionLabel: "Review Pinterest schedule",
    actionHref: "/schedule",
  },
  tiktok: {
    state: "Connection pending",
    trigger: "A scheduled video reaches its publish time.",
    action: "No Blizsocials TikTok account is connected, so Automations cannot publish or run engagement rules yet.",
    safeguards: "Do not present an unverified login or private-only test as public client publishing.",
    verify: "Fix Login Kit, connect Blizsocials, run a consented private video test and check its status before applying for wider use.",
    gate: "Working OAuth, Content Posting API review and a verified test publish.",
    actionLabel: "Review TikTok connection",
    actionHref: "/clients",
  },
  threads: {
    state: "Operational tool",
    trigger: "A scheduled Threads post reaches its publish time.",
    action: "Text publishing and insights were tested on Blizsocials. Comment or DM automation is not enabled.",
    safeguards: "Use the client-linked Threads profile; check the published status and public post before any retry.",
    verify: "One Blizsocials text post published publicly. A future post should also verify the in-app View permalink.",
    gate: "For broader client use, complete the appropriate Meta app review and validate each client's connection.",
    actionLabel: "Open Threads schedule",
    actionHref: "/schedule",
  },
  snapchat: {
    state: "Access pending",
    trigger: "A Public Profile publishing or engagement event, once official API access is available.",
    action: "No Snapchat automation or publishing action is enabled in this app yet.",
    safeguards: "Do not accept a generic social login as proof of Public Profile API access.",
    verify: "Create and allowlist the Public Profile OAuth app, connect the Blizsocials profile, then run a controlled test.",
    gate: "Snap Public Profile API partner access and an implemented action.",
    actionLabel: "Review Snapchat setup",
    actionHref: "/clients",
  },
  x: {
    state: "Access pending",
    trigger: "A connected X account publishes or receives an eligible event, after developer setup.",
    action: "No X automation or publishing action is enabled in this app yet.",
    safeguards: "The current developer balance is zero; keep the free setup constraint and do not purchase API credits without a new decision.",
    verify: "Configure OAuth and confirm usable API access before connecting Blizsocials and testing one action.",
    gate: "Usable X API access, account authorization and a tested action.",
    actionLabel: "Review X setup",
    actionHref: "/clients",
  },
};

export default function AutomationChannelGuide({ platform, connected }: { platform: AutomationChannel; connected: number }) {
  const guide = guides[platform];
  const recipe = recipes[platform];
  const ready = guide.state === "Buildable";
  return <section aria-label={`${platform} automation setup`} className="overflow-hidden rounded-[28px] border border-[#E8E5DE] bg-white">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E5DE] p-6 sm:p-8">
      <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#807000]">{platform} / workflow design</p><h3 className="mt-2 text-2xl font-bold tracking-tight">From the trigger to the proof</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-[#666]">See the exact audience, event, response and launch condition for this channel. Connected accounts alone do not activate a rule.</p></div>
      <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${ready ? "bg-[#E4F5E8] text-[#195C2E]" : "bg-[#FFF2CA] text-[#645000]"}`}>{guide.state}</span>
    </div>
    <div className="grid gap-6 p-6 sm:p-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(18rem,1fr)]">
      <div className="overflow-hidden rounded-2xl border border-[#E5E1D6]">
        <div className="flex items-center justify-between bg-[#10130F] px-5 py-4 text-white"><h4 className="text-base font-bold">Rule anatomy</h4><span className="text-xs text-white/70">{recipe.canRun ? "Use the builder above" : "Planning and access gate"}</span></div>
        {[["01", "Where it runs", recipe.surface], ["02", "What starts it", recipe.source], ["03", "What qualifies", recipe.match], ["04", "What happens", recipe.response], ["05", "What keeps it safe", recipe.control], ["06", "What proves it worked", recipe.outcome]].map(([number, title, body]) => <div key={number} className="grid gap-2 border-t border-[#EAE7DE] px-5 py-4 sm:grid-cols-[2rem_9rem_1fr] sm:items-start"><span className="text-xs font-bold text-[#877100]">{number}</span><strong className="text-sm">{title}</strong><p className="text-sm leading-6 text-[#555]">{body}</p></div>)}
      </div>
      <div className="space-y-4">
        <div className="rounded-2xl bg-[#FFF6D6] p-5"><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#6C5900]">Connection and access</p><p className="mt-3 text-3xl font-bold">{connected}</p><p className="mt-1 text-sm text-[#5A4F31]">connected {connected === 1 ? "account" : "accounts"} in this client view</p><p className="mt-4 border-t border-[#DACD9F] pt-4 text-sm leading-6">{guide.gate}</p></div>
        <div className="rounded-2xl border border-[#E8E5DE] p-5"><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#777]">Controlled proof</p><p className="mt-3 text-sm leading-6 text-[#333]">{guide.verify}</p></div>
        {!recipe.canRun && <p className="rounded-2xl border border-[#E9C9C4] bg-[#FFF7F5] p-4 text-sm leading-6 text-[#73443C]">An account connection here does not mean comment replies are active. The required permission or action is still pending.</p>}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E8E5DE] bg-[#F6F5EF] px-6 py-5 sm:px-8"><div><p className="text-xs font-bold uppercase tracking-[0.13em] text-[#777]">Next action</p><p className="mt-1 max-w-2xl text-sm font-medium">{guide.action}</p></div><Link href={guide.actionHref} className="inline-flex min-h-11 items-center rounded-xl bg-[#10130F] px-5 text-sm font-bold text-white hover:bg-[#30342E]">{guide.actionLabel} <span aria-hidden className="ml-2">↗</span></Link></div>
  </section>;
}
