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
