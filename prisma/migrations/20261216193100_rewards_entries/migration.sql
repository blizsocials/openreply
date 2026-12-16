-- Applied separately after the private access schema.
CREATE TABLE rewards.entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 campaign_id uuid NOT NULL,
 revision integer NOT NULL,
 email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email=lower(btrim(email))),
 dedupe_key text NOT NULL,
 proof text,
 feedback text,
 purchase_total bigint NOT NULL DEFAULT 0 CHECK (purchase_total>=0),
 state text NOT NULL CHECK (state IN ('joined','registered','pending','counted','checked_in','issued','redeemed')),
 reward text,
 code_hash text UNIQUE,
 expires_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (campaign_id,revision) REFERENCES rewards.revisions(campaign_id,revision),
 UNIQUE(campaign_id,revision,dedupe_key),
 CHECK ((state IN ('issued','redeemed'))=(code_hash IS NOT NULL AND expires_at IS NOT NULL))
);
CREATE UNIQUE INDEX rewards_entry_order ON rewards.entries(campaign_id, lower(proof)) WHERE proof IS NOT NULL;
REVOKE ALL ON rewards.entries FROM PUBLIC;

CREATE FUNCTION rewards.redeem(p_workspace text,p_user text,p_campaign uuid,p_hash text)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 WITH consumed AS (
  UPDATE rewards.entries e SET state='redeemed'
  FROM rewards.campaigns c
  WHERE c.id=e.campaign_id AND c.id=p_campaign AND c.workspace_id=p_workspace
    AND rewards.can_manage(p_workspace,p_user)
    AND e.code_hash=p_hash AND e.state='issued' AND e.expires_at>clock_timestamp()
  RETURNING 1
 ) SELECT EXISTS(SELECT 1 FROM consumed);
$$;
REVOKE ALL ON FUNCTION rewards.redeem(text,text,uuid,text) FROM PUBLIC;
