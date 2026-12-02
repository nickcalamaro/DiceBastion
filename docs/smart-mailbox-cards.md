# Smart mailbox for card listings ("cards for sale")

Email a ManaBox CSV export to a secret address and the Worker adds/updates the
matching rows in `card_listings`, shown on `https://shop.dicebastion.com/cards/`
via `GET /api/cards/for-sale`.

```
ManaBox CSV export
  → email to wouiy5y2u35ygn23857hnt2378n2378@dicebastion.com   (Zoho alias + forward)
  → forwarded to wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com
  → MailerSend Inbound Route (MX on in.dicebastion.com → inbound.mailersend.net)
  → webhook POST https://dicebastion.com/api/inbound/cards/<CARDS_INBOUND_WEBHOOK_SECRET>
  → CSV parse, D1 upsert, audit row in card_listing_imports
  → confirmation reply via MailerSend to the sender (+ staff copy)
```

Why MailerSend and not Cloudflare Email Routing: Cloudflare refuses to enable
Email Routing on a zone whose apex MX is a third party (error 2008 "Non-
Cloudflare MX records exist"), and dicebastion.com receives mail via Zoho. So
the apex stays on Zoho and only the `in.dicebastion.com` subdomain points at
MailerSend. (If you ever move apex receiving to Cloudflare, the worker's
`email()` handler in `worker/src/inbound-cards-email.js` is an equivalent
ingress — route the address to the `dicebastion-memberships` worker.)

Code: `worker/src/inbound-cards-webhook.js` (webhook route),
`worker/src/card-listings.js` (CSV parse, upsert, routes),
migration `worker/migrations/0027_card_listings.sql`.

## 1. DNS (done) — apex stays on Zoho

- `dicebastion.com` apex MX stays `mx.zoho.eu` / `mx2` / `mx3`; apex SPF stays
  `v=spf1 include:zohomail.eu include:_spf.mailersend.net ~all`. Nothing changes
  for existing mail.
- `in.dicebastion.com` (DNS-only records):
  - MX → `inbound.mailersend.net`, priority 10
  - TXT → `v=spf1 include:_spf.mailersend.net ~all`

## 2. MailerSend — create the inbound route

Dashboard (app.mailersend.com) → Inbound Routes → Add route, or API
`POST https://api.mailersend.com/v1/inbound` with your MailerSend API token:

- Domain: `dicebastion.com` (your verified sending domain), inbound domain:
  `in.dicebastion.com`
- Catch filter: `catch_recipient` **equal**
  `wouiy5y2u35ygn23857hnt2378n2378` (so only the secret address triggers;
  or `match_all` on the subdomain if you prefer catch-all)
- Forward: type **webhook**, URL
  `https://dicebastion.com/api/inbound/cards/<CARDS_INBOUND_WEBHOOK_SECRET>`
  (pick a long random secret, set it as a worker secret in step 4), enable
  **include attachments** (CSVs arrive base64 in `data.attachments[]`), and
  set a forward secret if you want signature verification.
- Enable the route. MailerSend verifies the MX record on the inbound domain.

## 3. Zoho — make the exact @dicebastion.com address reach the subdomain

1. Zoho Mail admin: add `wouiy5y2u35ygn23857hnt2378n2378` as an alias on the
   owning mailbox (e.g. `jen@dicebastion.com`), or a group address.
2. Email filter / routing rule: if recipient equals that address, forward to
   `wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com` (external forwarding
   may need confirming + admin allowance in Zoho).
3. Optional: keep a copy in the Zoho mailbox.

## 4. Worker secrets, migration, deploy

```bash
cd worker
wrangler secret put CARDS_INBOUND_WEBHOOK_SECRET   # the long random URL secret
wrangler secret put CARDS_INBOUND_ALLOWED_SENDERS   # e.g. jen@dicebastion.com,ncalamaro@gmail.com
# optional pricing defaults:
# wrangler secret put CARD_LISTINGS_GBP_PER_EUR     # default 0.85
# wrangler secret put CARD_LISTINGS_MARKUP_PERCENT  # default 0 (e.g. 20 for +20%)
# optional, only if using the Cloudflare Email Workers ingress instead:
# wrangler secret put CARDS_INBOUND_ADDRESS         # <random>@in.dicebastion.com
wrangler d1 execute dicebastion --remote --file=migrations/0027_card_listings.sql
wrangler deploy   # or push to master; .github/workflows/test-deploy.yml runs tests then deploys
```

No SMTP credentials needed: outbound replies use the existing
`MAILERSEND_API_KEY`; inbound is MX + MailerSend inbound route.

## 5. Sending a list

- Email: attach the ManaBox CSV export and send to
  `wouiy5y2u35ygn23857hnt2378n2378@dicebastion.com`. Sender gets a confirmation
  email with counts; staff (`BUYBACK_NOTIFY_EMAIL`, falling back to
  `SUPPORT_CONTACT_EMAIL`) get a copy. Limits: 5 MB message, 10 CSV files,
  1 MB and 400 rows per file.
- HTTP API (once deployed): `POST https://dicebastion.com/api/admin/cards/import`
  with `X-Admin-Key` and a raw `text/csv` body or `{"csv": "..."}` JSON:

```bash
curl -X POST https://dicebastion.com/api/admin/cards/import \
  -H "X-Admin-Key: $ADMIN_KEY" -H "Content-Type: text/csv" \
  --data-binary @"dice bastion.csv"
```

Import semantics: rows upsert by ManaBox ID (else Scryfall ID + foil +
condition + language); re-sending an updated export updates quantities and
re-activates listings. Cards missing from a new CSV are NOT delisted. Default
ask price = purchase price converted to GBP (`CARD_LISTINGS_GBP_PER_EUR` for
EUR files) plus `CARD_LISTINGS_MARKUP_PERCENT`; other currencies list as
"Price on request". A price you edit in admin is locked and survives imports.

## Security model

- The webhook URL contains a long random secret (`CARDS_INBOUND_WEBHOOK_SECRET`,
  compared in constant time); without it the endpoint 401s. Rotate by changing
  both the secret and the MailerSend route URL.
- `CARDS_INBOUND_ALLOWED_SENDERS` (recommended) restricts which sender addresses
  may post (403 otherwise).
- Every import (success or failure) is recorded in `card_listing_imports`.

## HTTP endpoints

| Method | Path (via `https://dicebastion.com/api`) | Auth | Purpose |
|--------|-------------------------------------------|------|---------|
| POST | `/inbound/cards/:secret` | URL secret | MailerSend inbound webhook |
| GET | `/cards/for-sale?q=&set=&foil=&condition=&min_pence=&max_pence=&limit=&offset=` | public | Catalogue for `/cards/` page |
| GET | `/admin/cards/listings` | admin | All listings incl. inactive |
| PATCH | `/admin/cards/listings/:id` | admin | `{ ask_price_pence | ask_price, is_active, quantity, notes }` |
| DELETE | `/admin/cards/listings/:id` | admin | Remove a listing |
| POST | `/admin/cards/import` | admin | Manual CSV import (`text/csv` or `{"csv": ...}`) |
| GET | `/admin/cards/imports` | admin | Import audit log |

Admin auth is the usual `X-Admin-Key` header or admin session.

## Testing

`worker/src/card-listings.test.js` covers the CSV parser, upsert/lock behaviour,
the email handler, the MailerSend webhook (auth, sender allowlist, attachment
import, audit) and the public route: `cd worker && npx vitest run`.
