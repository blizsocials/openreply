-- Additive staging migration for the Automations Postgres database.
-- Apply only through the reviewed release. Public callers use constrained web routes.
BEGIN;
CREATE SCHEMA rewards;
REVOKE ALL ON SCHEMA rewards FROM PUBLIC;

CREATE TABLE rewards.staff (
  workspace_id text NOT NULL,
  user_id text NOT NULL,
  PRIMARY KEY (workspace_id, user_id),
  FOREIGN KEY (workspace_id, user_id) REFERENCES public."WorkspaceMember" ("workspaceId", "userId") ON DELETE CASCADE
);
CREATE TABLE rewards.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  UNIQUE (workspace_id, id)
);
CREATE TABLE rewards.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL,
  client_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  FOREIGN KEY (workspace_id, client_id) REFERENCES rewards.clients(workspace_id, id)
);
CREATE TABLE rewards.revisions (
  campaign_id uuid NOT NULL REFERENCES rewards.campaigns(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  customer_page jsonb NOT NULL CHECK (jsonb_typeof(customer_page) = 'object'),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','in_review','approved','changes_requested')),
  review_hash text UNIQUE CHECK (review_hash ~ '^[0-9a-f]{64}$'),
  review_expires_at timestamptz,
  decision_at timestamptz,
  client_note text CHECK (length(client_note) <= 2000),
  PRIMARY KEY (campaign_id, revision),
  CHECK ((state = 'in_review') = (review_hash IS NOT NULL AND review_expires_at IS NOT NULL))
);
CREATE TABLE rewards.publications (
  campaign_id uuid PRIMARY KEY,
  revision integer NOT NULL,
  public_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  published_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (campaign_id, revision) REFERENCES rewards.revisions(campaign_id, revision)
);
CREATE TABLE rewards.signups (
  campaign_id uuid NOT NULL,
  revision integer NOT NULL,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(btrim(email))),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, revision, email),
  FOREIGN KEY (campaign_id, revision) REFERENCES rewards.revisions(campaign_id, revision)
);

-- The application must take p_user from the verified Automations session.
-- Posting a workspace ID alone can never grant access.
CREATE FUNCTION rewards.can_manage(p_workspace text, p_user text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM rewards.staff WHERE workspace_id = p_workspace AND user_id = p_user);
$$;

-- A decision consumes exactly one expiring, revision-specific link atomically.
CREATE FUNCTION rewards.decide(p_hash text, p_approve boolean, p_note text)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
 WITH decision AS (
   UPDATE rewards.revisions
   SET state = CASE WHEN p_approve THEN 'approved' ELSE 'changes_requested' END,
       review_hash = NULL, review_expires_at = NULL,
       decision_at = clock_timestamp(), client_note = nullif(btrim(p_note), '')
   WHERE review_hash = p_hash AND review_expires_at > clock_timestamp()
     AND state = 'in_review' AND p_approve IS NOT NULL
     AND coalesce(length(p_note), 0) <= 2000
     AND (p_approve OR coalesce(length(btrim(p_note)), 0) > 0)
   RETURNING 1
 )
 SELECT EXISTS (SELECT 1 FROM decision);
$$;

CREATE FUNCTION rewards.publish(p_workspace text, p_user text, p_campaign uuid, p_revision integer)
RETURNS uuid LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
 INSERT INTO rewards.publications (campaign_id, revision)
 SELECT r.campaign_id, r.revision FROM rewards.revisions r
 JOIN rewards.campaigns c ON c.id = r.campaign_id
 WHERE c.id = p_campaign AND c.workspace_id = p_workspace
   AND rewards.can_manage(p_workspace, p_user)
   AND r.revision = p_revision AND r.state = 'approved'
   AND NOT EXISTS (SELECT 1 FROM rewards.revisions newer WHERE newer.campaign_id = c.id AND newer.revision > r.revision)
 ON CONFLICT (campaign_id) DO UPDATE
 SET revision = EXCLUDED.revision, published_at = clock_timestamp()
 WHERE rewards.publications.revision <= EXCLUDED.revision
 RETURNING public_key;
$$;
REVOKE ALL ON ALL TABLES IN SCHEMA rewards FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA rewards FROM PUBLIC;
COMMIT;
