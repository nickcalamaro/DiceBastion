import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import {
  addImportLine,
  buildPnl,
  createImportSession,
  recordOrderCosts,
  stockAtCost
} from './shop-ledger.js'

/**
 * Two invoices (stock import sessions) referencing the same products 1638 and 1639.
 * Each line must create its own cost batch linked to its own invoice, and COGS on a
 * sale must come from those batches FIFO across invoices, not from a single product cost.
 */
async function setup() {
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
      payment_method TEXT, credit_applied_pence INTEGER DEFAULT 0,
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
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY,
      transaction_type TEXT, order_ref TEXT, amount REAL, created_at TEXT,
      sumup_transaction_code TEXT, payment_status TEXT, payment_method TEXT,
      credit_applied_pence INTEGER DEFAULT 0
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS events (
      event_id INTEGER PRIMARY KEY,
      event_name TEXT, event_datetime TEXT,
      membership_price INTEGER DEFAULT 0, non_membership_price INTEGER DEFAULT 0
    )
  `).run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memberships (plan TEXT, order_ref TEXT)').run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS store_credit_ledger (
      id INTEGER PRIMARY KEY, entry_type TEXT, delta_pence INTEGER, created_at TEXT
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS sumup_payouts (
      transaction_code TEXT, fee_pence INTEGER, amount_pence INTEGER
    )
  `).run()
  await env.DB.prepare('DELETE FROM transactions').run()
  await env.DB.prepare('DELETE FROM order_items').run()
  await env.DB.prepare('DELETE FROM orders').run()
  await env.DB.prepare('DELETE FROM products').run()
  await env.DB.prepare(`
    INSERT INTO products (id, name, slug, stock_quantity, cost_tracked, catalog_status, is_active, price)
    VALUES
      (1638, 'Game X', 'game-x', 4, 0, 'listed', 1, 2000),
      (1639, 'Game Y', 'game-y', 2, 0, 'listed', 1, 5000)
  `).run()
}

describe('two invoices referencing the same products', () => {
  it('links each line to its own invoice and generates COGS from those invoices', async () => {
    await setup()

    // Invoice A: supplier A, 2 of product 1638 at 100p, 2 of product 1639 at 300p.
    const sessionA = await createImportSession(env.DB, {
      supplier: 'Supplier A',
      received_date: '2026-06-01',
      reference: 'INV-A',
      receipt_key: 'receipts/inv-a.pdf',
      paid_from: 'bank',
      paid_date: '2026-06-01'
    })
    expect(sessionA.error).toBeUndefined()
    const lineA1 = await addImportLine(env.DB, sessionA.id, {
      product_id: 1638, quantity: 2, unit_cost_pence: 100, entry_method: 'manual'
    })
    const lineA2 = await addImportLine(env.DB, sessionA.id, {
      product_id: 1639, quantity: 2, unit_cost_pence: 300, entry_method: 'manual'
    })
    expect(lineA1.error).toBeUndefined()
    expect(lineA2.error).toBeUndefined()
    expect(lineA1.created_product).toBe(false)
    expect(lineA2.created_product).toBe(false)

    // Invoice B: supplier B, 3 more of product 1638 at a different price, 250p.
    const sessionB = await createImportSession(env.DB, {
      supplier: 'Supplier B',
      received_date: '2026-06-10',
      reference: 'INV-B',
      receipt_key: 'receipts/inv-b.pdf',
      paid_from: 'bank',
      paid_date: '2026-06-10'
    })
    expect(sessionB.error).toBeUndefined()
    const lineB1 = await addImportLine(env.DB, sessionB.id, {
      product_id: 1638, quantity: 3, unit_cost_pence: 250, entry_method: 'manual'
    })
    const lineB2 = await addImportLine(env.DB, sessionB.id, {
      product_id: 1639, quantity: 1, unit_cost_pence: 400, entry_method: 'manual'
    })
    expect(lineB1.error).toBeUndefined()
    expect(lineB2.error).toBeUndefined()

    // Each invoice (supplier bill) carries only its own lines.
    const billA = await env.DB.prepare('SELECT total_pence, supplier, reference FROM supplier_bills WHERE id = ?')
      .bind(sessionA.supplier_bill_id).first()
    const billB = await env.DB.prepare('SELECT total_pence, supplier, reference FROM supplier_bills WHERE id = ?')
      .bind(sessionB.supplier_bill_id).first()
    expect(billA.total_pence).toBe(2 * 100 + 2 * 300)
    expect(billA.supplier).toBe('Supplier A')
    expect(billB.total_pence).toBe(3 * 250 + 1 * 400)
    expect(billB.supplier).toBe('Supplier B')

    // One cost batch per line, each linked to the invoice it came from.
    const lots = await env.DB.prepare(`
      SELECT product_id, quantity_received, unit_cost_pence, supplier_bill_id
      FROM stock_lots WHERE product_id IN (1638, 1639)
      ORDER BY product_id, received_date, id
    `).all()
    expect(lots.results.map(l => [l.product_id, l.quantity_received, l.unit_cost_pence, l.supplier_bill_id])).toEqual([
      [1638, 2, 100, sessionA.supplier_bill_id],
      [1638, 3, 250, sessionB.supplier_bill_id],
      [1639, 2, 300, sessionA.supplier_bill_id],
      [1639, 1, 400, sessionB.supplier_bill_id]
    ])

    // Sell 4 of product 1638 and 1 of product 1639 after both invoices arrived.
    await env.DB.prepare(`
      INSERT INTO orders (id, order_number, email, name, payment_status, sale_channel, payment_method, completed_at, created_at, total)
      VALUES (1, 'SALE-1', 'c@example.com', 'Cleo', 'PAID', 'online', 'bank', '2026-06-20T12:00:00.000Z', '2026-06-20T12:00:00.000Z', 13000)
    `).run()
    await env.DB.prepare(`
      INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price, subtotal)
      VALUES
        (1, 1, 1638, 'Game X', 4, 2000, 8000),
        (2, 1, 1639, 'Game Y', 1, 5000, 5000)
    `).run()
    await recordOrderCosts(env.DB, 1, '2026-06-20T12:00:00.000Z')

    // FIFO across the two invoices: 2 at 100p from invoice A, then 2 at 250p from invoice B.
    const moves1638 = await env.DB.prepare(`
      SELECT sm.quantity, sm.unit_cost_pence, l.supplier_bill_id
      FROM stock_movements sm JOIN stock_lots l ON l.id = sm.lot_id
      WHERE sm.order_item_id = 1 AND sm.movement_type = 'sale'
      ORDER BY sm.id
    `).all()
    expect(moves1638.results.map(m => [m.quantity, m.unit_cost_pence, m.supplier_bill_id])).toEqual([
      [2, 100, sessionA.supplier_bill_id],
      [2, 250, sessionB.supplier_bill_id]
    ])
    // Product 1639 sells from the older lot first: invoice A's 300p batch.
    const move1639 = await env.DB.prepare(`
      SELECT sm.quantity, sm.unit_cost_pence, l.supplier_bill_id
      FROM stock_movements sm JOIN stock_lots l ON l.id = sm.lot_id
      WHERE sm.order_item_id = 2 AND sm.movement_type = 'sale'
    `).first()
    expect(move1639.quantity).toBe(1)
    expect(move1639.unit_cost_pence).toBe(300)
    expect(move1639.supplier_bill_id).toBe(sessionA.supplier_bill_id)

    // The accounts pick the cost up from the invoice-linked batches.
    await env.DB.prepare(`UPDATE finance_settings SET value = '2026-01-01' WHERE key = 'books_start_date'`).run()
    const pnl = await buildPnl(env.DB, '2026-06-01', '2026-06-30')
    expect(pnl.cost_of_goods_sold_pence).toBe(2 * 100 + 2 * 250 + 300)
    const byProduct = new Map(pnl.products.map(p => [p.product_id, p]))
    expect(byProduct.get(1638).cogs_pence).toBe(700)
    expect(byProduct.get(1638).revenue_pence).toBe(8000)
    expect(byProduct.get(1639).cogs_pence).toBe(300)
    expect(byProduct.get(1639).revenue_pence).toBe(5000)

    // Stock on hand at cost is what remains of both invoices after the sale.
    expect(await stockAtCost(env.DB, '2026-06-30')).toBe(250 + 300 + 400)
  })
})
