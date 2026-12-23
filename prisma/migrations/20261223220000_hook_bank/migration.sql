-- Hook Bank across many niches, and saved history (trend scans, hook batches). Additive only.
ALTER TABLE growth.hook_proofs ADD COLUMN IF NOT EXISTS niche text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS hook_proofs_bank ON growth.hook_proofs (workspace_id, hook_type, multiple DESC);

CREATE TABLE IF NOT EXISTS growth.trend_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  terms text[] NOT NULL DEFAULT '{}',
  results jsonb NOT NULL CHECK (jsonb_typeof(results) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trend_scans_account ON growth.trend_scans (workspace_id, instagram_account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS growth.hook_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  topic text NOT NULL CHECK (length(topic) <= 600),
  use_case text NOT NULL DEFAULT '',
  platform text NOT NULL DEFAULT '',
  hooks jsonb NOT NULL CHECK (jsonb_typeof(hooks) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hook_runs_account ON growth.hook_runs (workspace_id, instagram_account_id, created_at DESC);
