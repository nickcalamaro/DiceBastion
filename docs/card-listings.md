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

## Endpoints

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/cards/for-sale` | public | Catalogue for the shop page (`q`, `set`, `foil`, `condition`, `min_pence`, `max_pence`, `limit`, `offset`) |
| GET | `/api/admin/cards/listings` | admin | All listings incl. inactive |
| PATCH | `/api/admin/cards/listings/:id` | admin | Edit `ask_price_pence` (locks price), `quantity`, `is_active`, `notes` |
| DELETE | `/api/admin/cards/listings/:id` | admin | Remove a listing |
| POST | `/api/admin/cards/import` | admin | CSV import (see above) |
| GET | `/api/admin/cards/imports` | admin | Import audit log |

## Files

- `worker/src/card-listings.js` — parser (`parseListingCsv`), upsert, pricing,
  routes. CSV table helpers come from `worker/src/buyback-admin.js`.
- `worker/migrations/0027_card_listings.sql` — `card_listings` +
  `card_listing_imports`.
- `static/js/cardListingsAdmin.js` — admin Cards tab behaviour (drop zone,
  listings table, import history); markup in `content/admin/_index.md`.
- `shop/content/cards/_index.md` — public `/cards/` page.
- `worker/src/card-listings.test.js` — parser, upsert/lock, route tests.
