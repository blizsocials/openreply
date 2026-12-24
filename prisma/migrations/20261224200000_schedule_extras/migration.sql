-- Schedule: per-platform extras, tags, team note and evergreen repeats. Additive only.
ALTER TABLE "ScheduledPost" ADD COLUMN "platformSettings" JSONB;
ALTER TABLE "ScheduledPost" ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ScheduledPost" ADD COLUMN "teamNote" TEXT;
ALTER TABLE "ScheduledPost" ADD COLUMN "repeatEveryDays" INTEGER;
ALTER TABLE "ScheduledPost" ADD COLUMN "repeatUntil" TIMESTAMP(3);
ALTER TABLE "ScheduledPost" ADD COLUMN "repeatOfId" TEXT;
ALTER TABLE "ScheduledPost" ADD COLUMN "planId" TEXT;

-- Inbox: team labels on a conversation (Lead, Complaint, Order...).
ALTER TABLE "InboxThreadState" ADD COLUMN "labels" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Per-client settings such as time zone.
CREATE TABLE "ClientSetting" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "timeZone" TEXT,
    "settings" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientSetting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClientSetting_workspaceId_clientKey_key" ON "ClientSetting"("workspaceId", "clientKey");

-- Growth Studio plans can cover a week or a month. drafted_at records when the
-- plan's posts were added to Schedule as drafts, so that only ever happens once.
ALTER TABLE growth.plans
  ADD COLUMN IF NOT EXISTS period text NOT NULL DEFAULT 'week' CHECK (period IN ('week','month')),
  ADD COLUMN IF NOT EXISTS drafted_at timestamptz,
  -- The client's optional reaction to each planned post, by position: {"3": {"reaction": "like"|"change", "note": "..."}}.
  ADD COLUMN IF NOT EXISTS post_feedback jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Trending now: fast-rising trends the AI judged a fit for one client's brand,
-- with how that brand would do it. The team sends them to the client, who
-- answers yes or no in their portal; a yes becomes an urgent Schedule draft.
CREATE TABLE IF NOT EXISTS growth.trend_pitches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  source_id text NOT NULL CHECK (length(source_id) <= 200),
  title text NOT NULL CHECK (length(title) <= 300),
  url text NOT NULL DEFAULT '' CHECK (length(url) <= 600),
  channel text NOT NULL DEFAULT '' CHECK (length(channel) <= 200),
  views bigint,
  per_hour bigint,
  fit int NOT NULL DEFAULT 0 CHECK (fit BETWEEN 0 AND 100),
  why text NOT NULL DEFAULT '' CHECK (length(why) <= 600),
  idea text NOT NULL DEFAULT '' CHECK (length(idea) <= 1200),
  caption text NOT NULL DEFAULT '' CHECK (length(caption) <= 2200),
  added_by text NOT NULL DEFAULT 'scan' CHECK (added_by IN ('scan', 'team')),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'sent', 'accepted', 'declined', 'dismissed', 'drafted')),
  client_note text CHECK (length(client_note) <= 1000),
  sent_at timestamptz,
  decided_at timestamptz,
  post_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, instagram_account_id, source_id)
);
CREATE INDEX IF NOT EXISTS trend_pitches_account ON growth.trend_pitches (workspace_id, instagram_account_id, created_at DESC);
