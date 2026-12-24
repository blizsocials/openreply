-- Monthly client reports appear in the client portal only after the team approves them. Additive only.
CREATE TABLE IF NOT EXISTS growth.report_approvals (
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  month text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  summary text NOT NULL DEFAULT '' CHECK (length(summary) <= 4000),
  approved_by text NOT NULL DEFAULT '' CHECK (length(approved_by) <= 200),
  approved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instagram_account_id, month)
);
CREATE INDEX IF NOT EXISTS growth_report_approvals_ws ON growth.report_approvals (workspace_id, month DESC);
