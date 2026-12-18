-- Tracking links for ambassadors, creators, bio links and broadcasts.
CREATE TABLE IF NOT EXISTS rewards.links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  client_id uuid NULL REFERENCES rewards.clients(id) ON DELETE SET NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,47}$'),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 80),
  channel text NOT NULL DEFAULT 'Other' CHECK (length(channel) BETWEEN 1 AND 40),
  target text NOT NULL CHECK (target ~ '^(https://|/)' AND length(target) <= 600),
  campaign_id uuid NULL REFERENCES rewards.campaigns(id) ON DELETE SET NULL,
  ref_code text NULL,
  source_campaign_id uuid NULL REFERENCES rewards.campaigns(id) ON DELETE SET NULL,
  payout_per_sale integer NOT NULL DEFAULT 0 CHECK (payout_per_sale >= 0),
  paid_total integer NOT NULL DEFAULT 0 CHECK (paid_total >= 0),
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS links_workspace_idx ON rewards.links(workspace_id);
CREATE UNIQUE INDEX IF NOT EXISTS links_ref_idx ON rewards.links(ref_code) WHERE ref_code IS NOT NULL;
CREATE TABLE IF NOT EXISTS rewards.link_clicks (
  link_id uuid NOT NULL REFERENCES rewards.links(id) ON DELETE CASCADE,
  day date NOT NULL,
  n integer NOT NULL DEFAULT 0 CHECK (n >= 0),
  PRIMARY KEY (link_id, day)
);
REVOKE ALL ON rewards.links FROM PUBLIC;
REVOKE ALL ON rewards.link_clicks FROM PUBLIC;
