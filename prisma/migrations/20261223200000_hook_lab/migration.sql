-- Hook Lab: evidence-based hooks. Proof library (outlier videos and posts with
-- their numbers), the team's own frameworks, per-client niche settings and
-- saved scripts (later linked to posts to learn from results). Additive only.
CREATE SCHEMA IF NOT EXISTS growth;

CREATE TABLE IF NOT EXISTS growth.hook_settings (
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  niche text NOT NULL DEFAULT '' CHECK (length(niche) <= 200),
  keywords text[] NOT NULL DEFAULT '{}',
  region text NOT NULL DEFAULT 'NG' CHECK (length(region) <= 2),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, instagram_account_id)
);

CREATE TABLE IF NOT EXISTS growth.hook_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text,
  source text NOT NULL CHECK (source IN ('youtube','instagram','tiktok','manual')),
  url text NOT NULL CHECK (length(url) <= 600),
  creator text NOT NULL DEFAULT '' CHECK (length(creator) <= 200),
  title text NOT NULL DEFAULT '' CHECK (length(title) <= 600),
  hook_text text NOT NULL DEFAULT '' CHECK (length(hook_text) <= 600),
  on_screen text NOT NULL DEFAULT '' CHECK (length(on_screen) <= 300),
  visual text NOT NULL DEFAULT '' CHECK (length(visual) <= 600),
  hook_type text NOT NULL DEFAULT '' CHECK (length(hook_type) <= 40),
  mechanism text NOT NULL DEFAULT '' CHECK (length(mechanism) <= 600),
  metric text NOT NULL DEFAULT 'views' CHECK (metric IN ('views','likes','engagement')),
  value bigint NOT NULL DEFAULT 0,
  baseline bigint NOT NULL DEFAULT 0,
  multiple numeric(8,2) NOT NULL DEFAULT 0,
  published_at timestamptz,
  analysed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, url)
);
CREATE INDEX IF NOT EXISTS hook_proofs_rank ON growth.hook_proofs (workspace_id, instagram_account_id, multiple DESC);

CREATE TABLE IF NOT EXISTS growth.hook_frameworks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  pattern text NOT NULL CHECK (length(pattern) BETWEEN 1 AND 1500),
  example text NOT NULL DEFAULT '' CHECK (length(example) <= 1000),
  source text NOT NULL DEFAULT '' CHECK (length(source) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hook_frameworks_ws ON growth.hook_frameworks (workspace_id, created_at);

CREATE TABLE IF NOT EXISTS growth.hook_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  instagram_account_id text NOT NULL,
  topic text NOT NULL CHECK (length(topic) <= 600),
  platform text NOT NULL DEFAULT 'reels',
  hook jsonb NOT NULL CHECK (jsonb_typeof(hook) = 'object'),
  script jsonb CHECK (script IS NULL OR jsonb_typeof(script) = 'object'),
  score int NOT NULL DEFAULT 0,
  scheduled_post_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hook_drafts_account ON growth.hook_drafts (workspace_id, instagram_account_id, created_at DESC);

-- Viral creators: only channels whose typical (median) video is huge, measured
-- from their last 20 uploads, plus the repeatable playbook studied from them.
CREATE TABLE IF NOT EXISTS growth.viral_creators (
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  platform text NOT NULL DEFAULT 'youtube',
  channel_id text NOT NULL CHECK (length(channel_id) <= 100),
  name text NOT NULL DEFAULT '' CHECK (length(name) <= 200),
  handle text NOT NULL DEFAULT '' CHECK (length(handle) <= 200),
  subscribers bigint NOT NULL DEFAULT 0,
  median_views bigint NOT NULL DEFAULT 0,
  hit_rate numeric(5,2) NOT NULL DEFAULT 0,
  videos_checked int NOT NULL DEFAULT 0,
  cadence_days numeric(6,2) NOT NULL DEFAULT 0,
  sample jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sample) = 'array'),
  playbook jsonb CHECK (playbook IS NULL OR jsonb_typeof(playbook) = 'object'),
  niche text NOT NULL DEFAULT '' CHECK (length(niche) <= 200),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, platform, channel_id)
);
CREATE INDEX IF NOT EXISTS viral_creators_rank ON growth.viral_creators (workspace_id, median_views DESC);
