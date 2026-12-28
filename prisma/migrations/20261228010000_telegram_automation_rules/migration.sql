-- A private-chat keyword reply is a deliberate, per-client activation.
CREATE TABLE IF NOT EXISTS growth.telegram_automation_rules (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  connection_id text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  keyword text NOT NULL CHECK (length(keyword) BETWEEN 2 AND 80),
  reply_text text NOT NULL CHECK (length(reply_text) BETWEEN 1 AND 4096),
  active boolean NOT NULL DEFAULT false,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_tg_rules_active ON growth.telegram_automation_rules (connection_id, active);

CREATE TABLE IF NOT EXISTS growth.telegram_automation_deliveries (
  id bigserial PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  rule_id text NOT NULL REFERENCES growth.telegram_automation_rules(id) ON DELETE CASCADE,
  connection_id text NOT NULL,
  chat_id text NOT NULL,
  message_id bigint NOT NULL,
  status text NOT NULL CHECK (status IN ('processing', 'sent', 'failed')),
  error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (connection_id, chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS growth_tg_deliveries_ws ON growth.telegram_automation_deliveries (workspace_id, created_at DESC);
