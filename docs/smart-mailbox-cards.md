# Smart mailbox for card listings ("cards for sale")

Email a ManaBox CSV export to cards@dicebastion.com and the Worker adds/updates the
matching rows in `card_listings`, shown on `https://shop.dicebastion.com/cards/`
via `GET /api/cards/for-sale`.

```
ManaBox CSV export
  → email to cards@dicebastion.com   (Zoho alias + forward)
  → forwarded to cards@inbound.dicebastion.com
  → MailerSend Inbound Route (MX on inbound.dicebastion.com → inbound.mailersend.net)
  → webhook POST https://dicebastion.com/api/inbound/cards/<CARDS_INBOUND_WEBHOOK_SECRET>
  → CSV parse, D1 upsert, audit row in card_listing_imports
  → confirmation reply via MailerSend to the sender (+ staff copy)
```

Why MailerSend and not Cloudflare Email Routing: Cloudflare refuses to enable
Email Routing on a zone whose apex MX is a third party (error 2008 "Non-
Cloudflare MX records exist"), and dicebastion.com receives mail via Zoho. So
the apex stays on Zoho and only the `inbound.dicebastion.com` subdomain points at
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
- `inbound.dicebastion.com` (DNS-only records):
  - MX → `inbound.mailersend.net`, priority 10
  - TXT → `v=spf1 include:_spf.mailersend.net ~all`

## 2. MailerSend — create the inbound route

References: API reference <https://developers.mailersend.com/api/v1/email/inbound>,
help article <https://www.mailersend.com/help/inbound-route>, dashboard guide
<https://developers.mailersend.com/guides/creating-email-threads>.

**Dashboard:** left menu → **Email → Domains** → your `dicebastion.com` domain →
**Manage** → scroll to **Inbound Routing** → **Add an Inbound Route**. Give it a
name, set the inbound address to the custom subdomain `inbound.dicebastion.com`
(tick "Inbound domain forwarding"; the MX record from step 1 is what MailerSend
checks), use a **catch-all** (no catch filter — the sender whitelist in the
worker is the gate), and add a forward of
type **webhook** with the endpoint URL below. Attachments are included by
default (`include_attachments` defaults to `true`).

**Or via API** — `POST https://api.mailersend.com/v1/inbound` with a MailerSend
API token (domain_id = your dicebastion.com domain ID from `GET /v1/domains`):

```json
{
  "domain_id": "<your dicebastion.com domain id>",
  "name": "cards smart mailbox",
  "domain_enabled": true,
  "inbound_domain": "inbound.dicebastion.com",
  "inbound_priority": 100,
  "catch_filter": { "type": "catch_all" },
  "match_filter": { "type": "match_all" },
  "include_attachments": true,
  "forwards": [
    { "type": "webhook", "value": "https://dicebastion.com/api/inbound/cards/<CARDS_INBOUND_WEBHOOK_SECRET>" }
  ]
}
```

Notes straight from the API docs: `inbound_domain` must end with the sending
domain name; when the forward type is `webhook`, MailerSend sends a test request
(`{"type":"webhook.test",...}`) to the URL and requires a 2xx to save the route —
the worker answers that ping with 200 automatically.

### 2b. Skipping MailerSend — raw-MIME inbound providers (Mailgun / SendGrid)

Cloudflare Email Routing/Email Workers **cannot** be used on this zone: it is
zone-level, onboarding fails with error 2008 while the apex MX is Zoho, and
subdomain-only routing requires Enterprise. So "email straight to the Worker"
on this zone means a different inbound provider on the `inbound.` subdomain —
one that forwards the raw MIME / attachments of **any** type (MailerSend
rejects some attachment MIME types at the route, e.g. Gmail's
`text/comma-separated-values`).

The worker's webhook URL accepts those providers directly — point the same URL
at them and POST multipart/form-data (the unguessable path secret + sender
whitelist still gate access):

- **Mailgun (recommended)**: point the subdomain's DNS at Mailgun instead of
  MailerSend — `inbound.dicebastion.com` MX → `mxa.mailgun.org` (10) and
  `mxb.mailgun.org` (20), TXT → `v=spf1 include:mailgun.org ~all`. In Mailgun:
  **Receiving → Routes → Create route**, expression
  `match_recipient(".*@inbound.dicebastion.com")`, action
  `forward("https://dicebastion.com/api/inbound/cards/<CARDS_INBOUND_WEBHOOK_SECRET>")`.
  The worker reads the `body-mime` field and the `attachment-N` file parts.
  Optionally set the worker secret `MAILGUN_WEBHOOK_SIGNING_KEY` (Mailgun
  dashboard → Security → webhook signing key) and redeploy: the worker then
  verifies Mailgun's `timestamp`/`token`/`signature` HMAC on every POST.
- **SendGrid Inbound Parse**: point the subdomain MX at SendGrid
  (`mx.sendgrid.net`), add an Inbound Parse URL = the webhook URL above, and
  tick "POST the raw, full MIME message" so the `raw` field is included. The
  worker reads `raw` plus file parts.

The worker parses raw MIME with postal-mime and sniffs attachment content, so
the CSV is found regardless of its MIME type or filename (`.zip` archives are
unpacked too). Verified live against the deployed worker with a
`text/comma-separated-values` multipart file part.

Note: MailerSend itself cannot deliver this CSV at all — with
`include_attachments: false` the message is forwarded but the attachment
content is stripped from both the `attachments` array and `data.raw` (verified:
audit row with `no_csv`), and with attachments included the route rejects the
whole message (`unsupported_attachment_type`). Keep MailerSend for outbound
mail only.

If the sending service can speak HTTPS at all, the simplest option of all is
no email: `POST https://dicebastion.com/api/admin/cards/import` with
`X-Admin-Key` and the CSV as the body.

## 3. Zoho — make the exact @dicebastion.com address reach the subdomain

1. Zoho Mail admin: add `cards` as an alias on the
   owning mailbox (e.g. `jen@dicebastion.com`), or a group address.
2. Email filter / routing rule: if recipient equals that address, forward to
   `cards@inbound.dicebastion.com` (external forwarding
   may need confirming + admin allowance in Zoho).
3. Optional: keep a copy in the Zoho mailbox.

## 4. Worker secrets, migration, deploy

```bash
cd worker
wrangler secret put CARDS_INBOUND_WEBHOOK_SECRET   # the long random URL secret
wrangler secret put CARDS_INBOUND_FORWARD_SECRET   # the inbound route's MailerSend signing secret (Signature header check)
wrangler secret put CARDS_INBOUND_ALLOWED_SENDERS   # fallback allowlist if the DB table is empty; DB whitelist is the source of truth
# optional pricing defaults:
# wrangler secret put CARD_LISTINGS_GBP_PER_EUR     # default 0.85
# wrangler secret put CARD_LISTINGS_MARKUP_PERCENT  # default 0 (e.g. 20 for +20%)
# optional, only if using the Cloudflare Email Workers ingress instead:
# wrangler secret put CARDS_INBOUND_ADDRESS         # cards@inbound.dicebastion.com (only for the CF Email Workers ingress)
wrangler d1 execute dicebastion --remote --file=migrations/0027_card_listings.sql
wrangler deploy   # or push to master; .github/workflows/test-deploy.yml runs tests then deploys
```

No SMTP credentials needed: outbound replies use the existing
`MAILERSEND_API_KEY`; inbound is MX + MailerSend inbound route.

## 5. Sending a list

- Email: send the ManaBox CSV export to any address on `inbound.dicebastion.com`
  (e.g. `cards@inbound.dicebastion.com`) directly (the `cards@dicebastion.com`
  Zoho alias is optional convenience). The sender must be on the whitelist.
  Sender gets a confirmation email with counts; staff (`BUYBACK_NOTIFY_EMAIL`,
  falling back to `SUPPORT_CONTACT_EMAIL`) get a copy. Limits: 5 MB message,
  10 CSV files, 1 MB and 400 rows per file. With a catch-all route, any
  recipient on `inbound.dicebastion.com` matches the route.

  How to get the CSV to the worker — MailerSend **rejects the whole message at
  the route** (`inbound_message.rejected`, reason `unsupported_attachment_type`)
  when an attachment has a MIME type it cannot forward, and Gmail labels `.csv`
  files `text/comma-separated-values`, which is one of those. In that case the
  webhook never fires (activity log shows "Attachments contain an unsupported
  file type"). Recommended setup:

  1. **Turn "Attachments" OFF on the route** (`include_attachments: false` in
     the API / the Attachments toggle in the UI). Attachments are then dropped
     before forwarding, so an unsupported attachment can no longer reject the
     message.
  2. **Paste the CSV into the message body** (no attachment). The worker
     imports a plain-text body that starts with the `Name,` header row.

  If you prefer real file attachments, keep Attachments ON and use a type
  MailerSend can forward — the worker accepts:

  - a `.zip` containing the `.csv` (worker unpacks stored + deflated zips),
  - a `.csv` sent as a supported MIME type,
  - or any attachment whose content sniffs as a ManaBox CSV (e.g. a `.txt` /
    `text/plain` file) — content sniffing means the client label no longer
    matters, but the *route-level* rejection above still applies to types
    MailerSend itself refuses, so body-paste or zip are the reliable paths.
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

## Security model (hardened)

Two independent layers; both must pass:

1. **URL/recipient secret + MailerSend signature** — the webhook URL contains a
   long random secret (`CARDS_INBOUND_WEBHOOK_SECRET`, compared in constant
   time; 401 without it), and the email ingress only accepts mail to the
   configured recipient address. Additionally, if `CARDS_INBOUND_FORWARD_SECRET`
   is set to the inbound route's MailerSend signing secret, every POST must
   carry a valid `Signature` header (HMAC-SHA256 hex over the raw body, per
   <https://developers.mailersend.com/api/v1/webhooks>); MailerSend's save-time
   `webhook.test` ping is signed with the fixed test secret
   `test_Am3L1GuOIc4blLUuHqAPxxwkZaJyEk8G` and is accepted as such. Rotate the
   URL secret by changing the secret and the MailerSend route URL.
2. **Sender whitelist in the database** (`card_listing_senders`, migration
   0028, seeded with `ncalamaro@gmail.com`). If the table has any active rows,
   only those senders may import (403 / bounce otherwise). Rows can be full
   addresses (`ncalamaro@gmail.com`) or bare domains (`gmail.com` / `@gmail.com`
   — matches any local part at that domain). If the table is empty, the
   `CARDS_INBOUND_ALLOWED_SENDERS` env var is the fallback; with neither
   configured the endpoint fails closed. Manage it via admin-only endpoints —
   the list is never exposed publicly:

   - `GET /admin/cards/senders` — list whitelisted senders
   - `POST /admin/cards/senders` `{"email": "..."}` — add/reactivate (201); accepts an address or a domain
   - `DELETE /admin/cards/senders/:id` — remove

   Admin auth is the usual `X-Admin-Key` or admin session. Matching is
   case-insensitive.

The recipient address on `inbound.dicebastion.com` needs no filtering: use a
catch-all route there — any recipient on that subdomain reaches the webhook,
and the sender whitelist is the gate.

Every import (success or failure) is recorded in `card_listing_imports`.

## Simple setup guide (email sending)

1. DNS is already done: `inbound.dicebastion.com` MX → `inbound.mailersend.net`,
   SPF `include:_spf.mailersend.net`. Apex stays on Zoho.
2. MailerSend: Email → Domains → dicebastion.com → Manage → Inbound Routing →
   Add an Inbound Route. Inbound domain `inbound.dicebastion.com`; **catch-all**
   (no catch filter); match `match_all`; forward `webhook` →
   `https://dicebastion.com/api/inbound/cards/<CARDS_INBOUND_WEBHOOK_SECRET>`.
   Attachments are included by default. The endpoint must answer MailerSend's
   `webhook.test` ping with 2xx — it does.
3. Zoho: alias `cards@dicebastion.com` on your
   mailbox + filter forwarding it to
   `cards@inbound.dicebastion.com`.
4. Worker: secrets set, migrations 0027 + 0028 applied, deployed.
5. Send: email a ManaBox CSV export as an attachment to
   `cards@dicebastion.com` from a whitelisted
   address. You get a confirmation email; cards appear on
   https://shop.dicebastion.com/cards/. Manage the whitelist in the admin.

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
| GET | `/admin/cards/senders` | admin | List smart-mailbox sender whitelist |
| POST | `/admin/cards/senders` | admin | Add sender `{"email": "..."}` |
| DELETE | `/admin/cards/senders/:id` | admin | Remove sender |

Admin auth is the usual `X-Admin-Key` header or admin session.

## Testing

`worker/src/card-listings.test.js` covers the CSV parser, upsert/lock behaviour,
the email handler, the MailerSend webhook (auth, sender allowlist, attachment
import, audit) and the public route: `cd worker && npx vitest run`.
