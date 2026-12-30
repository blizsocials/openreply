CREATE TABLE IF NOT EXISTS growth.facebook_automation_rules (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL REFERENCES public."InstagramAccount"(id) ON DELETE CASCADE,
  page_id text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  kind text NOT NULL CHECK (kind IN ('comment', 'message')),
  post_id text,
  keyword text NOT NULL CHECK (length(keyword) BETWEEN 2 AND 80),
  reply_text text NOT NULL CHECK (length(reply_text) BETWEEN 1 AND 2000),
  active boolean NOT NULL DEFAULT false,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_fb_rules_page ON growth.facebook_automation_rules (page_id, kind, active);
CREATE INDEX IF NOT EXISTS growth_fb_rules_ws ON growth.facebook_automation_rules (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS growth.facebook_automation_events (
  id bigserial PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  page_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('comment', 'message')),
  post_id text,
  event_id text NOT NULL,
  sender_id text NOT NULL,
  message_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (page_id, kind, event_id)
);
CREATE INDEX IF NOT EXISTS growth_fb_events_pending ON growth.facebook_automation_events (created_at ASC) WHERE processed_at IS NULL;

CREATE TABLE IF NOT EXISTS growth.facebook_automation_deliveries (
  id bigserial PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  rule_id text NOT NULL REFERENCES growth.facebook_automation_rules(id) ON DELETE CASCADE,
  event_id bigint NOT NULL REFERENCES growth.facebook_automation_events(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('processing', 'sent', 'failed')),
  error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (event_id)
);
CREATE INDEX IF NOT EXISTS growth_fb_deliveries_ws ON growth.facebook_automation_deliveries (workspace_id, created_at DESC);
