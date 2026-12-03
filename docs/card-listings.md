# Cards for sale (ManaBox CSV imports)

Singles listed on <https://shop.dicebastion.com/cards/> are imported from
ManaBox collection CSV exports through the admin dashboard. (An earlier
email-ingress "smart mailbox" design — MailerSend inbound route / Cloudflare
Email Workers — was retired: MailerSend rejects or strips
`text/comma-separated-values` attachments, and Email Routing cannot be
enabled on this zone while the apex MX is Zoho.)

## Importing

Admin dashboard (`/admin/`) → **Cards** tab → drag a ManaBox `.csv` export onto
the drop box (or click to browse) → **Import CSV**.

The page POSTs the raw file to `POST /api/admin/cards/import`
(`Content-Type: text/csv`, or `{"csv": "...", "filename": "..."}` JSON) with
the admin session / `X-Admin-Key`. Limits: 1 MB and 400 rows per file.

Equivalent curl:

```bash
curl -X POST https://dicebastion.com/api/admin/cards/import \
  -H "X-Admin-Key: $ADMIN_KEY" -H "Content-Type: text/csv" \
  --data-binary @"dice bastion.csv"
```

## Import semantics

- Rows upsert by `dedupe_key`: ManaBox ID (`mb:<id>`), else
  Scryfall ID + foil + condition + language (`sf:...`), else name/set/number.
  Re-importing an updated export updates quantities and re-activates listings;
  cards missing from a new CSV are NOT delisted.
- Default ask price = purchase price converted to GBP
  (`CARD_LISTINGS_GBP_PER_EUR` for EUR files, default 0.85) plus
  `CARD_LISTINGS_MARKUP_PERCENT`; other currencies list as price on request.
  Editing a price in the admin sets `ask_price_locked = 1` and survives imports.
- Card images come from `mtg_printings` by Scryfall ID.
- Every import writes an audit row in `card_listing_imports` (shown in the
  admin's Import history table).

## Cards are products

Every listing is also a normal row in `products` (`is_card = 1`,
`card_listing_id`, slug `card-<listing id>`; migration
`worker/migrations/0030_cards_as_products.sql`). That is what links cards into
the cart, checkout/payment, POS sales, stock decrement, order history and the
shop/events accounts — all of those flows work off `products` by id.

- The regular shop excludes card products: `/api/products`,
  `/api/product-categories`, `/products/:slug`, `/products/category/:name`,
  both sitemaps and the IndexNow notify queries all filter `is_card = 0`.
- `/api/products?cards=1` returns only card products with their `card_listings`
  metadata attached (foil, rarity, condition, language, set, collector number,
  `price_on_request`). `/api/product-categories?cards=1` returns the categories
  used by cards (e.g. `Trading Cards` and one per set). `shop.dicebastion.com/cards/`
  renders these with the same catalogue UI as the shop homepage
  (`shop/static/js/shopApp.js` in `SHOP_PAGE_MODE='cards'`), so search,
  category chips, quick-add and the cart all behave exactly like the shop, and
  a cart can mix cards and regular products.
- Sync: imports (`upsertListings`), `PATCH`/`DELETE /api/admin/cards/listings/:id`
  and edits to a card product via `PUT`/`DELETE /api/admin/products/:id` keep
  the two rows in step. `POST /api/admin/cards/sync-products` re-syncs every
  listing (run once after deploying the migration).
- Price on request (`ask_price_pence` NULL) syncs as `price = 0`: shown on
  /cards/ with a disabled "Price on request" button and rejected by
  `/api/shop/checkout` and `/api/shop/promo/quote`; staff can still sell them
  manually from the Orders tab (Cards subtab) with a custom unit price.
- Cost / accounts: each sync also keeps one FIFO `stock_lots` batch per listing
  (`notes = "card_listing:<id>"`, unit cost = purchase price converted to GBP)
  and marks the product `cost_tracked = 1`, so every card sale records a
  `stock_movements` row and the shop/events accounts recognise the revenue with
  COGS. Deleting a listing writes off its remaining lot and archives the
  product (order history is kept).
- Manual in-person sales: admin Orders tab has a **Products** / **Cards**
  subtab; the Cards subtab lists only card products with a search box
  (`static/js/shopPosAdmin.js`), and submits to the same
  `POST /api/admin/shop/pos-sale`.

## Endpoints

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/products?cards=1` | public | Card catalogue for `/cards/` (with card metadata); `category` filter works |
| GET | `/api/product-categories?cards=1` | public | Categories used by card products |
| GET | `/api/cards/for-sale` | public | Legacy listing catalogue (`q`, `set`, `foil`, `condition`, `min_pence`, `max_pence`, `limit`, `offset`) |
| GET | `/api/admin/cards/listings` | admin | All listings incl. inactive |
| PATCH | `/api/admin/cards/listings/:id` | admin | Edit `ask_price_pence` (locks price), `quantity`, `is_active`, `notes` — syncs the product row |
| DELETE | `/api/admin/cards/listings/:id` | admin | Remove a listing (archives its product row) |
| POST | `/api/admin/cards/import` | admin | CSV import (see above) — syncs product rows |
| POST | `/api/admin/cards/sync-products` | admin | Re-create/update every listing's product row |
| GET | `/api/admin/cards/imports` | admin | Import audit log |

## Files

- `worker/src/card-listings.js` — parser (`parseListingCsv`), upsert, pricing,
  product sync (`syncListingToProduct` / `syncProductToListing`), routes. CSV
  table helpers come from `worker/src/buyback-admin.js`.
- `worker/migrations/0027_card_listings.sql` — `card_listings` +
  `card_listing_imports`.
- `worker/migrations/0030_cards_as_products.sql` — `products.is_card` /
  `card_listing_id` + backfill of product rows from listings.
- `static/js/cardListingsAdmin.js` — admin Cards tab behaviour (drop zone,
  listings table, import history); markup in `content/admin/_index.md`.
- `shop/content/cards/_index.md` — public `/cards/` page (same UI as the shop
  homepage; `shop/static/css/shop.css` + `shop/static/js/shopApp.js`).
- `static/js/shopPosAdmin.js` — admin Orders tab POS form incl. the Cards subtab.
- `worker/src/card-listings.test.js` — parser, upsert/lock, route tests.
- `worker/src/card-products.test.js` — listing→product sync and the
  `?cards=1` catalogue endpoints.
