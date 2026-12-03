# Cards for sale (ManaBox CSV imports)

Singles on <https://shop.dicebastion.com/cards/> are imported from ManaBox
collection CSV exports via the admin dashboard. (The earlier email-ingress
"smart mailbox" design was retired — MailerSend rejects `text/comma-separated-values`
attachments and Email Routing cannot be enabled on this zone while the apex MX
is Zoho.)

## Importing

Admin dashboard (`/admin/`) → **Cards** tab → drag a ManaBox `.csv` export onto
the drop box → **Import CSV**. This POSTs the raw file to
`POST /api/admin/cards/import` (`Content-Type: text/csv`, or
`{"csv": "...", "filename": "..."}` JSON) with the admin session /
`X-Admin-Key`. Limits: 1 MB and 400 rows per file.

## Import semantics

- Rows upsert by `dedupe_key`: ManaBox ID (`mb:<id>`), else Scryfall ID + foil
  + condition + language (`sf:...`), else name/set/number. Re-importing updates
  quantities and re-activates listings; cards missing from a new CSV are NOT
  delisted.
- Default ask price = purchase price converted to GBP
  (`CARD_LISTINGS_GBP_PER_EUR` for EUR files, default 0.85) plus
  `CARD_LISTINGS_MARKUP_PERCENT`; other currencies list as price on request.
  Editing a price in the admin sets `ask_price_locked = 1` and survives imports.
- Images come from `mtg_printings` by Scryfall ID. The catalog stores Scryfall's
  146px `thumb`; for the shop the URL is rewritten to the `large` (672x936) CDN
  variant (`scryfallImageUrlAtSize` in `worker/src/mtgjson-import.js`).
- Every import writes an audit row in `card_listing_imports` (admin's Import
  history table).

## Cards are products

Each listing also has a normal `products` row (`is_card = 1`,
`card_listing_id`, slug `card-<listing id>`; migration `0030`). That is what
links cards into the cart, checkout/payment, POS sales, stock, order history
and the shop/events accounts — all of those flows work off `products` by id.

- The regular shop excludes card products (`/api/products`,
  `/api/product-categories`, `/products/:slug`, `/products/category/:name`,
  sitemaps, IndexNow all filter `is_card = 0`).
- `/api/products?cards=1` returns only cards with their `card_listings` metadata
  attached; `/api/product-categories?cards=1` returns the categories used by
  cards (`Trading Cards` plus one per set). `/cards/` renders these with the same
  catalogue UI as the shop homepage (`shop/static/js/shopApp.js` in
  `SHOP_PAGE_MODE='cards'`), so search, category chips, quick-add and the cart
  behave exactly like the shop, and a cart can mix cards and regular products.
- Imports, `PATCH`/`DELETE /api/admin/cards/listings/:id` and edits to a card
  product via `PUT`/`DELETE /api/admin/products/:id` keep the two rows in step.
  `POST /api/admin/cards/sync-products` re-syncs every listing.
- Price on request (`ask_price_pence` NULL) syncs as `price = 0`: shown on
  /cards/ with a disabled "Price on request" button, rejected by
  `/api/shop/checkout` and `/api/shop/promo/quote`; staff can still sell them
  from the Orders tab (Cards subtab) with a custom unit price.
- Cost / accounts: each sync keeps one FIFO `stock_lots` batch per listing
  (`notes = "card_listing:<id>"`, unit cost = purchase price in GBP pence) and
  marks the product `cost_tracked = 1`, so card sales are recognised in the
  shop/events accounts with COGS. Deleting a listing writes off its remaining
  lot and archives the product (order history is kept).
- Manual in-person sales: admin Orders tab has a **Products** / **Cards** subtab;
  the Cards subtab lists only card products with a search box
  (`static/js/shopPosAdmin.js`), submitting to `POST /api/admin/shop/pos-sale`.

Schema: `Database_Schema.md` ("Cards for sale"), migrations `0027` + `0030`.

## Endpoints

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/products?cards=1` | public | Card catalogue for `/cards/` (with card metadata); `category` filter works |
| GET | `/api/product-categories?cards=1` | public | Categories used by card products |
| GET | `/api/cards/for-sale` | public | Legacy listing catalogue (`q`, `set`, `foil`, `condition`, `min_pence`, `max_pence`, `limit`, `offset`) |
| GET | `/api/admin/cards/listings` | admin | All listings incl. inactive |
| PATCH | `/api/admin/cards/listings/:id` | admin | Edit `ask_price_pence` (locks price), `quantity`, `is_active`, `notes` — syncs the product row |
| DELETE | `/api/admin/cards/listings/:id` | admin | Remove a listing (archives its product row) |
| POST | `/api/admin/cards/import` | admin | CSV import — syncs product rows |
| POST | `/api/admin/cards/sync-products` | admin | Re-create/update every listing's product row |
| GET | `/api/admin/cards/imports` | admin | Import audit log |

## Files

- `worker/src/card-listings.js` — parser, upsert, pricing, product sync, routes
- `static/js/cardListingsAdmin.js` + markup in `content/admin/_index.md` — admin Cards tab
- `shop/content/cards/_index.md` + `shop/static/js/shopApp.js` — public `/cards/` page
- `static/js/shopPosAdmin.js` — admin Orders tab POS form incl. the Cards subtab
- `worker/src/card-listings.test.js`, `worker/src/card-products.test.js` — tests
