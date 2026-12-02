# Smart mailbox for card listings ("cards for sale")

Email a ManaBox CSV export to a secret address and the Worker adds/updates the
matching rows in `card_listings`, which are shown on
`https://shop.dicebastion.com/cards/` via `GET /api/cards/for-sale`.

```
ManaBox CSV export
  → email to wouiy5y2u35ygn23857hnt2378n2378@dicebastion.com   (Zoho alias + forward)
  → forwarded to wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com
  → Cloudflare Email Routing (MX on `in.dicebastion.com`) → Email Worker `dicebastion-memberships`
  → email() handler: auth check, MIME parse (postal-mime), CSV parse, D1 upsert
  → confirmation reply via MailerSend + audit row in card_listing_imports
```

Code: `worker/src/inbound-cards-email.js` (email handler),
`worker/src/card-listings.js` (CSV parse, upsert, routes),
migration `worker/migrations/0027_card_listings.sql`.

## 1. DNS (Cloudflare) — apex stays on Zoho

`dicebastion.com` receives mail via Zoho (`mx.zoho.eu`). Leave the apex MX, SPF
(`v=spf1 include:zohomail.eu include:_spf.mailersend.net ~all`) and DKIM records
untouched. Add a dedicated subdomain for worker-bound mail, as normal DNS
records on `in.dicebastion.com` only:

| Type | Name | Value | Priority |
|------|------|-------|----------|
| MX | `in.dicebastion.com` | `route1.mx.cloudflare.net` | 10 |
| MX | `in.dicebastion.com` | `route2.mx.cloudflare.net` | 20 |
| MX | `in.dicebastion.com` | `route3.mx.cloudflare.net` | 30 |
| TXT | `in.dicebastion.com` | `v=spf1 include:_spf.mx.cloudflare.net ~all` | — |

## 2. Enable Email Routing via API (skip the dashboard apex onboarding)

The dashboard's "Onboard domain" flow tries to write apex MX/SPF/DKIM records
and fails with "Existing non-Cloudflare MX records conflict" while Zoho MX is
present. Do NOT remove the Zoho MX and do not apply those apex records (the
suggested apex SPF would drop `zohomail.eu` / `_spf.mailersend.net` and break
sending). Enable only the zone feature via the API — it changes no DNS records:

```bash
CF_API_TOKEN=<token with Zone:Zone:Read, Zone:DNS:Edit, Zone:Email Routing:Edit on dicebastion.com>
API="https://api.cloudflare.com/client/v4"
H=(-H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json")
ZONE_ID=$(curl -s "$API/zones?name=dicebastion.com" "${H[@]}" | jq -r '.result[0].id')
SECRET="wouiy5y2u35ygn23857hnt2378n2378"

# 2a. Enable the Email Routing feature for the zone (no DNS changes)
curl -s -X POST "$API/zones/$ZONE_ID/email/routing" "${H[@]}" -d '{"enabled": true}' | jq '{success, enabled: .result.enabled}'

# 2b. DNS records on the subdomain only (created in step 1 via UI, or here)
for mx in route1.mx.cloudflare.net route2.mx.cloudflare.net route3.mx.cloudflare.net; do
  curl -s -X POST "$API/zones/$ZONE_ID/dns_records" "${H[@]}" \
    -d "{\"type\":\"MX\",\"name\":\"in.dicebastion.com\",\"content\":\"$mx\",\"ttl\":1,\"proxied\":false}" | jq '.success'
done
curl -s -X POST "$API/zones/$ZONE_ID/dns_records" "${H[@]}" \
  -d '{"type":"TXT","name":"in.dicebastion.com","content":"v=spf1 include:_spf.mx.cloudflare.net ~all","ttl":1,"proxied":false}' | jq '.success'

# 2c. Route the secret address to the Worker
curl -s -X POST "$API/zones/$ZONE_ID/email/routing/rules" "${H[@]}" -d '{
  "name": "cards smart mailbox", "enabled": true,
  "matchers": [{ "type": "literal", "field": "to", "value": "'"$SECRET"'@in.dicebastion.com" }],
  "actions":  [{ "type": "worker", "value": "dicebastion-memberships" }]
}' | jq '{success, rule: .result}'
```

Equivalent dashboard path once routing is enabled: Email → Email Routing →
Custom addresses → `wouiy...@in.dicebastion.com` → destination **Send to a
Worker** → `dicebastion-memberships` (subdomain addresses are supported as long
as the subdomain has the MX records). A catch-all `*@in.dicebastion.com` rule
works too, but a single unguessable address is tighter.

## 3. Zoho — make the exact @dicebastion.com address reach the worker

1. In Zoho Mail admin, add `wouiy5y2u35ygn23857hnt2378n2378` as an alias on the
   owning mailbox (e.g. `jen@dicebastion.com`), or create a group address.
2. Add an email filter / routing rule: if recipient equals that address, forward
   to `wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com`. Zoho may require
   the external forwarding address to be confirmed, and an admin may need to
   allow external forwarding in the mail policy.
3. Optional: keep a copy in the Zoho mailbox for the audit trail.

## 4. Worker secrets, migration, deploy

```bash
cd worker
wrangler secret put CARDS_INBOUND_ADDRESS          # wouiy...@in.dicebastion.com (the capability)
wrangler secret put CARDS_INBOUND_ALLOWED_SENDERS  # e.g. jen@dicebastion.com,ncalamaro@gmail.com
# optional pricing defaults:
# wrangler secret put CARD_LISTINGS_GBP_PER_EUR     # default 0.85
# wrangler secret put CARD_LISTINGS_MARKUP_PERCENT  # default 0 (e.g. 20 for +20%)
wrangler d1 execute dicebastion --remote --file=migrations/0027_card_listings.sql
wrangler deploy   # or push to master; .github/workflows/test-deploy.yml runs tests then deploys
```

No SMTP credentials needed: outbound (confirmation replies, staff notifications)
uses the existing `MAILERSEND_API_KEY`; inbound needs only the MX records above.

## 5. Sending a list

- Email: attach the ManaBox CSV export to an email to
  `wouiy5y2u35ygn23857hnt2378n2378@dicebastion.com`. The sender gets a
  confirmation email with counts; staff (`BUYBACK_NOTIFY_EMAIL`, falling back to
  `SUPPORT_CONTACT_EMAIL`) get a copy. Limits: 5 MB message, 10 CSV files,
  1 MB and 400 rows per file.
- HTTP API (once deployed): `POST https://dicebastion.com/api/admin/cards/import`
  with `X-Admin-Key` and either a raw `text/csv` body or `{"csv": "..."}` JSON:

```bash
curl -X POST https://dicebastion.com/api/admin/cards/import \
  -H "X-Admin-Key: $ADMIN_KEY" -H "Content-Type: text/csv" \
  --data-binary @"dice bastion.csv"
```

Import semantics: rows are upserted by ManaBox ID (else Scryfall ID + foil +
condition + language), so re-sending an updated export updates quantities and
re-activates listings. Cards missing from a new CSV are NOT delisted. Default
ask price = purchase price converted to GBP (`CARD_LISTINGS_GBP_PER_EUR` for EUR
files) plus `CARD_LISTINGS_MARKUP_PERCENT`; other currencies list as "Price on
request". Once you edit a price in admin, that row is locked and future imports
keep your price.

## Security model

- The unguessable recipient address is the bearer capability. Keep it secret;
  rotate by creating a new custom address and updating `CARDS_INBOUND_ADDRESS`.
- `CARDS_INBOUND_ALLOWED_SENDERS` (recommended) restricts which senders may
  post. Unauthorised mail is rejected with `message.setReject(...)` (bounced);
  nothing is written.
- Every import (success or failure) is recorded in `card_listing_imports`.

## HTTP endpoints

| Method | Path (via `https://dicebastion.com/api`) | Auth | Purpose |
|--------|-------------------------------------------|------|---------|
| GET | `/cards/for-sale?q=&set=&foil=&condition=&min_pence=&max_pence=&limit=&offset=` | public | Catalogue for `/cards/` page |
| GET | `/admin/cards/listings` | admin | All listings incl. inactive |
| PATCH | `/admin/cards/listings/:id` | admin | `{ ask_price_pence | ask_price, is_active, quantity, notes }` |
| DELETE | `/admin/cards/listings/:id` | admin | Remove a listing |
| POST | `/admin/cards/import` | admin | Manual CSV import (`text/csv` or `{"csv": ...}`) |
| GET | `/admin/cards/imports` | admin | Import audit log |

Admin auth is the usual `X-Admin-Key` header or admin session.

## Testing

`worker/src/card-listings.test.js` covers the CSV parser, upsert/lock behaviour,
the email handler (auth rejections + attachment import + audit row) and the
public route: `cd worker && npx vitest run`.
