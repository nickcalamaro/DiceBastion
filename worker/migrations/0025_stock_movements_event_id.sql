-- Write-off movements can be linked to an event (goods used for that event).

ALTER TABLE stock_movements ADD COLUMN event_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_stock_movements_event ON stock_movements (event_id);
