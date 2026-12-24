-- Telegram incoming messages for the team inbox, collected by the worker from each connected bot. Additive only.
CREATE TABLE IF NOT EXISTS growth.telegram_messages (
  id bigserial PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public."Workspace"(id) ON DELETE CASCADE,
  connection_id text NOT NULL,
  chat_id text NOT NULL,
  chat_title text NOT NULL DEFAULT '',
  chat_type text NOT NULL DEFAULT '',
  message_id bigint NOT NULL,
  reply_to bigint,
  from_name text NOT NULL DEFAULT '',
  from_username text NOT NULL DEFAULT '',
  text text NOT NULL DEFAULT '' CHECK (length(text) <= 4096),
  direction text NOT NULL DEFAULT 'in' CHECK (direction IN ('in', 'out')),
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS growth_telegram_messages_ws ON growth.telegram_messages (workspace_id, sent_at DESC);

CREATE TABLE IF NOT EXISTS growth.telegram_offsets (
  connection_id text PRIMARY KEY,
  next_update bigint NOT NULL DEFAULT 0,
  last_error text NOT NULL DEFAULT '',
  checked_at timestamptz NOT NULL DEFAULT now()
);
