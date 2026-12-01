import { expect, test, describe, beforeAll } from 'vitest'
import { env, SELF } from 'cloudflare:test'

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
      reason TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS business_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      event_id INTEGER,
      description TEXT,
      amount_pence INTEGER NOT NULL,
      paid_date TEXT,
      paid_from TEXT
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
