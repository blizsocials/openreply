-- Rewards clients linked to Automations clients, rule settings; Growth Studio (brand voice, weekly plans). Additive only.
ALTER TABLE rewards.clients ADD COLUMN IF NOT EXISTS instagram_account_id text;
CREATE INDEX IF NOT EXISTS rewards_clients_account ON rewards.clients (workspace_id, instagram_account_id);

CREATE SCHEMA IF NOT EXISTS growth;
REVOKE ALL ON SCHEMA growth FROM PUBLIC;

CREATE TABLE IF NOT EXISTS growth.voices (
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  profile jsonb NOT NULL CHECK (jsonb_typeof(profile) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, instagram_account_id)
);

CREATE TABLE IF NOT EXISTS growth.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  week_of date NOT NULL,
  brief text NOT NULL DEFAULT '' CHECK (length(brief) <= 2000),
  posts jsonb NOT NULL CHECK (jsonb_typeof(posts) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_plans_account ON growth.plans (workspace_id, instagram_account_id, created_at DESC);
