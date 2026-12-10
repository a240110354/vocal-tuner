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
