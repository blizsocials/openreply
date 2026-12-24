-- Ads rules that suggest pausing a wasteful ad set; a person approves every pause. Additive only.
CREATE TABLE IF NOT EXISTS growth.ad_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  account_id text NOT NULL CHECK (account_id ~ '^act_[0-9]+$'),
  kind text NOT NULL CHECK (kind IN ('cost_per_result', 'spend_no_results')),
  threshold numeric NOT NULL CHECK (threshold > 0),
  window_days int NOT NULL DEFAULT 3 CHECK (window_days BETWEEN 1 AND 30),
  min_spend numeric NOT NULL DEFAULT 0 CHECK (min_spend >= 0),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_ad_rules_ws ON growth.ad_rules (workspace_id, account_id);

CREATE TABLE IF NOT EXISTS growth.ad_rule_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL REFERENCES growth.ad_rules(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  adset_id text NOT NULL CHECK (adset_id ~ '^[0-9]+$'),
  adset_name text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT '',
  spend numeric NOT NULL DEFAULT 0,
  results numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'paused', 'kept', 'failed', 'expired')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS growth_ad_rule_proposals_ws ON growth.ad_rule_proposals (workspace_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS growth_ad_rule_proposals_open ON growth.ad_rule_proposals (rule_id, adset_id) WHERE status = 'waiting';
