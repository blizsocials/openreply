-- Monthly campaign ideas per client (Content studio, Campaigns). Additive only.
CREATE TABLE IF NOT EXISTS growth.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  month date NOT NULL,
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','chosen','running','done','dropped')),
  pick_key text CHECK (pick_key IS NULL OR length(pick_key) <= 80),
  campaign jsonb NOT NULL CHECK (jsonb_typeof(campaign) = 'object'),
  plan_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_campaigns_account ON growth.campaigns (workspace_id, instagram_account_id, month DESC);
CREATE UNIQUE INDEX IF NOT EXISTS growth_campaigns_pick ON growth.campaigns (workspace_id, instagram_account_id, pick_key) WHERE pick_key IS NOT NULL;
