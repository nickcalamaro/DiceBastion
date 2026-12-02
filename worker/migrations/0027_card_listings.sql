-- Cards listed for sale on the shop (imported from ManaBox CSV exports via the
-- smart mailbox or the admin import endpoint). One row per physical stack/line.
-- Prices in integer pence (GBP) for ask_price_pence; purchase price kept raw
-- with its original currency for reference.

CREATE TABLE IF NOT EXISTS card_listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedupe_key TEXT NOT NULL UNIQUE,
  manabox_id TEXT,
  scryfall_id TEXT,
  name TEXT NOT NULL,
  set_code TEXT,
  set_name TEXT,
  collector_number TEXT,
  foil INTEGER NOT NULL DEFAULT 0,
  rarity TEXT,
  condition TEXT NOT NULL DEFAULT 'NM',
  language TEXT NOT NULL DEFAULT 'EN',
  quantity INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  purchase_price_major REAL,
  purchase_currency TEXT,
  ask_price_pence INTEGER,
  ask_price_locked INTEGER NOT NULL DEFAULT 0,
  image_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'email_import',
  import_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_card_listings_active ON card_listings (is_active, name);
CREATE INDEX IF NOT EXISTS idx_card_listings_scryfall ON card_listings (scryfall_id);

-- Audit trail for every smart-mailbox / admin import.
CREATE TABLE IF NOT EXISTS card_listing_imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender TEXT,
  recipient TEXT,
  subject TEXT,
  channel TEXT NOT NULL DEFAULT 'email',
  file_names TEXT,
  rows_seen INTEGER NOT NULL DEFAULT 0,
  rows_upserted INTEGER NOT NULL DEFAULT 0,
  rows_skipped INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok',
  errors TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
