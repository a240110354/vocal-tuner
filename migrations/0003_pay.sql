-- 0003_pay: the payment path's own tables (backend contract).
-- shipsite_sessions: sign-in sessions (id, token_hash = the token's SHA-256
-- hex, user_sub, user_email, expires_at as an ISO time).
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  user_sub TEXT NOT NULL,
  user_email TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON shipsite_sessions(token_hash);

-- pay_orders: every checkout the Worker opens, and what became of it. A row is
-- written before the redirect to the provider, so an order exists even when the
-- buyer never comes back. Guest buyers carry buyer_ref (the signed cookie
-- value's id part) instead of an account subject; signing in with the same
-- email claims the order for the account (user_sub filled then).
CREATE TABLE IF NOT EXISTS pay_orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'waffo',
  mode TEXT NOT NULL,
  project_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  status TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  merchant_reference TEXT UNIQUE,
  provider_order_id TEXT,
  provider_customer_email TEXT,
  user_sub TEXT,
  buyer_ref TEXT,
  store_id TEXT,
  granted_at TEXT,
  ended_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pay_orders_provider_order ON pay_orders(provider, provider_order_id);
CREATE INDEX IF NOT EXISTS idx_pay_orders_buyer ON pay_orders(buyer_ref, status);

-- usage_allowances: the metered cloud tuned minutes, computed server-side.
-- period is a calendar month ("2026-12") for the monthly allowances, or
-- "pass:<order id>" for a 30-Day Pass's own 30-day window.
CREATE TABLE IF NOT EXISTS usage_allowances (
  subject TEXT NOT NULL,
  period TEXT NOT NULL,
  tier TEXT NOT NULL,
  used_minutes REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (subject, period)
);
