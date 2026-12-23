-- Results loop: each published post's real numbers, tagged with its hook type,
-- so the Production Suite learns which hooks win for each client. Additive only.
CREATE TABLE IF NOT EXISTS growth.post_results (
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  media_id text NOT NULL CHECK (length(media_id) <= 100),
  permalink text NOT NULL DEFAULT '',
  opening text NOT NULL DEFAULT '' CHECK (length(opening) <= 300),
  media_type text NOT NULL DEFAULT '',
  published_at timestamptz,
  views bigint, reach bigint, likes bigint, comments bigint, saves bigint, shares bigint,
  avg_watch_ms bigint,
  hook_type text NOT NULL DEFAULT '',
  hook_source text NOT NULL DEFAULT '' CHECK (hook_source IN ('', 'draft', 'caption')),
  draft_id uuid,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, instagram_account_id, media_id)
);
CREATE INDEX IF NOT EXISTS post_results_account ON growth.post_results (workspace_id, instagram_account_id, published_at DESC);
