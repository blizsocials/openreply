-- Mercy weekly coaching: lessons drawn from real conversations, applied only when staff approve. Additive only.
CREATE SCHEMA IF NOT EXISTS growth;
CREATE TABLE IF NOT EXISTS growth.mercy_coaching (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  report jsonb NOT NULL CHECK (jsonb_typeof(report) = 'object'),
  applied jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_mercy_coaching_account ON growth.mercy_coaching (workspace_id, instagram_account_id, created_at DESC);

-- Clients approve or comment on their weekly content plan from the portal.
ALTER TABLE growth.plans
  ADD COLUMN IF NOT EXISTS client_status text CHECK (client_status IN ('approved','changes')),
  ADD COLUMN IF NOT EXISTS client_note text CHECK (length(client_note) <= 2000),
  ADD COLUMN IF NOT EXISTS decided_at timestamptz;
