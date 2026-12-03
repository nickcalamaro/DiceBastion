Setup steps

1) Install Wrangler
- npm i -g wrangler

2) Configure D1 binding
- Apply SQL migrations in order: `wrangler d1 execute dicebastion --remote --file=migrations/0001_add_seo_description.sql` (and 0002–0005 as needed)
- `0003_query_indexes.sql` — safe to re-run (IF NOT EXISTS)
- `0004_schema_tables.sql` — promo_codes, sponsored_memberships, email_verification_tokens
- `0005_additive_columns.sql` — one-time column adds for fresh databases only
- `0009_product_ean_archive.sql` — product `ean` + `catalog_status` (archived imports stay in DB, hidden from the shop)
- `0027_card_listings.sql` — `card_listings` + `card_listing_imports` for cards-for-sale imported from ManaBox CSVs in the admin (see `docs/card-listings.md`)
- `0029_drop_card_listing_senders.sql` — drops the unused `card_listing_senders` table from the retired email-ingress design

3) Set secrets
- wrangler secret put SUMUP_CLIENT_ID
- wrangler secret put SUMUP_CLIENT_SECRET

4) Dev
- wrangler dev

5) Deploy
- wrangler deploy

Endpoints
- POST /membership/checkout { email, name?, plan: 'monthly'|'quarterly'|'annual' }
- GET /membership/status?email=foo@example.com
- POST /webhooks/sumup  (configure in SumUp dashboard)

Client example (SumUp Checkout)
- Fetch /membership/checkout to get { orderRef, amount, currency, title, description, returnUrl }
- Initialize the SumUp Checkout widget with the order reference and amount.

Notes
- True auto-renew requires SumUp recurring/tokenization availability in your account/region. Otherwise consider email reminders.
