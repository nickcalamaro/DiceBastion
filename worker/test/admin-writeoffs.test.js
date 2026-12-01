import { expect, test, describe, beforeAll } from 'vitest'
import { env, SELF } from 'cloudflare:test'
import { buildPnl } from '../src/shop-ledger.js'

const SESSION_TOKEN = 'test-owner-session-token'
const OWNER_EMAIL = 'ncalamaro@gmail.com'

async function setupTestDatabase() {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT,
      is_admin INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      session_token TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      stock_quantity INTEGER NOT NULL DEFAULT 0,
      cost_tracked INTEGER DEFAULT 0,
      updated_at TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      received_date TEXT NOT NULL,
      supplier TEXT,
      quantity_received INTEGER NOT NULL,
      quantity_remaining INTEGER NOT NULL,
      unit_cost_pence INTEGER NOT NULL,
      supplier_bill_id INTEGER,
      notes TEXT,
      created_at TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      lot_id INTEGER,
      order_id INTEGER,
      order_item_id INTEGER,
      movement_type TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_cost_pence INTEGER NOT NULL DEFAULT 0,
      occurred_at TEXT NOT NULL,
      reason TEXT,
      tag TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS business_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      amount_pence INTEGER NOT NULL,
      paid_date TEXT,
      paid_from TEXT,
      receipt_key TEXT,
      import_line_id INTEGER
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS events (
      event_id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_name TEXT,
      event_datetime TEXT,
      membership_price INTEGER DEFAULT 0,
      non_membership_price INTEGER DEFAULT 0
    )
  `).run()

  await env.DB.prepare(
    'INSERT OR IGNORE INTO users (user_id, email, name, is_admin, is_active) VALUES (1, ?, ?, 1, 1)'
  ).bind(OWNER_EMAIL, 'Owner').run()
  await env.DB.prepare(
    "INSERT OR IGNORE INTO user_sessions (user_id, session_token, expires_at) VALUES (1, ?, '2999-01-01T00:00:00.000Z')"
  ).bind(SESSION_TOKEN).run()

  await env.DB.prepare(
    "INSERT INTO products (id, name, stock_quantity, cost_tracked, updated_at) VALUES (1567, 'Magic: The Gathering | Star Trek Collector Booster', 13, 1, '2026-11-27T12:00:00.000Z')"
  ).run()
  await env.DB.prepare(`
    INSERT INTO stock_lots (id, product_id, received_date, supplier, quantity_received, quantity_remaining, unit_cost_pence)
    VALUES (56, 1567, '2026-10-21', 'Cartinha Brillante', 24, 13, 3035)
  `).run()
  await env.DB.prepare(`
    INSERT INTO stock_movements (id, product_id, lot_id, movement_type, quantity, unit_cost_pence, occurred_at, reason)
    VALUES (47, 1567, 56, 'write_off', 1, 3035, '2026-11-27T12:00:00.000Z', 'Friday Night Magic Giveaway')
  `).run()
  await env.DB.prepare(`
    INSERT INTO stock_movements (id, product_id, lot_id, movement_type, quantity, unit_cost_pence, occurred_at, reason)
    VALUES (17, 1567, 56, 'write_off', 1, 3035, '2026-11-16T12:00:00.000Z', 'Event use (invoice import)')
  `).run()
}

async function getExpenses() {
  const request = new Request('https://test/admin/finance/expenses', {
    headers: { 'X-Session-Token': SESSION_TOKEN }
  })
  return SELF.fetch(request)
}

async function undoWriteOff(id, withAuth = true) {
  const headers = { 'Content-Type': 'application/json' }
  if (withAuth) headers['X-Session-Token'] = SESSION_TOKEN
  const request = new Request(`https://test/admin/stock/write-offs/${id}/undo`, {
    method: 'POST',
    headers,
    body: '{}'
  })
  return SELF.fetch(request)
}

async function getMovement(id) {
  return env.DB.prepare('SELECT * FROM stock_movements WHERE id = ?').bind(id).first()
}

async function getProduct() {
  return env.DB.prepare('SELECT stock_quantity FROM products WHERE id = 1567').first()
}

async function getLot() {
  return env.DB.prepare('SELECT quantity_remaining FROM stock_lots WHERE id = 56').first()
}

beforeAll(async () => {
  await setupTestDatabase()
})

beforeAll(async () => {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO events (event_id, event_name, event_datetime, membership_price, non_membership_price) VALUES (10, 'Friday Night Magic Draft', '2026-11-27T18:00:00.000Z', 300, 500)"
  ).run()
  await env.DB.prepare(
    "INSERT OR IGNORE INTO events (event_id, event_name, event_datetime, membership_price, non_membership_price) VALUES (20, 'Board Game Open Day', '2026-11-15T13:00:00.000Z', 0, 0)"
  ).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT, email TEXT, name TEXT, status TEXT,
      subtotal INTEGER, tax INTEGER, shipping INTEGER, total INTEGER, currency TEXT DEFAULT 'GBP',
      payment_status TEXT, payment_method TEXT, sale_channel TEXT,
      credit_applied_pence INTEGER NOT NULL DEFAULT 0,
      delivery_status TEXT DEFAULT 'undelivered', pay_later INTEGER DEFAULT 0, delivered_at TEXT,
      created_at TEXT, updated_at TEXT, completed_at TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER, product_id INTEGER, product_name TEXT,
      quantity INTEGER, unit_price INTEGER, subtotal INTEGER
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_type TEXT, order_ref TEXT, amount TEXT, currency TEXT,
      payment_status TEXT, payment_method TEXT, sumup_transaction_code TEXT,
      credit_applied_pence INTEGER NOT NULL DEFAULT 0,
      created_at TEXT, updated_at TEXT
    )
  `).run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS finance_settings (key TEXT PRIMARY KEY, value TEXT)').run()
  await env.DB.prepare("INSERT OR IGNORE INTO finance_settings (key, value) VALUES ('books_start_date', '2026-01-01')").run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memberships (id INTEGER PRIMARY KEY AUTOINCREMENT, order_ref TEXT, plan TEXT)').run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS supplier_bills (id INTEGER PRIMARY KEY AUTOINCREMENT, supplier TEXT, bill_date TEXT, reference TEXT, total_pence INTEGER, paid_date TEXT, paid_from TEXT, invoice_currency TEXT NOT NULL DEFAULT \'GBP\', settlement_amount_pence INTEGER)').run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS sumup_payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, transaction_code TEXT, fee_pence INTEGER, amount_pence INTEGER)').run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS store_credit_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_type TEXT, delta_pence INTEGER, created_at TEXT)').run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS stock_import_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, supplier TEXT, received_date TEXT, reference TEXT, receipt_url TEXT, receipt_key TEXT, paid_date TEXT, paid_from TEXT, supplier_bill_id INTEGER, invoice_currency TEXT, settlement_amount_pence INTEGER, foreign_goods_total_minor INTEGER)').run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS stock_import_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER, product_id INTEGER, ean TEXT, name TEXT, quantity INTEGER, unit_cost_pence INTEGER, entry_method TEXT, lot_id INTEGER, disposition TEXT, child_disposition TEXT, split_child_disposition TEXT, bundle_name TEXT, bundle_ean TEXT, bundle_quantity INTEGER, opens_existing_stock INTEGER, unit_foreign_minor INTEGER)').run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS owner_movements (id INTEGER PRIMARY KEY AUTOINCREMENT, movement_date TEXT, type TEXT, account TEXT, amount_pence INTEGER, notes TEXT)').run()
  await env.DB.prepare(
    "INSERT OR IGNORE INTO products (id, name, stock_quantity, cost_tracked, updated_at) VALUES (2000, 'Test Play Booster', 5, 1, '2026-11-01T00:00:00.000Z')"
  ).run()
  await env.DB.prepare(`
    INSERT OR IGNORE INTO stock_lots (id, product_id, received_date, supplier, quantity_received, quantity_remaining, unit_cost_pence)
    VALUES (200, 2000, '2026-11-01', 'Test Supplier', 5, 5, 600)
  `).run()
  await env.DB.prepare(`
    INSERT OR IGNORE INTO business_expenses (id, expense_date, category, description, amount_pence, import_line_id)
    VALUES (100, '2026-11-16', 'event_goods', 'MTG - Star Trek Prerelease Pack Display (15 Packs) - EN', 28033, 53)
  `).run()
})

function authedRequest(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Session-Token': SESSION_TOKEN }
  return new Request('https://test' + path, { ...options, headers })
}

describe('GET /admin/finance/expenses write-offs', () => {
  test('lists manual write-offs itemized, excluding event use lines', async () => {
    const response = await getExpenses()
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(Array.isArray(data.write_offs)).toBe(true)
    const manual = data.write_offs.find(w => Number(w.id) === 47)
    expect(manual).toBeTruthy()
    expect(manual.product_name).toContain('Star Trek Collector Booster')
    expect(Number(manual.quantity)).toBe(1)
    expect(Number(manual.cost_pence)).toBe(3035)
    expect(manual.reason).toBe('Friday Night Magic Giveaway')
    const eventUse = data.write_offs.find(w => Number(w.id) === 17)
    expect(eventUse).toBeUndefined()
  })
})

describe('POST /admin/stock/write-offs/:id/undo', () => {
  test('rejects unauthenticated requests', async () => {
    const response = await undoWriteOff(47, false)
    expect(response.status).toBe(401)
  })

  test('rejects event use write-offs', async () => {
    const response = await undoWriteOff(17)
    expect(response.status).toBe(400)
    const data = await response.json()
    expect(data.error).toBe('event_write_off')
    expect(await getMovement(17)).toBeTruthy()
  })

  test('returns 404 for a missing write-off', async () => {
    const response = await undoWriteOff(9999)
    expect(response.status).toBe(404)
  })

  test('restores stock and batch, deletes the movement, and it leaves the expenses list', async () => {
    const before = await getProduct()
    const lotBefore = await getLot()
    expect(Number(before.stock_quantity)).toBe(13)
    expect(Number(lotBefore.quantity_remaining)).toBe(13)

    const response = await undoWriteOff(47)
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.success).toBe(true)
    expect(Number(data.product.stock_quantity)).toBe(14)

    expect(await getMovement(47)).toBeFalsy()
    expect(Number((await getProduct()).stock_quantity)).toBe(14)
    expect(Number((await getLot()).quantity_remaining)).toBe(14)

    const listResponse = await getExpenses()
    const listData = await listResponse.json()
    expect(listData.write_offs.find(w => Number(w.id) === 47)).toBeUndefined()
    // event use write-off is still not listed as a manual write-off
    expect(listData.write_offs.find(w => Number(w.id) === 17)).toBeUndefined()
  })
})

describe('write-off tags', () => {
  test('POST /admin/stock/write-off stores the tag on the movement', async () => {
    const response = await SELF.fetch(authedRequest('/admin/stock/write-off', {
      method: 'POST',
      body: JSON.stringify({ product_id: 2000, quantity: 2, reason: 'Event prizes', tag: 'events', date: '2026-11-27' })
    }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.tag).toBe('events')
    const movement = await env.DB.prepare(
      "SELECT tag, quantity FROM stock_movements WHERE product_id = 2000 AND movement_type = 'write_off'"
    ).first()
    expect(movement.tag).toBe('events')
    expect(Number(movement.quantity)).toBe(2)
    expect(Number((await getProduct2000()).stock_quantity)).toBe(3)
    expect(Number((await env.DB.prepare('SELECT quantity_remaining FROM stock_lots WHERE id = 200').first()).quantity_remaining)).toBe(3)
  })

  test('POST /admin/stock/write-off falls back to other for an unknown tag', async () => {
    const response = await SELF.fetch(authedRequest('/admin/stock/write-off', {
      method: 'POST',
      body: JSON.stringify({ product_id: 2000, quantity: 1, reason: 'Damaged box', tag: 'nonsense', date: '2026-11-27' })
    }))
    expect(response.status).toBe(200)
    const movement = await env.DB.prepare(
      "SELECT tag FROM stock_movements WHERE product_id = 2000 AND movement_type = 'write_off' AND reason = 'Damaged box'"
    ).first()
    expect(movement.tag).toBe('other')
  })

  test('GET /admin/finance/expenses lists write-offs with their tag and no event picker data', async () => {
    await env.DB.prepare(`
      INSERT INTO stock_movements (product_id, lot_id, movement_type, quantity, unit_cost_pence, occurred_at, reason, tag)
      VALUES (2000, 200, 'write_off', 1, 600, '2026-11-29T12:00:00.000Z', 'Draft night prizes', 'events')
    `).run()
    const response = await getExpenses()
    const data = await response.json()
    expect(data.events).toBeUndefined()
    const w = data.write_offs.find(x => x.reason === 'Draft night prizes')
    expect(w).toBeTruthy()
    expect(w.tag).toBe('events')
  })

  test('PUT /admin/finance/expenses/:id still blocks editing import rows', async () => {
    const edit = await SELF.fetch(authedRequest('/admin/finance/expenses/100', {
      method: 'PUT',
      body: JSON.stringify({ description: 'Changed' })
    }))
    expect(edit.status).toBe(400)
    const data = await edit.json()
    expect(data.error).toBe('expense_from_import')
  })
})

describe('buildPnl buckets event costs together', () => {
  test('event-tagged write-offs land in the event bucket, not stock written off, and events carry no costs', async () => {
    await env.DB.prepare(`
      INSERT INTO stock_movements (product_id, lot_id, movement_type, quantity, unit_cost_pence, occurred_at, reason, tag)
      VALUES (2000, 200, 'write_off', 1, 600, '2026-11-15T12:00:00.000Z', 'Marketing freebies', 'events')
    `).run()
    await env.DB.prepare(
      "INSERT INTO business_expenses (expense_date, category, description, amount_pence) VALUES ('2026-11-27', 'event_costs', 'Prizes', 2000)"
    ).run()

    const pnl = await buildPnl(env.DB, '2026-11-01', '2026-12-01')
    // Setup movement 47 (3035, untagged) is the only "stock written off"; the tagged one (600) is in the event bucket.
    // Setup movement 17 is 'Event use' and stays covered by its import expense, not the write-off line.
    expect(Number(pnl.expenses.stock_write_offs_pence)).toBe(3035)
    expect(Number(pnl.expenses.event_write_offs_pence)).toBe(600)
    expect(Number(pnl.expenses.event_goods_pence)).toBe(28033)
    // Totals count each cost once: 28033 (event_goods) + 2000 (event_costs) + 3035 (write-off) + 600 (event write-off)
    expect(Number(pnl.expenses.total_pence)).toBe(28033 + 2000 + 3035 + 600)
    // No per-event cost attribution: events come from ticket income only (none here)
    expect(pnl.events.length).toBe(0)
  })
})

async function getProduct2000() {
  return env.DB.prepare('SELECT stock_quantity FROM products WHERE id = 2000').first()
}

describe('buildPnl supplier bill extras', () => {
  test('FX allocation remainder on a settled foreign bill is rounding, not a cost without stock', async () => {
    // CubeGolem DE style bill: settlement 33746, lots 3x5171 + 3x6077 = 33744, 2p allocator remainder.
    const bill = await env.DB.prepare(`
      INSERT INTO supplier_bills (supplier, bill_date, reference, total_pence, invoice_currency, settlement_amount_pence)
      VALUES ('CubeGolem DE', '2026-11-26', 'CGDEP-2026-01791', 33746, 'EUR', 33746) RETURNING id
    `).first()
    await env.DB.prepare(
      'INSERT INTO stock_lots (product_id, received_date, supplier, quantity_received, quantity_remaining, unit_cost_pence, supplier_bill_id) VALUES (2000, \'2026-11-26\', \'CubeGolem DE\', 3, 3, 5171, ?)'
    ).bind(bill.id).run()
    await env.DB.prepare(
      'INSERT INTO stock_lots (product_id, received_date, supplier, quantity_received, quantity_remaining, unit_cost_pence, supplier_bill_id) VALUES (2000, \'2026-11-26\', \'CubeGolem DE\', 3, 3, 6077, ?)'
    ).bind(bill.id).run()

    // GBP bill with a genuine carriage charge: total 10000, stock 8000, extra 2000.
    const gbpBill = await env.DB.prepare(`
      INSERT INTO supplier_bills (supplier, bill_date, reference, total_pence, invoice_currency)
      VALUES ('UK Supplier', '2026-11-27', 'UK-1', 10000, 'GBP') RETURNING id
    `).first()
    await env.DB.prepare(
      'INSERT INTO stock_lots (product_id, received_date, supplier, quantity_received, quantity_remaining, unit_cost_pence, supplier_bill_id) VALUES (2000, \'2026-11-27\', \'UK Supplier\', 2, 2, 4000, ?)'
    ).bind(gbpBill.id).run()

    // Foreign bill with no stock received at all: still a real extra.
    const emptyBill = await env.DB.prepare(`
      INSERT INTO supplier_bills (supplier, bill_date, reference, total_pence, invoice_currency, settlement_amount_pence)
      VALUES ('Card Market', '2026-11-28', 'CM-9', 50000, 'EUR', 50000) RETURNING id
    `).first()

    const pnl = await buildPnl(env.DB, '2026-11-01', '2026-12-01')
    expect(Number(pnl.expenses.supplier_bill_extras_pence)).toBe(2000 + 50000)
    const extras = pnl.bill_extras.map(b => Number(b.id)).sort()
    expect(extras).toEqual([gbpBill.id, emptyBill.id].map(Number).sort())
    expect(extras).not.toContain(Number(bill.id))
  })
})

