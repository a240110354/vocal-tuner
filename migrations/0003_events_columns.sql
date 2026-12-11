-- 0003_events_columns: the events contract's timestamp (owner-accounts.md,
-- "Events"): occurred_at is the Worker's own time at the moment of insert —
-- the funnel reads it, never the visitor's clock. This site runs "aggregate"
-- privacy, so no session id column exists and none is ever stored.
ALTER TABLE shipsite_events ADD COLUMN occurred_at TEXT;

-- The funnel reads events in time order (owner-accounts.md, "Events").
CREATE INDEX IF NOT EXISTS idx_events_occurred ON shipsite_events(occurred_at);
