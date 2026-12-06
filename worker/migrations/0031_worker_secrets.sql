-- Key/value store for worker-managed secrets that must survive rotation, e.g. the
-- SumUp refresh token. The payments worker (payments-worker/src/index.ts) persists the
-- rotated refresh token here on every grant_type=refresh_token exchange, because SumUp
-- invalidates the presented refresh token and returns a new one. The static
-- SUMUP_REFRESH_TOKEN secret is only the bootstrap value.
-- The payments worker also creates this table lazily (CREATE TABLE IF NOT EXISTS), so
-- re-running this migration is safe.

CREATE TABLE IF NOT EXISTS worker_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
