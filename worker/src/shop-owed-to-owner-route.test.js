import { env, SELF } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { addImportLine, createImportSession, ensureLedgerSchema } from './shop-ledger.js'

const SESSION_TOKEN = 'test-owner-session-token'
const OWNER_EMAIL = 'ncalamaro@gmail.com'
const AUTH = { 'X-Session-Token': SESSION_TOKEN, 'Content-Type': 'application/json' }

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
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY,
      order_number TEXT, email TEXT, name TEXT, payment_status TEXT, sale_channel TEXT,
      completed_at TEXT, created_at TEXT, total INTEGER, shipping INTEGER DEFAULT 0
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY,
      order_id INTEGER, product_id INTEGER, product_name TEXT,
      quantity INTEGER, unit_price INTEGER, subtotal INTEGER
    )
  `).run()
  await env.DB.prepare('DELETE FROM order_items').run()
  await env.DB.prepare('DELETE FROM orders').run()
  await env.DB.prepare('DELETE FROM products').run()
  await env.DB.prepare('DELETE FROM users').run()
  await env.DB.prepare('DELETE FROM user_sessions').run()
  await env.DB.prepare(`INSERT INTO users (user_id, email, name, is_admin, is_active) VALUES (1, ?, 'Owner', 1, 1)`).bind(OWNER_EMAIL).run()
  await env.DB.prepare(
    "INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (1, ?, '2999-01-01T00:00:00.000Z')"
  ).bind(SESSION_TOKEN).run()
  await env.DB.prepare(`
    INSERT INTO products (id, name, slug, stock_quantity, cost_tracked, catalog_status, is_active, price)
    VALUES (1638, 'Game X', 'game-x', 4, 0, 'listed', 1, 2000)
  `).run()
  await ensureLedgerSchema(env.DB)
}

describe('GET /admin/finance/owed-to-owner and repay route', () => {
  it('returns owner-paid invoices and expenses over HTTP and repays them to the bank', async () => {
    await setup()

    // Owner-paid invoice via an import session, plus a bank-paid one that must not appear.
    const ownerSession = await createImportSession(env.DB, {
      supplier: 'Supplier A',
      received_date: '2026-06-01',
      reference: 'INV-A',
      receipt_key: 'receipts/inv-a.pdf',
      paid_from: 'owner',
      paid_date: '2026-06-02'
    })
    expect(ownerSession.error).toBeUndefined()
    expect((await addImportLine(env.DB, ownerSession.id, {
      product_id: 1638, quantity: 2, unit_cost_pence: 100, entry_method: 'manual'
    })).error).toBeUndefined()

    const bankSession = await createImportSession(env.DB, {
      supplier: 'Supplier B',
      received_date: '2026-06-03',
      reference: 'INV-B',
      receipt_key: 'receipts/inv-b.pdf',
      paid_from: 'bank',
      paid_date: '2026-06-03'
    })
    expect((await addImportLine(env.DB, bankSession.id, {
      product_id: 1638, quantity: 1, unit_cost_pence: 500, entry_method: 'manual'
    })).error).toBeUndefined()

    await env.DB.prepare(`
      INSERT INTO business_expenses (expense_date, category, description, amount_pence, paid_date, paid_from)
      VALUES ('2026-06-05', 'packaging', 'Boxes', 450, '2026-06-05', 'owner')
    `).run()

    const res = await SELF.fetch('https://localhost/admin/finance/owed-to-owner', { headers: AUTH })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.items.map(i => [i.kind, i.id])).toEqual([
      ['invoice', ownerSession.supplier_bill_id],
      ['expense', 1]
    ])
    expect(data.invoice_pence).toBe(200)
    expect(data.expense_pence).toBe(450)
    expect(data.total_pence).toBe(650)

    // Non-owner requests are forbidden.
    const anon = await SELF.fetch('https://localhost/admin/finance/owed-to-owner')
    expect(anon.status).toBe(401)

    // Repay the invoice over HTTP.
    const repay = await SELF.fetch(
      `https://localhost/admin/finance/owed-to-owner/invoice/${ownerSession.supplier_bill_id}/repay`,
      { method: 'POST', headers: AUTH, body: JSON.stringify({ paid_date: '2026-07-05' }) }
    )
    expect(repay.status).toBe(200)
    expect(await repay.json()).toEqual({
      success: true, kind: 'invoice', id: ownerSession.supplier_bill_id, paid_from: 'bank', paid_date: '2026-07-05'
    })

    const after = await (await SELF.fetch('https://localhost/admin/finance/owed-to-owner', { headers: AUTH })).json()
    expect(after.items.map(i => [i.kind, i.id])).toEqual([['expense', 1]])
    expect(after.total_pence).toBe(450)

    // Repaying again is a 409.
    const again = await SELF.fetch(
      `https://localhost/admin/finance/owed-to-owner/invoice/${ownerSession.supplier_bill_id}/repay`,
      { method: 'POST', headers: AUTH, body: JSON.stringify({}) }
    )
    expect(again.status).toBe(409)
  })
})
