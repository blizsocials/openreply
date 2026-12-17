-- Rewards growth features: richer contact capture, advocates with personal links, page views. Additive only.
ALTER TABLE rewards.entries
  ADD COLUMN IF NOT EXISTS name text CHECK (length(name) <= 120),
  ADD COLUMN IF NOT EXISTS phone text CHECK (phone ~ '^[0-9]{7,15}$'),
  ADD COLUMN IF NOT EXISTS company text CHECK (length(company) <= 160),
  ADD COLUMN IF NOT EXISTS answers jsonb CHECK (answers IS NULL OR jsonb_typeof(answers) = 'object'),
  ADD COLUMN IF NOT EXISTS ref_code text UNIQUE CHECK (ref_code ~ '^[A-Za-z0-9_-]{6,16}$'),
  ADD COLUMN IF NOT EXISTS referred_by text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

ALTER TABLE rewards.entries DROP CONSTRAINT IF EXISTS entries_state_check;
ALTER TABLE rewards.entries ADD CONSTRAINT entries_state_check
  CHECK (state IN ('joined','registered','pending','counted','checked_in','issued','redeemed','advocate','confirmed'));

CREATE INDEX IF NOT EXISTS rewards_entries_campaign_created ON rewards.entries (campaign_id, created_at);
CREATE INDEX IF NOT EXISTS rewards_entries_referred ON rewards.entries (campaign_id, referred_by) WHERE referred_by IS NOT NULL;

CREATE TABLE IF NOT EXISTS rewards.views (
  campaign_id uuid NOT NULL REFERENCES rewards.campaigns(id) ON DELETE CASCADE,
  day date NOT NULL,
  n integer NOT NULL DEFAULT 0 CHECK (n >= 0),
  PRIMARY KEY (campaign_id, day)
);
REVOKE ALL ON rewards.views FROM PUBLIC;
