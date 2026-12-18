import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, test } from 'vitest'

// Smoke tests for the membership + renewal HTTP flows. These verify the
// routes that exist today (status/check/plans/auto-renewal/account info)
// still behave after the SEO changes. The renewal *cron* (processAutoRenewals)
// is not exported, so it is covered indirectly via the auto-renewal state
// these routes read and write.

async function setupSchema() {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    created_at TEXT,
    password_hash TEXT,
    is_admin INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    last_login_at TEXT,
    updated_at TEXT,
    store_credit_pence INTEGER NOT NULL DEFAULT 0
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS user_sessions (
    session_token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT,
    description TEXT,
    amount TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'GBP',
    months INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT,
    updated_at TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS memberships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    start_date TEXT,
    end_date TEXT,
    payment_id TEXT UNIQUE,
    order_ref TEXT UNIQUE,
    auto_renew INTEGER NOT NULL DEFAULT 0,
    created_at TEXT,
    checkout_id TEXT,
    amount TEXT,
    currency TEXT,
    consent_at TEXT,
    idempotency_key TEXT,
    payment_status TEXT,
    payment_instrument_id TEXT,
    renewal_failed_at TEXT,
    renewal_attempts INTEGER DEFAULT 0,
    renewal_warning_sent INTEGER DEFAULT 0,
    is_free_trial INTEGER DEFAULT 0,
    trial_end_date TEXT,
    trial_reminder_sent INTEGER DEFAULT 0
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS payment_instruments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    instrument_id TEXT NOT NULL,
    card_type TEXT,
    last_4 TEXT,
    expiry_month INTEGER,
    expiry_year INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    UNIQUE(user_id, instrument_id)
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_type TEXT NOT NULL,
    reference_id INTEGER,
    user_id INTEGER,
    email TEXT,
    name TEXT,
    order_ref TEXT UNIQUE,
    checkout_id TEXT,
    payment_id TEXT,
    amount TEXT,
    currency TEXT,
    payment_status TEXT,
    idempotency_key TEXT,
    consent_at TEXT,
    created_at TEXT,
    updated_at TEXT,
    sumup_transaction_code TEXT,
    sca_fired INTEGER DEFAULT NULL,
    credit_applied_pence INTEGER NOT NULL DEFAULT 0,
    card_charged_pence INTEGER,
    payment_method TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS renewal_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    membership_id INTEGER NOT NULL,
    attempt_date TEXT NOT NULL,
    status TEXT NOT NULL,
    payment_id TEXT,
    error_message TEXT,
    amount TEXT,
    currency TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS events (
    event_id INTEGER PRIMARY KEY, event_name TEXT, event_datetime TEXT, location TEXT, slug TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER, user_id INTEGER, status TEXT,
    amount TEXT, currency TEXT, consent_at TEXT, idempotency_key TEXT, payment_status TEXT, created_at TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, email TEXT, created_at TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, product_id INTEGER,
    product_name TEXT, quantity INTEGER, unit_price INTEGER, subtotal INTEGER
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY, image_url TEXT, slug TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS email_preferences (
    user_id INTEGER PRIMARY KEY, essential_emails INTEGER DEFAULT 1, marketing_emails INTEGER DEFAULT 0, consent_given INTEGER DEFAULT 0
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS store_credit_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, delta_pence INTEGER, balance_after_pence INTEGER,
    entry_type TEXT, reference_type TEXT, reference_id TEXT, note TEXT, created_at TEXT, idempotency_key TEXT
  )`).run()

  await env.DB.prepare(`INSERT INTO services (code, name, amount, currency, months, active) VALUES ('monthly', 'Monthly', '10.00', 'GBP', 1, 1)`).run()
}

async function makeUser(email) {
  const r = await env.DB.prepare(`INSERT INTO users (email, name, created_at) VALUES (?, ?, datetime('now')) RETURNING user_id`).bind(email, 'Test User').first()
  await env.DB.prepare(`INSERT INTO user_sessions (session_token, user_id, expires_at, created_at) VALUES (?, ?, datetime('now', '+1 day'), datetime('now'))`)
    .bind(`token-${email}`, r.user_id).run()
  return r.user_id
}

async function makeActiveMembership(userId, autoRenew = 0) {
  const r = await env.DB.prepare(`INSERT INTO memberships (user_id, plan, status, start_date, end_date, auto_renew, created_at)
    VALUES (?, 'monthly', 'active', datetime('now', '-10 days'), datetime('now', '+20 days'), ?, datetime('now')) RETURNING id`)
    .bind(userId, autoRenew).first()
  return r.id
}

async function addInstrument(userId) {
  await env.DB.prepare(`INSERT INTO payment_instruments (user_id, instrument_id, card_type, last_4, expiry_month, expiry_year, created_at, updated_at, is_active)
    VALUES (?, 'instr-1', 'VISA', '4242', 12, 2030, datetime('now'), datetime('now'), 1)`).bind(userId).run()
}

function authed(path, token, method = 'GET', body) {
  return SELF.fetch(`https://do${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Session-Token': token || '' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
}

beforeAll(setupSchema)

describe('membership read flows', () => {
  test('GET /membership/plans lists active plans', async () => {
    const res = await SELF.fetch('https://do/membership/plans')
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(Array.isArray(data.plans)).toBe(true)
    expect(data.plans.some(p => p.code === 'monthly')).toBe(true)
  })

  test('GET /membership/check and /membership/status reflect active membership', async () => {
    const userId = await makeUser('member@example.com')
    await makeActiveMembership(userId)

    const check = await (await SELF.fetch('https://do/membership/check?email=member@example.com')).json()
    expect(check.hasActiveMembership).toBe(true)

    const status = await (await SELF.fetch('https://do/membership/status?email=member@example.com')).json()
    expect(status.active).toBe(true)
    expect(status.plan).toBe('monthly')
    expect(status.endDate).toBeTruthy()

    const anon = await (await SELF.fetch('https://do/membership/check?email=nobody@example.com')).json()
    expect(anon.hasActiveMembership).toBe(false)
  })

  test('GET /account/info returns active membership and saved card', async () => {
    const userId = await makeUser('info-active@example.com')
    await makeActiveMembership(userId, 1)
    await addInstrument(userId)

    const res = await authed('/account/info', 'token-info-active@example.com')
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.membership).toBeTruthy()
    expect(data.membership.status).toBe('active')
    expect(data.payment_instrument).toBeTruthy()
    expect(data.payment_instrument.last_4).toBe('4242')
  })

  test('GET /account/info rejects without a session token', async () => {
    const res = await authed('/account/info', '')
    expect(res.status).toBe(401)
  })

  test('GET /account/info links guest-checkout orders to the account via email', async () => {
    const userId = await makeUser('guest-orders@example.com')
    // Order placed without a session: user_id NULL, email matches the account
    const order = await env.DB.prepare(`INSERT INTO orders (user_id, email, created_at) VALUES (NULL, 'guest-orders@example.com', datetime('now')) RETURNING id`).first()
    await env.DB.prepare(`INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, subtotal) VALUES (?, NULL, 'Test Product', 1, 1000, 1000)`).bind(order.id).run()
    // Another customer's guest order must NOT appear
    await env.DB.prepare(`INSERT INTO orders (user_id, email, created_at) VALUES (NULL, 'someone-else@example.com', datetime('now'))`).run()

    const res = await authed('/account/info', 'token-guest-orders@example.com')
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.orders_total).toBe(1)
    expect(data.orders).toHaveLength(1)
    expect(data.orders[0].id).toBe(order.id)
    expect(data.orders[0].items).toHaveLength(1)
    expect(data.orders[0].items[0].product_name).toBe('Test Product')
  })
})

describe('auto-renewal flows', () => {
  test('GET /membership/auto-renewal reports state', async () => {
    const userId = await makeUser('ar@example.com')
    await makeActiveMembership(userId, 1)
    await addInstrument(userId)

    const res = await SELF.fetch('https://do/membership/auto-renewal?email=ar@example.com')
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.enabled).toBe(true)
    expect(data.hasPaymentMethod).toBe(true)
    expect(data.paymentMethod.last4).toBe('4242')
    expect(data.plan).toBe('monthly')
  })

  test('POST /account/cancel-auto-renewal clears auto_renew', async () => {
    const userId = await makeUser('cancel@example.com')
    const membershipId = await makeActiveMembership(userId, 1)

    const res = await authed('/account/cancel-auto-renewal', 'token-cancel@example.com', 'POST')
    expect(res.status).toBe(200)
    const m = await env.DB.prepare('SELECT auto_renew FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(m.auto_renew).toBe(0)
  })

  test('POST /account/enable-auto-renewal with saved card sets auto_renew', async () => {
    const userId = await makeUser('enable@example.com')
    const membershipId = await makeActiveMembership(userId, 0)
    await addInstrument(userId)

    const res = await authed('/account/enable-auto-renewal', 'token-enable@example.com', 'POST')
    expect(res.status).toBe(200)
    const m = await env.DB.prepare('SELECT auto_renew, payment_instrument_id, renewal_attempts FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(m.auto_renew).toBe(1)
    expect(m.payment_instrument_id).toBe('instr-1')
    expect(m.renewal_attempts).toBe(0)
  })

  test('auto-renewal endpoints reject bad sessions and missing memberships', async () => {
    const noToken = await authed('/account/cancel-auto-renewal', '', 'POST')
    expect(noToken.status).toBe(401)

    await makeUser('nomember@example.com')
    const noMembership = await authed('/account/cancel-auto-renewal', 'token-nomember@example.com', 'POST')
    expect(noMembership.status).toBe(404)
  })

  test('GET /membership/confirm activates a pending membership after PAID checkout', async () => {
    const userId = await makeUser('buyer@example.com')
    const orderRef = '123e4567-e89b-42d3-a456-426614174000'
    const m = await env.DB.prepare(`INSERT INTO memberships (user_id, plan, status, start_date, end_date, auto_renew, created_at)
      VALUES (?, 'monthly', 'pending', NULL, NULL, 0, datetime('now')) RETURNING id`).bind(userId).first()
    await env.DB.prepare(`INSERT INTO transactions (transaction_type, reference_id, user_id, email, order_ref, checkout_id, amount, currency, payment_status, created_at, updated_at)
      VALUES ('membership', ?, ?, 'buyer@example.com', ?, 'test-checkout-id', '10.00', 'GBP', 'PENDING', datetime('now'), datetime('now'))`)
      .bind(m.id, userId, orderRef).run()

    const res = await SELF.fetch(`https://do/membership/confirm?orderRef=${orderRef}`)
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.ok).toBe(true)

    const after = await env.DB.prepare('SELECT status, end_date FROM memberships WHERE id = ?').bind(m.id).first()
    expect(after.status).toBe('active')
    const days = (new Date(after.end_date) - Date.now()) / 86400000
    expect(days).toBeGreaterThan(25)
    expect(days).toBeLessThan(35)

    const tx = await env.DB.prepare('SELECT payment_status FROM transactions WHERE order_ref = ?').bind(orderRef).first()
    expect(tx.payment_status).toBe('PAID')

    // Confirming again is idempotent (already_active, no error)
    const again = await SELF.fetch(`https://do/membership/confirm?orderRef=${orderRef}`)
    const againData = await again.json()
    expect(againData.status).toBe('already_active')
  })

  test('GET /membership/confirm rejects bad and unknown order refs', async () => {
    const bad = await SELF.fetch('https://do/membership/confirm?orderRef=not-a-uuid')
    expect(bad.status).toBe(400)
    const unknown = await SELF.fetch('https://do/membership/confirm?orderRef=123e4567-e89b-42d3-a456-426614174999')
    expect(unknown.status).toBe(404)
  })

  test('POST /membership/auto-renewal/toggle flips the flag by email', async () => {
    const userId = await makeUser('toggle@example.com')
    const membershipId = await makeActiveMembership(userId, 0)

    const on = await SELF.fetch('https://do/membership/auto-renewal/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'toggle@example.com', enabled: true })
    })
    expect(on.status).toBe(200)
    let m = await env.DB.prepare('SELECT auto_renew FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(m.auto_renew).toBe(1)

    const off = await SELF.fetch('https://do/membership/auto-renewal/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'toggle@example.com', enabled: false })
    })
    expect(off.status).toBe(200)
    m = await env.DB.prepare('SELECT auto_renew FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(m.auto_renew).toBe(0)
  })
})

describe('plan change flows', () => {
  async function addService(code, amount, months) {
    await env.DB.prepare(`INSERT INTO services (code, name, amount, currency, months, active) VALUES (?, ?, ?, 'GBP', ?, 1)`)
      .bind(code, code, amount, months).run()
  }

  test('POST /account/change-plan with a saved card switches the plan and charges at expiry', async () => {
    await addService('quarterly', '25.00', 3)
    const userId = await makeUser('changeplan-card@example.com')
    const membershipId = await makeActiveMembership(userId, 0)
    const before = await env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()
    await addInstrument(userId)

    const txCountBefore = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE user_id = ?`).bind(userId).first()).n

    const res = await authed('/account/change-plan', 'token-changeplan-card@example.com', 'POST', { plan: 'quarterly' })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.success).toBe(true)
    expect(data.plan).toBe('quarterly')
    expect(data.charge_date).toBe(before.end_date)

    // Same membership row: plan switched in place, expiry date unchanged, auto-renew on
    const after = await env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(after.plan).toBe('quarterly')
    expect(after.auto_renew).toBe(1)
    expect(after.end_date).toBe(before.end_date)
    expect(after.renewal_attempts).toBe(0)

    // Nothing was charged: no new transaction rows were created
    const txCountAfter = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE user_id = ?`).bind(userId).first()).n
    expect(txCountAfter).toBe(txCountBefore)
  })

  test('plan change without a saved card completes via card setup and confirm', async () => {
    await addService('annual', '90.00', 12)
    const userId = await makeUser('changeplan-nocard@example.com')
    const membershipId = await makeActiveMembership(userId, 0)
    const before = await env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()

    const res = await authed('/account/change-plan', 'token-changeplan-nocard@example.com', 'POST', { plan: 'annual' })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.success).toBe(false)
    expect(data.requires_payment_setup).toBe(true)
    expect(data.checkout_id).toBeTruthy()
    expect(data.order_ref.startsWith('PLANCHANGE-')).toBe(true)
    expect(data.charge_date).toBe(before.end_date)

    // Nothing changes until the card is saved
    const mid = await env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(mid.plan).toBe('monthly')
    expect(mid.auto_renew).toBe(0)

    // Frontend polls the confirm endpoint after the widget reports success
    const confirm = await authed(`/account/change-plan/confirm?orderRef=${encodeURIComponent(data.order_ref)}&plan=annual`, 'token-changeplan-nocard@example.com')
    expect(confirm.status).toBe(200)
    const cd = await confirm.json()
    expect(cd.success).toBe(true)
    expect(cd.status).toBe('completed')
    expect(cd.plan).toBe('annual')

    // Plan switched in place with the expiry date unchanged and auto-renew on
    const after = await env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(after.plan).toBe('annual')
    expect(after.auto_renew).toBe(1)
    expect(after.end_date).toBe(before.end_date)
    expect(after.payment_instrument_id).toBe('test-instrument-id')

    // The card setup transaction is marked paid
    const tx = await env.DB.prepare('SELECT * FROM transactions WHERE order_ref = ?').bind(data.order_ref).first()
    expect(tx.payment_status).toBe('PAID')

    // Confirming again is idempotent
    const again = await authed(`/account/change-plan/confirm?orderRef=${encodeURIComponent(data.order_ref)}&plan=annual`, 'token-changeplan-nocard@example.com')
    const ad = await again.json()
    expect(ad.success).toBe(true)
    expect(ad.status).toBe('completed')
  })

  test('POST /account/change-plan validates input and state', async () => {
    const userId = await makeUser('changeplan-invalid@example.com')
    await makeActiveMembership(userId, 0)

    // No session token
    const unauth = await authed('/account/change-plan', '', 'POST', { plan: 'quarterly' })
    expect(unauth.status).toBe(401)

    // Unknown plan
    const unknown = await authed('/account/change-plan', 'token-changeplan-invalid@example.com', 'POST', { plan: 'weekly' })
    expect(unknown.status).toBe(400)

    // Same plan as the current one
    const same = await authed('/account/change-plan', 'token-changeplan-invalid@example.com', 'POST', { plan: 'monthly' })
    expect(same.status).toBe(400)

    // No active membership (user exists but has never joined)
    await makeUser('nomembership@example.com')
    const noMembership = await authed('/account/change-plan', 'token-nomembership@example.com', 'POST', { plan: 'monthly' })
    expect(noMembership.status).toBe(404)
  })
})
