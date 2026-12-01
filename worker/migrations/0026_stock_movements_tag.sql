-- Write-offs are tagged into buckets (events, damaged goods, ...) instead of linking to a
-- specific event. Event expenses are one bucket in the accounts (category event_costs / event_goods).

ALTER TABLE stock_movements ADD COLUMN tag TEXT;

-- Backfill tags for existing write-offs from their reason text.
UPDATE stock_movements
SET tag = 'events'
WHERE movement_type = 'write_off'
  AND (reason LIKE 'Event use%' OR reason LIKE '%event%' OR reason LIKE '%giveaway%' OR reason LIKE '%prize%');
UPDATE stock_movements
SET tag = 'damaged_goods'
WHERE movement_type = 'write_off' AND reason LIKE '%damag%';
UPDATE stock_movements
SET tag = 'lost'
WHERE movement_type = 'write_off' AND reason LIKE '%lost%';
UPDATE stock_movements
SET tag = 'other'
WHERE movement_type = 'write_off' AND tag IS NULL;

CREATE INDEX IF NOT EXISTS idx_stock_movements_tag ON stock_movements (tag);

-- Per-event expense links are gone; the column is dropped.
ALTER TABLE business_expenses DROP COLUMN event_id;
