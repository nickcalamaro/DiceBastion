-- Sender whitelist for the cards smart mailbox (email + MailerSend webhook
-- ingress). Managed via admin endpoints; never exposed publicly.
-- If at least one active row exists, only those senders may import.
-- Seeded with the owner address.

CREATE TABLE IF NOT EXISTS card_listing_senders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1,
  added_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO card_listing_senders (email, added_by) VALUES ('ncalamaro@gmail.com', 'seed');
