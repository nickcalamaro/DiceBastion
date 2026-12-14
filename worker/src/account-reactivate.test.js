import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, test } from 'vitest'

// Tables touched by /account/reactivate-membership, /account/confirm-payment-setup
// and /account/info. Minimal columns matching what the worker reads/writes.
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
  // Tables read by GET /account/info
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS events (
    event_id INTEGER PRIMARY KEY, event_name TEXT, event_datetime TEXT, location TEXT, slug TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER, user_id INTEGER, status TEXT,
    amount TEXT, currency TEXT, consent_at TEXT, idempotency_key TEXT, payment_status TEXT, created_at TEXT
  )`).run()
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, created_at TEXT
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

async function makeExpiredMembership(userId, plan = 'monthly') {
  const r = await env.DB.prepare(`INSERT INTO memberships (user_id, plan, status, start_date, end_date, auto_renew, created_at, renewal_attempts, renewal_failed_at)
    VALUES (?, ?, 'expired', '2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z', 1, datetime('now'), 3, '2026-11-03T02:00:00.000Z') RETURNING id`).bind(userId, plan).first()
  return r.id
}

async function addInstrument(userId, active = 1) {
  await env.DB.prepare(`INSERT INTO payment_instruments (user_id, instrument_id, card_type, last_4, created_at, updated_at, is_active)
    VALUES (?, 'instr-1', 'VISA', '4242', datetime('now'), datetime('now'), ?)`).bind(userId, active).run()
}

function post(path, token, body) {
  return SELF.fetch(`https://do${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session-Token': token },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
}

beforeAll(setupSchema)

describe('POST /account/reactivate-membership', () => {
  test('rejects without a session token', async () => {
    const res = await post('/account/reactivate-membership')
    expect(res.status).toBe(401)
  })

  test('404 when the user has no expired membership', async () => {
    const userId = await makeUser('no-expired@example.com')
    const res = await post('/account/reactivate-membership', `token-no-expired@example.com`)
    expect(res.status).toBe(404)
    const data = await res.json()
    expect(data.error).toBe('no_expired_membership')
    expect(userId).toBeGreaterThan(0)
  })

  test('400 when the user already has an active membership', async () => {
    const userId = await makeUser('active@example.com')
    await env.DB.prepare(`INSERT INTO memberships (user_id, plan, status, start_date, end_date, auto_renew, created_at)
      VALUES (?, 'monthly', 'active', '2026-11-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 1, datetime('now'))`).bind(userId).run()
    await makeExpiredMembership(userId)
    const res = await post('/account/reactivate-membership', 'token-active@example.com')
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toBe('has_active_membership')
  })

  test('charges the saved card and reactivates the expired membership', async () => {
    const userId = await makeUser('saved-card@example.com')
    const membershipId = await makeExpiredMembership(userId)
    await addInstrument(userId, 1)

    const res = await post('/account/reactivate-membership', 'token-saved-card@example.com')
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.success).toBe(true)
    expect(data.card_last_4).toBe('4242')
    expect(data.new_end_date).toBeTruthy()

    const m = await env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(m.status).toBe('active')
    expect(m.auto_renew).toBe(1)
    expect(m.renewal_attempts).toBe(0)
    expect(m.renewal_failed_at).toBeNull()
    expect(m.payment_instrument_id).toBe('instr-1')
    expect(m.payment_status).toBe('PAID')
    // end_date is roughly one month from now
    const days = (new Date(m.end_date) - Date.now()) / 86400000
    expect(days).toBeGreaterThan(25)
    expect(days).toBeLessThan(35)

    const tx = await env.DB.prepare(`SELECT * FROM transactions WHERE reference_id = ? AND payment_status = 'PAID'`).bind(membershipId).first()
    expect(tx).toBeTruthy()
    expect(tx.transaction_type).toBe('renewal')
    expect(tx.order_ref).toMatch(/^REACTIVATE-/)
    expect(tx.amount).toBe('10')

    const log = await env.DB.prepare(`SELECT * FROM renewal_log WHERE membership_id = ? AND status = 'success'`).bind(membershipId).first()
    expect(log).toBeTruthy()
  })

  test('returns requires_payment_setup when no saved card exists, and stamps idempotency_key', async () => {
    const userId = await makeUser('no-card@example.com')
    const membershipId = await makeExpiredMembership(userId)

    const res = await post('/account/reactivate-membership', 'token-no-card@example.com')
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.requires_payment_setup).toBe(true)
    expect(data.order_ref).toMatch(/^REACTIVATE-SETUP-/)
    expect(data.membership_id).toBe(membershipId)
    expect(data.amount).toBe('10.00')

    const m = await env.DB.prepare('SELECT idempotency_key, status FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(m.idempotency_key).toBe(data.order_ref)
    expect(m.status).toBe('expired')
  })

  test('confirm-payment-setup charges exactly once for a REACTIVATE-SETUP order', async () => {
    const userId = await makeUser('new-card@example.com')
    const membershipId = await makeExpiredMembership(userId)

    const setupRes = await post('/account/reactivate-membership', 'token-new-card@example.com', { new_card: true })
    const setup = await setupRes.json()
    expect(setup.requires_payment_setup).toBe(true)

    // Simulate the SumUp webhook saving the new instrument
    await env.DB.prepare(`INSERT INTO payment_instruments (user_id, instrument_id, card_type, last_4, created_at, updated_at, is_active)
      VALUES (?, 'instr-new', 'MASTERCARD', '0005', datetime('now'), datetime('now'), 1)`).bind(userId).run()

    const token = 'token-new-card@example.com'
    const confirm1 = await SELF.fetch(`https://do/account/confirm-payment-setup?orderRef=${setup.order_ref}`, {
      headers: { 'X-Session-Token': token }
    })
    const c1 = await confirm1.json()
    expect(c1.success).toBe(true)
    expect(c1.status).toBe('completed')
    expect(c1.charged).toBe(true)
    expect(c1.new_end_date).toBeTruthy()

    let m = await env.DB.prepare('SELECT * FROM memberships WHERE id = ?').bind(membershipId).first()
    expect(m.status).toBe('active')
    expect(m.payment_instrument_id).toBe('instr-new')
    expect(m.idempotency_key).toBeNull()

    // Polling again must not charge a second time
    const confirm2 = await SELF.fetch(`https://do/account/confirm-payment-setup?orderRef=${setup.order_ref}`, {
      headers: { 'X-Session-Token': token }
    })
    const c2 = await confirm2.json()
    expect(c2.status).toBe('completed')
    expect(c2.charged).toBeUndefined()

    const paid = await env.DB.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE reference_id = ? AND payment_status = 'PAID' AND order_ref LIKE 'REACTIVATE-%'`).bind(membershipId).first()
    expect(paid.n).toBe(1)
  })
})

describe('GET /account/info', () => {
  test('returns the saved card even when the membership is expired', async () => {
    const userId = await makeUser('info-expired@example.com')
    await makeExpiredMembership(userId)
    await addInstrument(userId, 1)

    const res = await SELF.fetch('https://do/account/info', {
      headers: { 'X-Session-Token': 'token-info-expired@example.com' }
    })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.membership).toBeNull()
    expect(data.payment_instrument).toBeTruthy()
    expect(data.payment_instrument.last_4).toBe('4242')
  })
})
