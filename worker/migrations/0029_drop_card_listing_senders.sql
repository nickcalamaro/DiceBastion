-- The email-ingress "smart mailbox" design was retired in favour of
-- drag-and-drop CSV import in the admin dashboard. Drop its sender
-- whitelist table (no longer referenced by any code).
DROP TABLE IF EXISTS card_listing_senders;
