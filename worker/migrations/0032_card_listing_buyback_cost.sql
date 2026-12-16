-- Link card listings to the buyback case item they came from, and store the
-- allocated cost in GBP pence. The cost is the case's store credit split
-- across the items by their quoted value (same allocation as invoice lines).

ALTER TABLE card_listings ADD COLUMN buyback_case_item_id INTEGER;
ALTER TABLE card_listings ADD COLUMN cost_pence INTEGER;

CREATE INDEX IF NOT EXISTS idx_card_listings_buyback_item ON card_listings(buyback_case_item_id);
