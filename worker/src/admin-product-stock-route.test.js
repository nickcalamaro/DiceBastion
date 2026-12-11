import { env, SELF } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { ensureLedgerSchema, receiveStock } from './shop-ledger.js'

const SESSION_TOKEN = 'test-admin-session-token'
const ADMIN_EMAIL = 'admin@example.com'
const AUTH = { 'X-Session-Token': SESSION_TOKEN, 'Content-Type': 'application/json' }

/**
 * PUT /admin/products/:id must accept a stock_quantity-only update even for a
 * cost-tracked product (the amend-quantity pop-up sends exactly that). Regression
 * test for the old guard that discarded stock_quantity on cost-tracked products,
 * which made the pop-up fail with 400 no_fields_to_update.
 */
async function setup() {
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
      id INTEGER PRIMARY KEY,
      name TEXT, slug TEXT UNIQUE, stock_quantity INTEGER DEFAULT 0, cost_tracked INTEGER DEFAULT 0,
      catalog_status TEXT, is_active INTEGER DEFAULT 1, ean TEXT, price INTEGER,
      image_url TEXT, category TEXT, description TEXT, summary TEXT, full_description TEXT,
      currency TEXT DEFAULT 'GBP', created_at TEXT, updated_at TEXT
    )
  `).run()
  await env.DB.prepare('DELETE FROM user_sessions').run()
  await env.DB.prepare('DELETE FROM users').run()
  await env.DB.prepare('DELETE FROM products').run()
  // Each test gets a fresh D1 while ensureLedgerSchema only creates these on the first
  // call per isolate, so create them explicitly.
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS supplier_bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier TEXT NOT NULL, bill_date TEXT NOT NULL, reference TEXT, total_pence INTEGER NOT NULL,
      paid_date TEXT, paid_from TEXT, notes TEXT,
      invoice_currency TEXT NOT NULL DEFAULT 'GBP', settlement_amount_pence INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL, received_date TEXT NOT NULL, supplier TEXT,
      quantity_received INTEGER NOT NULL, quantity_remaining INTEGER NOT NULL,
      unit_cost_pence INTEGER NOT NULL, supplier_bill_id INTEGER, notes TEXT, unit_foreign_minor INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL, lot_id INTEGER, order_id INTEGER, order_item_id INTEGER,
      movement_type TEXT NOT NULL, quantity INTEGER NOT NULL, unit_cost_pence INTEGER NOT NULL DEFAULT 0,
      occurred_at TEXT NOT NULL, reason TEXT, tag TEXT
    )
  `).run()
  await env.DB.prepare(`INSERT INTO users (user_id, email, name, is_admin, is_active) VALUES (1, ?, 'Admin', 1, 1)`).bind(ADMIN_EMAIL).run()
  await env.DB.prepare(
    "INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (1, ?, '2999-01-01T00:00:00.000Z')"
  ).bind(SESSION_TOKEN).run()
  await env.DB.prepare(`
    INSERT INTO products (id, name, slug, stock_quantity, cost_tracked, catalog_status, is_active, price)
    VALUES (1638, 'Tracked game', 'tracked-game', 4, 0, 'listed', 1, 2000)
  `).run()
  await ensureLedgerSchema(env.DB)
  // Make the product cost-tracked via a real batch.
  await receiveStock(env.DB, {
    product_id: 1638, quantity: 3, unit_cost_pence: 100,
    supplier: 'Distributor', received_date: '2026-05-01'
  })
}

describe('PUT /admin/products/:id stock_quantity on a cost-tracked product', () => {
  it('accepts a stock-only update and does not touch the cost batches', async () => {
    await setup()
    const before = await env.DB.prepare('SELECT stock_quantity, cost_tracked FROM products WHERE id = 1638').first()
    expect(Number(before.cost_tracked)).toBe(1)
    expect(Number(before.stock_quantity)).toBe(7)

    const res = await SELF.fetch('http://do/admin/products/1638', {
      method: 'PUT',
      headers: AUTH,
      body: JSON.stringify({ stock_quantity: 12 })
    })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.error).toBeUndefined()

    const after = await env.DB.prepare('SELECT stock_quantity, cost_tracked FROM products WHERE id = 1638').first()
    expect(Number(after.stock_quantity)).toBe(12)
    expect(Number(after.cost_tracked)).toBe(1)
    const lots = await env.DB.prepare('SELECT quantity_received, quantity_remaining FROM stock_lots WHERE product_id = 1638').first()
    expect(Number(lots.quantity_received)).toBe(3)
    expect(Number(lots.quantity_remaining)).toBe(3)
  })

  it('rejects an invalid stock_quantity with a clear error', async () => {
    await setup()
    const res = await SELF.fetch('http://do/admin/products/1638', {
      method: 'PUT',
      headers: AUTH,
      body: JSON.stringify({ stock_quantity: -2 })
    })
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toBe('invalid_stock_quantity')
  })
})
