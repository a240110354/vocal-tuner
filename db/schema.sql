-- db/schema.sql: the site's D1 schema as the smoke checker applies it.
-- Keep in sync with migrations/0001_init.sql, 0002_subscriptions.sql, 0003_events_columns.sql.
-- 0001_init: the site's own D1 tables.
-- saved_sessions: the Practice tier's saved session history (backend contract
-- 0001_saved_sessions); rows are owned by the signed-in Google subject.
CREATE TABLE saved_sessions (
  id TEXT PRIMARY KEY,
  user_subject TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('tuner','range_test','phrase')),
  note TEXT,
  range_json TEXT,
  cents_trace_json TEXT,
  created_at TEXT NOT NULL,
  period TEXT NOT NULL
);
CREATE INDEX idx_sessions_user_period ON saved_sessions(user_subject, period);
CREATE INDEX idx_sessions_user_created ON saved_sessions(user_subject, created_at DESC);

-- shipsite_contact_messages: the contact form's inbox (platform shape).
CREATE TABLE shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  created_at TEXT NOT NULL
);

-- shipsite_contact_rate: per-visitor daily rate limit for the contact form.
CREATE TABLE shipsite_contact_rate (
  visitor TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (visitor, day)
);

-- shipsite_events: first-party analytics events (/_site/events).
CREATE TABLE shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props_json TEXT,
  created_at TEXT NOT NULL
);
-- 0002_subscriptions: the pay path's own entitlement table. The Practice tier's
-- saved-session allowance (60/month vs free 1) is computed server-side from
-- these rows, never from the client.
CREATE TABLE IF NOT EXISTS shipsite_subscriptions (
  id TEXT PRIMARY KEY,
  user_subject TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'stripe',
  subscription_id TEXT,
  price_id TEXT,
  plan TEXT NOT NULL,
  status TEXT NOT NULL,
  period_start TEXT,
  period_end TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subs_user ON shipsite_subscriptions(user_subject, status);
-- 0003_events_columns: the events contract's timestamp (owner-accounts.md,
-- "Events"): occurred_at is the Worker's own time at the moment of insert —
-- the funnel reads it, never the visitor's clock. This site runs "aggregate"
-- privacy, so no session id column exists and none is ever stored.
ALTER TABLE shipsite_events ADD COLUMN occurred_at TEXT;

-- The funnel reads events in time order (owner-accounts.md, "Events").
CREATE INDEX IF NOT EXISTS idx_events_occurred ON shipsite_events(occurred_at);
