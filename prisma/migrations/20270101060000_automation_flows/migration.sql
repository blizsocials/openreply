-- One automation system for every platform except Instagram (which keeps its own
-- campaign tables), plus Instagram's setup notes and saved ad plans.
-- Additive only: nothing existing is changed or removed.
CREATE TABLE IF NOT EXISTS growth.auto_flows (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('facebook','whatsapp','telegram','youtube','linkedin','threads','tiktok','x')),
  client_id text,
  connection_id text NOT NULL DEFAULT '',
  target_id text NOT NULL DEFAULT '',
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  mode text NOT NULL DEFAULT 'easy' CHECK (mode IN ('easy','detailed')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','on','paused')),
  note text NOT NULL DEFAULT '',
  built_by text NOT NULL DEFAULT '',
  activated_at timestamptz,
  checked_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_auto_flows_ws ON growth.auto_flows (workspace_id, platform, status);
CREATE INDEX IF NOT EXISTS growth_auto_flows_target ON growth.auto_flows (platform, target_id) WHERE status = 'on';

-- Where each person is in a conversation.
CREATE TABLE IF NOT EXISTS growth.auto_sessions (
  flow_id text NOT NULL REFERENCES growth.auto_flows(id) ON DELETE CASCADE,
  person text NOT NULL,
  person_name text NOT NULL DEFAULT '',
  step jsonb NOT NULL DEFAULT '{}'::jsonb,
  human boolean NOT NULL DEFAULT false,
  reminder boolean NOT NULL DEFAULT false,
  nudge_at timestamptz,
  nudged boolean NOT NULL DEFAULT false,
  last_in_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (flow_id, person)
);
CREATE INDEX IF NOT EXISTS growth_auto_sessions_nudge ON growth.auto_sessions (nudge_at) WHERE nudge_at IS NOT NULL AND nudged = false;

-- Everything an automation did, and replies waiting for a person.
CREATE TABLE IF NOT EXISTS growth.auto_runs (
  id bigserial PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  flow_id text NOT NULL REFERENCES growth.auto_flows(id) ON DELETE CASCADE,
  event_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('public','private','step','nudge','reminder','handover','desk','hidden')),
  person text NOT NULL DEFAULT '',
  person_name text NOT NULL DEFAULT '',
  in_text text NOT NULL DEFAULT '',
  out_text text NOT NULL DEFAULT '',
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','sent','failed','waiting','dismissed')),
  error text NOT NULL DEFAULT '',
  send_after timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (flow_id, event_id, kind)
);
CREATE INDEX IF NOT EXISTS growth_auto_runs_flow ON growth.auto_runs (flow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS growth_auto_runs_waiting ON growth.auto_runs (workspace_id, status, created_at DESC) WHERE status = 'waiting';

-- People who asked in words nobody added. scope_id is a flow or an Instagram campaign.
CREATE TABLE IF NOT EXISTS growth.auto_missed (
  id bigserial PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  platform text NOT NULL,
  scope_id text NOT NULL,
  event_id text NOT NULL,
  person text NOT NULL DEFAULT '',
  text text NOT NULL DEFAULT '',
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope_id, event_id)
);
CREATE INDEX IF NOT EXISTS growth_auto_missed_scope ON growth.auto_missed (scope_id, done, created_at DESC);

-- Instagram campaigns keep their own table; their approval state lives here.
CREATE TABLE IF NOT EXISTS growth.auto_instagram (
  automation_id text PRIMARY KEY REFERENCES public."Automation"(id) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  review text NOT NULL DEFAULT '' CHECK (review IN ('','waiting','sent_back')),
  note text NOT NULL DEFAULT '',
  built_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS growth.ad_plans (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  network text NOT NULL CHECK (network IN ('meta','google','tiktok','snapchat','pinterest')),
  account_id text NOT NULL DEFAULT '',
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  mode text NOT NULL DEFAULT 'easy' CHECK (mode IN ('easy','detailed')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','creating','created','on')),
  campaign_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_ad_plans_ws ON growth.ad_plans (workspace_id, network, updated_at DESC);

CREATE TABLE IF NOT EXISTS growth.ad_budgets (
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  account_id text NOT NULL CHECK (account_id ~ '^act_[0-9]+$'),
  monthly numeric NOT NULL CHECK (monthly > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, account_id)
);

-- Competitors to watch in the public ad libraries, and ad ideas worth copying
-- the thinking of. account_id ties them to one client, or is empty for all.
CREATE TABLE IF NOT EXISTS growth.ad_rivals (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  account_id text NOT NULL DEFAULT '',
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  website text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT 'NG' CHECK (country ~ '^([A-Z]{2}|ALL)$'),
  checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_ad_rivals_ws ON growth.ad_rivals (workspace_id, account_id);

CREATE TABLE IF NOT EXISTS growth.ad_ideas (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  account_id text NOT NULL DEFAULT '',
  rival_id text REFERENCES growth.ad_rivals(id) ON DELETE SET NULL,
  network text NOT NULL DEFAULT 'meta',
  brand text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  hook text NOT NULL DEFAULT '',
  offer text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT '',
  lesson text NOT NULL DEFAULT '',
  running_since date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_ad_ideas_ws ON growth.ad_ideas (workspace_id, account_id, created_at DESC);

-- Bring the earlier keyword rules across so nothing saved is lost. The old
-- tables stay as they are.
INSERT INTO growth.auto_flows (id, workspace_id, platform, client_id, connection_id, target_id, name, mode, config, status, activated_at, created_at)
SELECT r.id, r.workspace_id, 'facebook', r.instagram_account_id, r.instagram_account_id, r.page_id, r.name, 'easy',
  jsonb_build_object('trigger', jsonb_build_object('kind', r.kind, 'scope', CASE WHEN r.post_id IS NULL THEN 'any' ELSE 'post' END, 'postId', r.post_id, 'words', jsonb_build_array(r.keyword)), 'message', jsonb_build_object('text', r.reply_text)),
  CASE WHEN r.active THEN 'on' ELSE 'draft' END, r.activated_at, r.created_at
FROM growth.facebook_automation_rules r ON CONFLICT (id) DO NOTHING;
INSERT INTO growth.auto_flows (id, workspace_id, platform, client_id, connection_id, target_id, name, mode, config, status, activated_at, created_at)
SELECT r.id, r.workspace_id, 'telegram', c."instagramAccountId", r.connection_id, r.connection_id, r.name, 'easy',
  jsonb_build_object('trigger', jsonb_build_object('kind', 'message', 'scope', 'any', 'words', jsonb_build_array(r.keyword)), 'message', jsonb_build_object('text', r.reply_text)),
  CASE WHEN r.active THEN 'on' ELSE 'draft' END, r.activated_at, r.created_at
FROM growth.telegram_automation_rules r LEFT JOIN public."SocialConnection" c ON c.id = r.connection_id ON CONFLICT (id) DO NOTHING;
