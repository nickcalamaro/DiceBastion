import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, test } from 'vitest'
import {
  parseListingCsv,
  upsertListings,
  ensureCardProductSchema
} from './card-listings.js'

const ADMIN = { 'X-Admin-Key': 'test-admin-key' }

// Note: the workers vitest pool gives every test a fresh in-memory D1, so
// beforeAll re-runs per test and each test seeds the rows it needs.

const CARD_CSV = [
  'Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Condition,Language,Purchase price currency',
  'Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,2,85839,,4.98,near_mint,en,EUR'
].join('\r\n')

async function setup() {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS card_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dedupe_key TEXT NOT NULL UNIQUE,
      manabox_id TEXT, scryfall_id TEXT, name TEXT NOT NULL,
      set_code TEXT, set_name TEXT, collector_number TEXT,
      foil INTEGER NOT NULL DEFAULT 0, rarity TEXT,
      condition TEXT NOT NULL DEFAULT 'NM', language TEXT NOT NULL DEFAULT 'EN',
      quantity INTEGER NOT NULL DEFAULT 1, notes TEXT,
      purchase_price_major REAL, purchase_currency TEXT,
      ask_price_pence INTEGER, ask_price_locked INTEGER NOT NULL DEFAULT 0,
      image_url TEXT, is_active INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT 'admin_import', import_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS card_listing_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender TEXT, recipient TEXT, subject TEXT, channel TEXT NOT NULL DEFAULT 'admin',
      file_names TEXT, rows_seen INTEGER NOT NULL DEFAULT 0, rows_upserted INTEGER NOT NULL DEFAULT 0,
      rows_skipped INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'ok', errors TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS mtg_printings (
      scryfall_id TEXT PRIMARY KEY, oracle_id TEXT, name TEXT, name_key TEXT,
      printed_name TEXT, lang TEXT, set_code TEXT, set_name TEXT, collector_number TEXT,
      released_at TEXT, image_url TEXT
    )
  `).run()
  await ensureCardProductSchema(env.DB)
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT, email TEXT, name TEXT, status TEXT,
      subtotal INTEGER, tax INTEGER, shipping INTEGER, total INTEGER, currency TEXT,
      payment_status TEXT, payment_method TEXT, sale_channel TEXT,
      notes TEXT, discount_pence INTEGER DEFAULT 0, delivery_status TEXT,
      pay_later INTEGER DEFAULT 0, delivered_at TEXT,
      created_at TEXT, updated_at TEXT, completed_at TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL, product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL, quantity INTEGER NOT NULL,
      unit_price INTEGER NOT NULL, subtotal INTEGER NOT NULL
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL, name TEXT,
      store_credit_pence INTEGER NOT NULL DEFAULT 0, updated_at TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS store_credit_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL, delta_pence INTEGER NOT NULL,
      balance_after_pence INTEGER NOT NULL, entry_type TEXT NOT NULL,
      reference_type TEXT, reference_id TEXT,
      idempotency_key TEXT NOT NULL UNIQUE, note TEXT,
      created_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS buyback_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'submitted',
      tos_accepted_at TEXT NOT NULL, customer_notes TEXT,
      agreed_value_pence INTEGER, staff_comments TEXT,
      quoted_at TEXT, resolved_at TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS buyback_case_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id INTEGER NOT NULL, game_system TEXT NOT NULL, card_name TEXT NOT NULL,
      set_code TEXT, set_name TEXT, collector_number TEXT,
      condition TEXT, language TEXT, notes TEXT
    )
  `).run()
  await env.DB.prepare(
    "INSERT OR IGNORE INTO products (name, slug, price, currency, stock_quantity, category, is_active) VALUES ('Catan', 'catan', 3999, 'GBP', 5, 'Board Games', 1)"
  ).run()
}

beforeAll(setup)

async function seedCard() {
  await upsertListings(env, parseListingCsv(CARD_CSV).lines, { source: 'admin_import' })
  const listing = await env.DB.prepare(`SELECT * FROM card_listings WHERE name = 'Waste Not'`).first()
  const product = await env.DB.prepare('SELECT * FROM products WHERE card_listing_id = ?').bind(listing.id).first()
  return { listing, product }
}

async function makeQuotedCase(email) {
  const now = '2026-11-03T12:00:00.000Z'
  await env.DB.prepare('INSERT INTO users (email, name, store_credit_pence) VALUES (?, ?, 0)').bind(email, 'Nick').run()
  const user = await env.DB.prepare('SELECT user_id FROM users WHERE email = ?').bind(email).first()
  const inserted = await env.DB.prepare(`
    INSERT INTO buyback_cases (user_id, status, tos_accepted_at, agreed_value_pence, created_at, updated_at)
    VALUES (?, 'quoted', ?, 1500, ?, ?)
  `).bind(user.user_id, now, now, now).run()
  return inserted.meta.last_row_id
}

describe('trade-in finalisation with a ManaBox CSV', () => {
  test('POST /admin/buyback/cases/:id/credit (JSON) imports the received cards and debits store credit', async () => {
    const caseId = await makeQuotedCase('trade@example.com')
    const csv = 'Name,Quantity,ManaBox ID,Purchase price,Purchase price currency\r\nTrade Bolt,2,888,3.5,EUR'
    const res = await SELF.fetch(`https://localhost/admin/buyback/cases/${caseId}/credit`, {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: '12.50', csv, filename: 'received.csv' })
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.case.status).toBe('completed')
    expect(body.import.rows_added).toBe(1)
    expect(body.import.rows_updated).toBe(0)

    const listing = await env.DB.prepare(`SELECT * FROM card_listings WHERE name = 'Trade Bolt'`).first()
    expect(listing).toBeTruthy()
    expect(listing.source).toBe('tradein')
    expect(listing.ask_price_pence).toBe(Math.round(3.5 * 0.85 * 100))
    const product = await env.DB.prepare('SELECT * FROM products WHERE card_listing_id = ?').bind(listing.id).first()
    expect(product).toBeTruthy()
    expect(Number(product.is_card)).toBe(1)

    // Debit side: the buyback credit ledger row (shown as card buyback credit in the accounts).
    const ledger = await env.DB.prepare(`SELECT * FROM store_credit_ledger WHERE entry_type = 'buyback_credit'`).first()
    expect(ledger.delta_pence).toBe(1250)
    expect(ledger.reference_type).toBe('buyback_case')

    const audit = await env.DB.prepare(`SELECT * FROM card_listing_imports WHERE channel = 'tradein'`).first()
    expect(audit.recipient).toBe(`buyback_case:${caseId}`)
    expect(audit.rows_added).toBe(1)
  })

  test('POST /admin/buyback/cases/:id/credit accepts multipart form-data with a csv file', async () => {
    const caseId = await makeQuotedCase('trade2@example.com')
    const fd = new FormData()
    fd.append('amount', '5.00')
    fd.append('csv', new File(['Name,Quantity,ManaBox ID,Purchase price,Purchase price currency\r\nMultipart Card,1,889,2,EUR'], 'received.csv', { type: 'text/csv' }))
    const res = await SELF.fetch(`https://localhost/admin/buyback/cases/${caseId}/credit`, {
      method: 'POST',
      headers: ADMIN,
      body: fd
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.import.rows_added).toBe(1)
    expect(await env.DB.prepare(`SELECT id FROM card_listings WHERE name = 'Multipart Card'`).first()).toBeTruthy()
  })

  test('credit without a CSV still completes the case and imports nothing', async () => {
    const caseId = await makeQuotedCase('trade3@example.com')
    const res = await SELF.fetch(`https://localhost/admin/buyback/cases/${caseId}/credit`, {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: '10.00' })
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.import).toBeNull()
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM card_listings').first()).toMatchObject({ n: 0 })
  })
})

describe('cardmarket sale as a POS payment method', () => {
  test('card-only cart is accepted with payment_method cardmarket; mixed cart is rejected', async () => {
    const { product: card } = await seedCard()
    const catan = await env.DB.prepare(`SELECT * FROM products WHERE slug = 'catan'`).first()

    const okRes = await SELF.fetch('https://localhost/admin/shop/pos-sale', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payment_method: 'cardmarket', items: [{ product_id: card.id, quantity: 1 }] })
    })
    expect(okRes.status).toBe(200)
    const okBody = await okRes.json()
    expect(okBody.success).toBe(true)
    expect(okBody.order.payment_method).toBe('cardmarket')

    const mixed = await SELF.fetch('https://localhost/admin/shop/pos-sale', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payment_method: 'cardmarket',
        items: [{ product_id: card.id, quantity: 1 }, { product_id: catan.id, quantity: 1 }]
      })
    })
    expect(mixed.status).toBe(400)
    expect((await mixed.json()).error).toBe('cardmarket_cards_only')

    // Non-card cart with cash still works.
    const cash = await SELF.fetch('https://localhost/admin/shop/pos-sale', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payment_method: 'cash', items: [{ product_id: catan.id, quantity: 1 }] })
    })
    expect(cash.status).toBe(200)
  })
})
