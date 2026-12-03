-- Cards for sale are normal products: one products row per card_listings row,
-- flagged with is_card / card_listing_id. The public shop catalogue excludes
-- is_card = 1 rows; cards are listed on shop.dicebastion.com/cards/ through
-- /api/products?cards=1 (and sold through the normal cart/checkout/POS flows,
-- because they are ordinary products rows).
-- card_listings stays the source of truth for card metadata and pricing;
-- imports and admin edits sync the linked products row (see
-- worker/src/card-listings.js syncListingToProduct).

-- May error if the column already exists on re-run; that is expected.
ALTER TABLE products ADD COLUMN is_card INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN card_listing_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_products_is_card ON products (is_card);
CREATE INDEX IF NOT EXISTS idx_products_card_listing_id ON products (card_listing_id);

-- Backfill: create a product row for every listing that does not have one yet.
-- Slug is "card-<listing id>", stable because dedupe_key is unique per listing.
INSERT INTO products (
  name, slug, description, price, currency, stock_quantity, image_url, category,
  summary, is_active, is_card, card_listing_id, catalog_status, cost_tracked,
  created_at, updated_at
)
SELECT
  l.name,
  'card-' || l.id,
  l.notes,
  COALESCE(l.ask_price_pence, 0),
  'GBP',
  MAX(0, MIN(250, l.quantity)),
  l.image_url,
  CASE WHEN l.set_name IS NOT NULL AND TRIM(l.set_name) != ''
       THEN 'Trading Cards, ' || TRIM(l.set_name)
       ELSE 'Trading Cards' END,
  CASE WHEN l.set_name IS NOT NULL AND TRIM(l.set_name) != ''
       THEN TRIM(l.set_name)
            || CASE WHEN l.collector_number IS NOT NULL AND TRIM(l.collector_number) != '' THEN ' · #' || TRIM(l.collector_number) ELSE '' END
            || CASE WHEN l.rarity IS NOT NULL AND TRIM(l.rarity) != '' THEN ' · ' || TRIM(l.rarity) ELSE '' END
            || CASE WHEN l.foil = 1 THEN ' · Foil' ELSE '' END
       ELSE NULL END,
  CASE WHEN l.is_active = 1 THEN 1 ELSE 0 END,
  1,
  l.id,
  'listed',
  0,
  l.created_at,
  l.updated_at
FROM card_listings l
WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.card_listing_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM products p2 WHERE p2.slug = 'card-' || l.id);

-- Cost basis for card stock: one FIFO batch per listing at the purchase price
-- converted to GBP (EUR at the default 0.85 GBP/EUR rate; other currencies cost
-- 0). Card products are cost_tracked so every sale records a stock_movements
-- row and the shop accounts recognise the revenue with cost of goods sold.
-- The JS sync (syncCardStockLot) applies the configured CARD_LISTINGS_GBP_PER_EUR
-- rate on the next import.
UPDATE products SET cost_tracked = 1 WHERE is_card = 1;

INSERT INTO stock_lots (product_id, received_date, supplier, quantity_received, quantity_remaining, unit_cost_pence, notes, created_at)
SELECT
  p.id,
  date('now'),
  'Card import',
  MAX(0, MIN(250, l.quantity)),
  MAX(0, MIN(250, l.quantity)),
  CASE
    WHEN UPPER(COALESCE(l.purchase_currency, 'GBP')) = 'GBP' THEN CAST(ROUND(COALESCE(l.purchase_price_major, 0) * 100) AS INTEGER)
    WHEN UPPER(COALESCE(l.purchase_currency, '')) = 'EUR' THEN CAST(ROUND(COALESCE(l.purchase_price_major, 0) * 85) AS INTEGER)
    ELSE 0
  END,
  'card_listing:' || l.id,
  strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM card_listings l
JOIN products p ON p.card_listing_id = l.id
WHERE NOT EXISTS (
  SELECT 1 FROM stock_lots sl WHERE sl.product_id = p.id AND sl.notes = 'card_listing:' || l.id
);
