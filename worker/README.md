Setup steps

1) Install Wrangler
- npm i -g wrangler

2) Configure D1 binding
- Migrations live in `migrations/`. Fresh database: `wrangler d1 migrations apply dicebastion --remote`
- Do NOT run `migrations apply` on the production D1: it was created out-of-band and is already fully migrated (`d1_migrations` populated); the historic files contain unguarded `ALTER`s that fail with "duplicate column name"
- Cards-for-sale schema: `0027_card_listings.sql`, `0030_cards_as_products.sql` (details in `docs/card-listings.md`)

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
