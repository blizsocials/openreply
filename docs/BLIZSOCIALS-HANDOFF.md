# Blizsocials Automations: handoff for ChatGPT / Codex

Last updated 2 Jan 2027 (Claude). Read this before changing anything.

## What this is
An internal tool for Blizsocials Limited (Lagos social media agency, Creative Director: Diana Grace-Ese Ibhiabor) to run many clients' social accounts with staff logins: scheduling, unified inbox, comment-to-DM automations, client reports. Not sold to clients. Live at https://automations.blizsocials.com. Forked from OpenReply.

Approved design (follow it closely; Diana: "this is my vision"): https://claude.ai/artifact/3s37E14wNBjjbH6YEi9Yk7

## Stack and deploy
- Next.js (new major version; read node_modules/next/dist/docs before using APIs), React, Tailwind, Prisma (Postgres), BullMQ worker (Redis).
- Web: Vercel project "openreply", auto-deploys `main`. Worker: Northflank "openreply-worker", rebuilds on every push.
- Build status: https://api.github.com/repos/blizsocials/openreply/commits/main/status
- vercel-build: `prisma generate && PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK=1 prisma migrate deploy && next build`
- Do not add npm packages casually (simple-icons broke an install). Logos are inlined in components/platform-icon.tsx.

## Code rules that have bitten us
- React lint: no setState directly in an effect body (wrap in `Promise.resolve().then`), no `Date.now()` in render (lazy `useState`), no reassigning variables during render.
- `t()` only accepts existing translation keys; new labels are plain strings.
- Any absolutely positioned element must live inside `main` (which is `relative`). The shell (`.bliz-shell`) locks the page; only `main` scrolls.
- Paid and organic numbers are never added together. Missing data shows "n/a" or "Not available", never a guess.
- Copy: warm, human, no em or en dashes. Proverbs 22:29 footer on client reports.

## Map of the app
- Shell: components/dashboard-shell.tsx, sidebar.tsx (Work and Manage groups, client switcher), top-bar.tsx (title + subtitle per route), mobile-tab-bar.tsx, nav-icons.tsx. Logo: public/bliz-app-logo.png.
- Client switcher state: lib/client-selection.ts (localStorage key bliz.client, event bliz-client-change).
- Results: app/(dashboard)/dashboard/page.tsx + components/results-overview.tsx (hero cards, reach by day, by-client table) + components/dashboard/panels.tsx (automation KPIs).
- Client reports: app/(dashboard)/reports/page.tsx. Instagram via /api/instagram/overview?since&until; Facebook via /api/facebook/report (lib/meta/facebook-inbox.ts getPageReport); YouTube via /api/youtube/report (lib/connect/youtube.ts getYoutubeReport). Other platform tabs say "switches on once approved".
- Inbox: app/(dashboard)/inbox/page.tsx (tabs all/ig/fb/igc/fbc, My clients stored in localStorage bliz.myClients, InboxThreadState for assign/priority/notes).
- Schedule: app/(dashboard)/schedule/page.tsx, components/content-calendar.tsx, components/feed-planner.tsx, lib/publishing/publish-due.ts (Instagram, Facebook, YouTube, TikTok branches).
- Automations (rebuilt 1 Jan 2027): /campaigns is components/flows/home.tsx. Every platform has two setups on the same saved data, Easy and Detailed. Instagram state and saving: components/campaign-builder.tsx, its screens: components/flows/instagram-studio.tsx (the feed picker, post-picker.tsx, must stay). The other eight platforms: components/flows/flow-builder.tsx. Shared look: components/flows/flows.css and ui.tsx, scoped under .fx (unlayered CSS, so it beats Tailwind utilities on the same property).
  - Engine: lib/flows. decide.ts is pure and is used by the worker AND by the "Pretend to be a customer" box, so the preview always matches. run.ts claims each message once. gates() in ready.ts says which platforms may send (env FACEBOOK_AUTOMATIONS_ENABLED, YOUTUBE_REPLIES_ENABLED, THREADS_REPLIES_ENABLED).
  - Tables: growth.auto_flows, auto_sessions, auto_runs, auto_missed, auto_instagram (approval). Old facebook and telegram rule tables are kept but unused.
  - Also: /campaigns/starters (lib/flows/starters.ts), /campaigns/review (approval), /campaigns/results, /campaigns/conversations (LinkedIn replies to send and hand-overs), /campaigns/instagram (Instagram numbers: components/instagram-automations.tsx) and /campaigns/import (add many from a file: lib/import-rows.ts). /campaigns/<id> now opens its results.
- Ads (rebuilt 1 Jan 2027): /ads is components/ads/home.tsx with a grouped menu (?tab=). Older tools live in components/ads/tools.tsx; newer ones (all clients, competitor ads, what we can pay, your ads, audiences, tracking) in studio-tools.tsx. /ads/new is ad-builder.tsx for five networks. Only Meta launches (lib/meta/create-ad.ts): campaign PAUSED with its ad set and ads active under it, then a person turns the campaign on. Other networks save a plan and copy its text. Tables: growth.ad_plans, ad_budgets, ad_rivals, ad_ideas.
  - Meta's Ad Library API only returns commercial ads that reached the EU, so Nigerian competitors are opened in the public library by link and the team saves what they learn.
- Clients: app/(dashboard)/clients/page.tsx + components/client-connections.tsx (grid), connect links, /api/connect/{youtube,tiktok}/start|callback.

- Busy moments: lib/growth/http.ts answers 503 with `x-busy: not-started|started`; lib/ask-again.ts (installed in dashboard-shell.tsx) asks again by itself. Saving is repeated only when nothing had started.
- AI: lib/growth/ai.ts tries every free model in turn. Waits must be whole milliseconds. `aiTrail()` says what each model answered; the Mercy practice chat returns it as `trail`.
- Mercy: an existing client with a problem is never sold to and always goes to a person (`isUpsetClient` in lib/mercy/brain.ts). Meta ads are included in Ignition (Diana, 2 Jan 2027).
- Videos: deleted from storage 48 hours after the last post that uses them goes live (Diana, 2 Jan 2027). lib/publishing/clean-videos.ts, every hour from the worker. Owner or admin: GET /api/drive/clean lists what is kept.
- Lead forms: catchUpLeads() in lib/growth/leads.ts runs every hour. Diagnostics wording: lib/ops/plain-health.ts. What each used hook brought in: lib/studio/used.ts.

## Accounts and IDs (no secrets here)
- Meta app 1616808026592144, business 1154015667805799, Facebook Login config 1162878356766339. Tech Provider: done. Business verification: in review.
- Google Cloud project blizsocials-automations (blizsocials@gmail.com), YouTube scopes upload + readonly.
- TikTok app 7713069404137572359; Sandbox "Blizsocials Demo" (7713029953683769351); Vercel TIKTOK_CLIENT_KEY/SECRET currently hold the Sandbox keys. blizsocials.com verified for TikTok via DNS TXT.
- LinkedIn app 265176165 (Community Management API requested). Pinterest app 1645741 (trial pending).
- DNS: WhoGoHost zone z-83860 for blizsocials.com.
- Legal: BLIZSOCIALS LIMITED, RC 8256259, 6 Ayodele Amusa Street, Pipeline Bus Stop, Idimu Egbeda, Lagos State.

## Things only Diana does
Typing passwords or secret keys, accepting terms, card details, final submit/delete clicks on platform consoles, approving OAuth on her accounts.

## Next tasks, in priority order
See "Priority plan" in the Claude project doc claude/blizsocials-automations-next-steps.md (copied below for convenience).
1. TikTok demo video (Sandbox): connect the Blizsocials TikTok in the tool, post a private test, record the flow, upload to the TikTok review form, submit.
2. Daily snapshot job: store each client's followers, reach, engagement per day (new Prisma model) so month-to-month comparisons work beyond Instagram's 30-day limit.
3. Hosting decision: Oracle Always Free (retry with tips) or a $5 to $7 server from January; nightly pg_dump backups to two places; UptimeRobot.
4. Meta App Review submission as soon as business verification clears (permissions: pages_read_engagement, read_insights for post reach, instagram_manage_messages, etc.).
5. YouTube comments tab in Inbox (read now; reply needs youtube.force-ssl scope added to Google verification).
6. Speed: Results hero loads every client's posts; consider a server-side cache table filled by the snapshot job.
7. Then TikTok, LinkedIn, Pinterest, Google Business reports and inbox tabs as approvals arrive.

## Free hosting setup (decided 28 Nov 2026, not built yet)
Goal: ₦0 a month, nothing that sleeps, nightly backups. Oracle Always Free was ruled out: Diana is in Nigeria and her card is a US virtual card, which Oracle almost always declines (location mismatch, virtual card). Only Oracle and Google e2-micro are genuinely always-free servers in 2026; AWS is 6 months, Koyeb closed free sign-ups after the Mistral acquisition, Render free sleeps and has no free workers.

| Job | Free tool | Notes |
|---|---|---|
| Web app (Next.js) | Vercel Hobby (current) | Hobby is non-commercial by Vercel's rules; keep a fallback ready (move web to the Google VM or another host) |
| Worker (BullMQ: DMs, scheduled posts) | Google Cloud e2-micro, Always Free | Must be in a US region (us-central1, us-west1 or us-east1); 1 GB RAM, 30 GB disk; Diana can sign up from Nigeria |
| Redis (queue) | Same Google VM | Avoids Upstash free command limits (BullMQ polls constantly) |
| Postgres | Neon or Supabase free | Small DB; daily use keeps it awake. Confirm current limits when setting up |
| Video and image files | Cloudflare R2 free | No egress fees when Instagram/TikTok fetch files; replaces Vercel Blob over time |
| Nightly backups | GitHub Actions cron | pg_dump at 2 AM Lagos to R2 and Google Drive (blizsocials@gmail.com), keep 30 days; restore test first Monday monthly |
| Alerts | UptimeRobot free | Site and worker health, emails blizsocials@gmail.com and grace.ese@blizsocials.com |
| Secrets | Bitwarden free | Diana's account; never only in Vercel or Northflank |

Google Cloud sign-up for Diana: https://cloud.google.com/free. First try country Nigeria with her Nigerian address and the US virtual card; if refused, try once with country United States and the card's US billing address; if both fail, stop (fallback: $5 to $7 a month server such as DigitalOcean from January). Diana enters the card and passwords herself.

Setup order once Google works: 1) create e2-micro (US region), install Node, Redis, the worker (systemd), 2) Diana creates Neon; migrate DB (pg_dump/restore), update DATABASE_URL in Vercel and the worker, 3) Diana creates Cloudflare and UptimeRobot; wire R2, backups (GitHub Actions secrets set by Diana), alerts, 4) retire Northflank worker, 5) update this file and the project doc.

## Growth suite (7 Dec 2026)
New "Grow" menu: Contacts, Email, WhatsApp, Competitor watch, Client portal, AI assistant. Code in `lib/growth/*` and matching `app/(dashboard)` pages; public pages `/join/<client>`, `/portal/<token>`, `/e/*` (email tracking). Rule: free or cheapest (Brevo free SMTP, Gemini free tier, Meta Cloud API direct, Instagram Business Discovery). Full write-up in the project doc `claude/blizsocials-growth-suite.md`. Webhook route also handles `whatsapp_business_account` and Page `leadgen`. Real webhooks only arrive once the Meta app is published.

## Sizing and Ads layout (1 January 2027)

- Diana's laptop is 1280x720 in CSS pixels (about 1280x620 inside the browser). Check every screen at 1280x620, 1024x640, 390x760 and 1900x1000, with scrollbars showing.
- All sizes come from `--k` (boxes and spacing) and `--f` (type) in `components/flows/flows.css`. Write new sizes as `calc(Npx*var(--k))` or `calc(Npx*var(--f))`, never as plain large pixels.
- The Ads menu is Today, Clients, then the Results, Create and Manage dropdowns. On phones they open as a sheet from the bottom. This replaced the side list.
- "Promote a post" is `components/ads/promote.tsx`. Campaigns are created switched off.
- The Instagram builder opens on the client picked in the side menu, then the last account used, then one that already has a live automation.

## Clients (rebuilt 1 January 2027)

- `/clients` is `components/clients/home.tsx`, `/portal` ("What clients said") is `components/clients/portals.tsx`. Both open the same side panel, `panel.tsx`, which holds a client's accounts, connect link, Telegram bot and private page.
- `GET /api/clients/health` asks Instagram and Facebook whether each saved sign-in still works. Other platforms count as signed out only when the pass has run out and cannot renew itself.
- Keep "Connect an account yourself" and the "Review Test Client" block visible while platform reviews are open: reviewers use them.

## Look (1 January 2027)

Calm by default. One yellow action per area, black panels only for the single most important thing, weight 500 for labels and 600 to 700 for headings only, 1px borders, platform logos in one tile (`.cl-tile`), pale yellow for selected items. Client cards use the client's own three latest posts as the cover, kept for 30 minutes in the browser.

## Inbox (rebuilt 1 January 2027)

`/inbox` is `components/inbox/meta.tsx`, `/whatsapp` is `whatsapp.tsx`, `/social-inbox` is `social.tsx`; shared pieces are in `parts.tsx`. All are full-height (the `full` check in `dashboard-shell.tsx`). "Answer these" means the last word is theirs and the 24-hour window is open, or a comment has no reply. `onScreen` in `meta.tsx` drops slow answers for a chat or client that is no longer open; keep it, or one person's messages can show under another name. Unfinished replies are kept per chat until the page is closed.

### Inbox work features (1 January 2027)

- One list for every client (`scope` "all"), stored per client in `boxes`, so a slow client never holds up or mixes with another. All clients refresh every two minutes, a single client every 30 seconds, and never more than four requests at a time (`inTurn`): the free database cannot take all clients at once.
- `InboxThreadState` gained `doneAt` (hidden until they write again), `remindAt` (hidden until then, shown first after) and `leadId`.
- LinkedIn and Telegram have the same tools too. Keys: `tg:<connection id>:<chat id>` and `li:<connection id>:<post urn>` for a post, or `li:<connection id>:<comment urn>` for the person a lead came from.
- NHEA Instagram messages (tested 1 January 2027): Meta times out at about 28 seconds even for one chat with no details, and a lookup by person answers "App does not have Advanced Access to instagram_manage_messages". It needs App Review, not code. A list that times out rests for 30 minutes.
- WhatsApp has the same tools. The shared pieces (`useWork`, `Actions`, `Composer`, `Tags`, `NextUp`) are in `components/inbox/work.tsx`, so change them once for every inbox. WhatsApp chats are keyed `wa:<connection id>:<their number>`, and the lead route works out the client from that number on the server.
- Mercy on WhatsApp: `lib/growth/whatsapp-copy.ts` receives her chats from a Google Apps Script that reads the enquiries sheet, and sends real enquiries (not job seekers or a bare hello) to the Academy Client Relations board at most once a day per person. This replaces the Make "Lead Tracker Sync", which must stay off because it used up the free Make credits.
- Save lead: `/api/inbox/lead` finds the same person by chat, account, phone or email, updates or creates the Contact with the tags `lead` and `hot lead`, and sends Blizsocials' own leads to the Academy Client Relations board with the same reference Mercy uses.
- Saved replies are shared by the team: `/api/inbox/replies`, kept in `ClientSetting` under `team:inbox`. Typing `/` opens them; `{name}` becomes a real first name or disappears.
- Keys: J and K move, E is done, R replies, / searches.

## Results and Content studio (1 January 2027)

Results opens on the numbers: one slim toolbar, then totals, chart and clients, then goals. Goals are one quiet line until a client has some. In `results-overview.tsx`, a client is only compared when both of its periods loaded, and the page says how many clients are counted. The client picker shows on phones only, because the side menu has one on a computer. The staff app uses neutral greys (#F6F6F6 page, #E6E6E6 lines), not the old beige.

## Schedule (1 January 2027)

Follows the side menu, so "All" there means all clients here; then each post names its client and "Create post" asks who it is for. The calendar takes the full width on a laptop and drafts open from a button (open by itself from 1560px). Week cards hide the picture when the column is narrow (container query). The month shows one line per post and scrolls.

Speed: `getAllUserMedia` takes `since` and stops paging once posts are older. Results asks once per client for both periods and cuts the answer in two.

## Speed and the Schedule strip (1 Jan 2027)

- **The app runs in Frankfurt (`regions: ["fra1"]` in vercel.json). Do not move it back to Washington.** The Aiven database is in Amsterdam (DigitalOcean ams). Each question took 180 ms from Washington and takes 17 ms from Frankfurt; Schedule went from about 8 seconds to about 1. If the database ever moves, move the region with it. `/api/health` reports `checks.database.distance` (region, firstMs, pingMs).
- `app/(dashboard)/loading.tsx` answers a menu tap at once.
- Schedule has Diana's original side panel (30 Dec design), always open on computers: four counts, Next up with its picture, Drafts, What's working (one client), colour key. She asked for it back on 1 Jan 2027; do not remove, fold or replace it.

## Hot, Warm, Cold in every inbox (1 Jan 2027)

- Stored as one of the chat's labels (no new database column). Helpers in `components/inbox/types.ts` (`heatOf`, `withHeat`, `rank`) and `lib/growth/heat.ts` (Contacts tags "hot lead", "warm lead", "cold lead"). Change it at the top of a chat, in the details panel or in the lead form; a saved lead's rating follows into Contacts.
- Waiting order: Priority, under 4 hours left, Hot, Warm, unrated, Cold.
- Client Relations has no rating field, so a new Blizsocials lead arrives there with "Hot lead: ..." at the start of the message.
- Schedule: Trends always shows; with all clients open, choose the client inside it.

## Planning many posts, and Trends (1 Jan 2027)

- `components/schedule/plan-tools.tsx`: Copy this week, Bring posts from a sheet, Bring back your best posts. They save one post per request and can go out as drafts or scheduled. Drafts made this way have a `planId` ("again:<media or post id>" or "sheet") so they sit on the calendar at their time.
- `app/api/scheduled-posts/again`: plans an earlier post again. Our stored video is deleted a day after posting, so `lib/schedule/from-instagram.ts` fetches Instagram's own copy. If that fails the post is a draft and the team note says what to add.
- `lib/schedule/sheet.ts` reads pasted cells, .csv and .xlsx (no library). `spread.ts` finds free times. `best-posts.ts` ranks.
- Trends = days coming up (`lib/growth/moments.ts`, add the Islamic dates for each new year), trends that fit a client, and Google's public search feed for Nigeria (`lib/growth/searches.ts`, no key).
- **Daily jobs must use `onceADay` (`lib/growth/once.ts`).** They used to remember the last run in memory, so each release ran them again and used up YouTube's free daily searches, which left Trends empty.

- Create post on Schedule is black with a soft shadow (Diana's choice, 1 Jan 2027).
- Calendar cards keep their picture, TRIAL tag, platform icons and client name beside the side panel (Diana loves this; check it at 1280 wide with the menu folded before changing any width).
- A release retries the database three times (`scripts/migrate.sh`), because Aiven's free plan sometimes misses a connection.
- **Releases and publishing (1 Jan 2027):** each push restarts the worker. It now finishes the post it is sending (20 seconds), hands back the rest, and an interruption is not counted as a failed try (`finishPublishing`, `INTERRUPTIONS_ALLOWED` in publish-due.ts). Still, avoid pushing within a few minutes of a scheduled post.


## 1 January 2027, evening: Content studio, Competitor watch, assistant, follow-first fix (one release)

**Content studio** (`lib/studio/*`, `components/studio/*`, `app/api/studio`). No new tables.
- `/growth-studio`: every client's month, then one client (`?client=&month=&tab=brand|worked&post=`). Flow: questions, `decideMonth` (one strategy call, main model), posts saved as ideas at once, `writePosts` a few at a time (light model) with `editorNotes` rules and one rewrite. Dates and times come from `monthSlots` and the client's own best hours, never the AI.
- The strategy lives in `growth.campaigns` with `campaign.kind='strategy'` and `plan_id`. `campaign.shared=false` hides a plan from the client portal until "Send". Plans with no value count as shared.
- Extra fields sit inside `growth.plans.posts` (stage, why, script, postId, written...). The portal only receives day, date, time, format, hook, caption, visual.
- `growth.plans.post_feedback` is keyed by position: never reorder `posts`; add at the end, and use the `remove` action.
- `plan-drafts.ts`: `draftsFromPlan` (all) and `draftOne`. Each post remembers its Schedule post in `postId`.
- `prepareMonths` (worker, hourly, one client): from the 22nd next month, in the first 7 days this month. Private drafts. Skipped when a strategist pick exists.
- Openings bank (`lib/studio/openings.ts`) replaces Hook Library, Viral creators, Trend radar, Proof library and Frameworks tabs. One `growth.hook_runs` row per client with `use_case='bank'`. Daily: 6 new, 30 live at most, untouched ones leave after 30 days, refusals teach. Proof counts only when the channel usually gets 1,000 views or more (`honest`) and the words are real (`worthLearning`).
- Daily jobs now throw when YouTube's free searches run out, so `onceADay` retries in 4 hours. Before this they recorded "done" and the bank froze on 22 December.

**Competitor watch** (`lib/growth/competitors.ts`, `rivals.ts`, `app/api/competitors`). Every competitor froze on 28 December: the first client asked through was signed out and Meta's "Object with ID ... does not exist" was read as "competitor not found". `aboutThem` tells them apart; "later:" in `Competitor.error` means we could not ask, retried in about 3 hours.

**Assistant** (`lib/growth/ask.ts`): answers from `todayFacts`. Counts only: never send customers' names, numbers or messages to the AI.

**Follow first, then the link** (`lib/polling/tap-sweep.ts`). Button taps and keyword DMs reach us only by webhook, and webhooks need the published Meta app, so no tap was ever answered (3 people). The worker now reads the chats every 20 seconds (90 when quiet) and queues the same job with the same id a webhook would. Comments: the last 30 posts are watched by comment count, not the newest 6. Automations list shows "asked to follow, got it".
- To clear Mercy: her account is skipped for keyword DMs. If a follow-first automation is ever used on her page, teach her to ignore the button's words first.

**Schedule side panel and black Create post button** are Diana's choice: keep both.


## Publishing never twice (1 Jan 2027)
- `lib/publishing/send-once.ts`: just before the one call that makes a post public, a note is saved in `externalPostIds` under `~<key>`. If the answer is lost, the next try looks on the platform first (Instagram and Threads say for certain by container; Facebook by words). Found: recorded. Not there: sent. Cannot tell: the post is FAILED and Schedule asks "Is it on LinkedIn?" with Yes / No, for that platform only.
- A plain refusal, or a fault before the post was public, still retries by itself. Do NOT hold every error for a person: posts would be missed.
- Every platform is tried on its own; one being down never stops the others.
- The look-back for an existing post starts at the post's `createdAt`, never `scheduledAt`, which moves on each Retry.
- New platform: call `beforePublic()` right before the public call, and give a `look` if the platform can answer.
- Tests: `send-once.test.ts`, `publish-never-twice.test.ts`.

## Competitors and free AI (1 Jan 2027)
- `lib/growth/ai.ts` moves between the free Gemini models; each has its own daily allowance (reset 9 am Lagos) and is rested once used up. Google Search grounding is not free on current models, so usernames come from the model and are always confirmed on Instagram.
- Instagram lookups share one hourly limit with everything else the app does. `lookup` stops for 20 minutes after code 4; the daily refresh does 15 an hour. An account we could not ask about is kept (`later[ng]: ...`), never thrown away.
- `where` (`ng`/`world`) lives in the newest snapshot's `topPosts`.
- `POST /api/competitors {action:"check", usernames}` confirms names without watching them and without AI.

## Mercy in real chats (2 Jan 2027)
- She never answered anybody from 10 December to 2 January: GEMINI_API_KEY, EMAIL_SERVER and ACADEMY_INTAKE_KEY exist only in Vercel, so every AI job in the Northflank worker failed and the reason was deleted. The practice chat runs on Vercel, so it passed.
- `lib/ops/ask-web.ts`: the worker asks the website (`/api/internal/worker`, signed with ENCRYPTION_KEY) for AI, team emails and Academy leads. Any new key-based job must work in both places. Always test a worker feature in the worker.
- `lib/mercy/run.ts`: failed replies are kept with their reason and retried; a holding line goes out after 3 minutes and the team is emailed; a teammate goes first but after 10 minutes Mercy carries on; Instagram instant replies do not count as an answer; our own pages are left alone. Tests: `mercy-answers.test.ts`. `mercy:pulse` in Redis shows she is awake.

## Hook bank (1 Jan 2027)
- Hooks and scripts opens on the bank: Today's three, Ready (hand-written lines, `lib/studio/ready-lines.ts`, two per kind per brand), Videos that worked and Hot right now (`growth.hook_proofs` through `lib/studio/bank.ts`), Who to study, New every day (AI openings). Scripts: `lib/studio/ready-scripts.ts`. Nothing here waits for an AI.
- Diana asked for this bank and was upset when it was merged away. Do not hide or remove it.
- Stars and used lines: one `growth.hook_runs` row per client, `use_case='marks'`.
- A new client has no hand-written lines until they are added to `ready-lines.ts` and `ready-scripts.ts`.

## Audience (2 Jan 2027)
- Contacts: `components/people`, words in `lib/growth/people.ts` (stages are ordinary tags: hot lead, warm lead, follow up, customer, cold lead).
- Email: `components/email`. Designs are edited on the design itself in a shadow root (`canvas.tsx`), saved by themselves. The editor never uses the browser's cached copy. `lib/growth/email-ready.ts` finds anything still in [brackets] and the server refuses to send until it is filled or somebody says it is meant.

## Rewards studio (2 Jan 2027)

Staff side lives in `components/rewards/`: `studio.tsx` (tabs, list grouped by whose move it is), `campaign.tsx` (one campaign: page, people, results, next step), `builder.tsx` (one form that creates AND fully edits), `words.ts` (plain names, chances), `intro.tsx` (the "Rewards Studio" banner with the four steps; Diana wants it kept so new staff know what to do; each person can fold it away and "How it works" brings it back). Customer pages and the 45 designs stay in `components/rewards-*.tsx`.

- `fromSample`, `fromPage` and `payload` are tested against the server's `config()` for every design: saving, opening and saving again must change nothing.
- A full design is drawn for one kind of campaign, so `withKind` and `withLook` keep design and kind together.
- Only one `RewardsStage` may be mounted at a time: two share SVG ids and the second loses its colours.
- The stage measures its own width when `compact` is set (container units), so previews look like a phone.
- Full designs other than the ambassador one keep their own colours, so the colour pickers are hidden there.
- The event hall picture carries NHEA's sign. The builder asks any other client for their own picture.

- "Share it" (`share-tab.tsx`, `share.ts`): one tracked link per place (bio, story, WhatsApp, flyer, ad), named `Place: title` in `rewards.links`, with words ready to paste; taps and entries come from the same links. "They comment SPIN" opens `/campaigns/new?word=&link=&account=&name=&button=` already filled in.
- Ending: `endsOn` (Lagos day) is part of the page; `POST /staff/<id>/end {open?}` sets or clears `closed` on the published revision. `isOver()` decides. Won codes keep working.
- Codes are ten letters and numbers (`makeCode`), and `readCode` accepts any way of typing them.
- The client approves on `review.tsx`: the real page, working, plus odds, what people leave and the last day.
- No clock is shown without a real last day.

## TikTok through Zernio, X, Google Business (2 January 2027)
- `lib/connect/zernio-tiktok.ts`: a TikTok connection whose `externalId` starts with `zernio:` posts through Zernio (API v2), publicly. Key: Settings, `/settings/tiktok`, kept encrypted in `ZernioConnection`. Never connect more than `FREE_ACCOUNTS` (2) without Diana: the third costs money each month. Do not use Zernio API v1 for new work.
- `lib/connect/x.ts`: X's own API, prepaid by Diana. Keys `X_CLIENT_ID` and `X_CLIENT_SECRET` on Vercel only; callback `/api/connect/x/callback`. Posts with a link are refused in `post-input.ts` because they cost about 13 times more.
- `lib/connect/google-business.ts`: words and one picture. Not offered on client links until Google reviews the scope. Leave Data Access in Google Cloud alone while the YouTube review is open.
- `lib/connect/zernio-inbox.ts` and `/api/tiktok/inbox`: TikTok comments and messages in Inbox, kept for 50 seconds because Zernio allows 60 questions a minute.
- `lib/connect/buffer-tiktok.ts`: up to three more TikTok accounts on Buffer's free plan, posting only. `externalId` is `buffer:<channel>`; each row holds the Buffer key, encrypted. Brought in from `/settings/tiktok`.

## Results for TikTok and Google Business (2 January 2027)

`/api/tiktok/report` reads Zernio's metrics, unpaid counts only, and needs a Zernio connection (Buffer accounts give no numbers). `/api/google-business/report` reads Google's Business Profile Performance API, enabled on 2 January in the Google Cloud project `blizsocials-automations` (a day without a value is zero). Both feed Account growth and Client reports (`components/reports/channel-report.tsx`). Unknown is null, never zero.

## Buffer: TikTok and X (2 January 2027)

`lib/connect/buffer.ts` holds up to three accounts on Buffer's free plan, TikTok or X, posting only. Rows are `tiktok` or `x` with externalId `buffer:<channel id>`. Media is uploaded to Buffer first (`uploads.buffer.com/uploads/url`), because createPost takes only an uploaded number; the key needs asset write access. X through Buffer may carry links; X on our own API may not. Accounts are brought in at `/settings/tiktok` (`components/clients/buffer-accounts.tsx`, `/api/connect/buffer`).

Buffer tested with real posts on 2 January 2027: one picture on X and one video on TikTok, both for NHEA.
