import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import {
  addImportLine,
  buildPnl,
  createImportSession,
  ensureLedgerSchema,
  receiveStock,
  recordOrderCosts,
  stockAtCost
} from './shop-ledger.js'

/**
 * Linking an invoice line to an existing product by product id ("just add stock"):
 * cost-tracked products gain the invoiced stock; products not yet cost-tracked open
 * cost tracking without the stock count moving (it was added manually earlier).
 * Sales only ever cost up to what came in via invoices; amending products.stock_quantity
 * by hand (now allowed in the Products tab) does not move anything in the accounts.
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
      completed_at TEXT, created_at TEXT, total INTEGER, shipping INTEGER DEFAULT 0,
      pay_later INTEGER DEFAULT 0, delivered_at TEXT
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
      (2001, 'Tracked game', 'tracked-game', 5, 0, 'listed', 1, 2000),
      (2002, 'Uncosted game', 'uncosted-game', 3, 0, 'listed', 1, 2000),
      (2003, 'Sold-out game', 'sold-out-game', 0, 0, 'listed', 1, 2000)
  `).run()
  // ensureLedgerSchema only creates the ledger tables on the first call per isolate and
  // each test gets a fresh D1, so create them here explicitly.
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
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS business_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL, category TEXT NOT NULL, description TEXT, amount_pence INTEGER NOT NULL,
      paid_date TEXT, paid_from TEXT, import_line_id INTEGER, receipt_key TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_import_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier TEXT NOT NULL, received_date TEXT NOT NULL, reference TEXT, receipt_url TEXT, receipt_key TEXT,
      notes TEXT, paid_date TEXT, paid_from TEXT, supplier_bill_id INTEGER,
      invoice_currency TEXT NOT NULL DEFAULT 'GBP', settlement_amount_pence INTEGER, foreign_goods_total_minor INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_import_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL, product_id INTEGER NOT NULL, ean TEXT, name TEXT,
      quantity INTEGER NOT NULL, unit_cost_pence INTEGER NOT NULL, entry_method TEXT NOT NULL,
      lot_id INTEGER, opens_existing_stock INTEGER DEFAULT 0,
      unit_foreign_minor INTEGER, bundle_name TEXT, bundle_ean TEXT, bundle_quantity INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS finance_settings (key TEXT PRIMARY KEY, value TEXT)').run()
  await env.DB.prepare(`INSERT OR IGNORE INTO finance_settings (key, value) VALUES ('books_start_date', '2026-01-01')`).run()
  await ensureLedgerSchema(env.DB)
}

async function newSession(receivedDate, reference) {
  const session = await createImportSession(env.DB, {
    supplier: 'Distributor',
    received_date: receivedDate,
    reference,
    receipt_key: `receipts/${reference}.pdf`,
    paid_from: 'bank',
    paid_date: receivedDate
  })
  expect(session.error).toBeUndefined()
  return session
}

describe('invoice line linked to an existing product adds stock through the existing path', () => {
  it('links to a cost-tracked product, records the cost batch, and leaves the shop stock count alone', async () => {
    await setup()
    await receiveStock(env.DB, {
      product_id: 2001, quantity: 4, unit_cost_pence: 100,
      supplier: 'Distributor', received_date: '2026-01-10'
    })
    const session = await newSession('2026-06-01', 'INV-LINK-1')
    const added = await addImportLine(env.DB, session.id, {
      product_id: 2001, quantity: 6, unit_cost_pence: 150, entry_method: 'manual'
    })
    expect(added.error).toBeUndefined()
    expect(added.created_product).toBe(false)
    expect(added.opens_existing_stock).toBe(true)
    expect(added.product_name).toBe('Tracked game')
    // The shop stock count is not touched by the import; only the amend pop-up or the
    // Products tab changes it. The cost batch is recorded either way.
    expect(added.stock_quantity).toBe(9)

    const product = await env.DB.prepare('SELECT stock_quantity, cost_tracked FROM products WHERE id = 2001').first()
    expect(product.stock_quantity).toBe(9)
    expect(product.cost_tracked).toBe(1)

    const lot = await env.DB.prepare('SELECT quantity_received, quantity_remaining, unit_cost_pence, received_date FROM stock_lots WHERE id = ?')
      .bind(added.lot_id).first()
    expect([lot.quantity_received, lot.quantity_remaining, lot.unit_cost_pence, lot.received_date])
      .toEqual([6, 6, 150, '2026-06-01'])

    const bill = await env.DB.prepare('SELECT total_pence FROM supplier_bills WHERE id = ?')
      .bind(session.supplier_bill_id).first()
    expect(bill.total_pence).toBe(6 * 150)
  })

  it('opens cost tracking without touching the stock count on a product that is not cost-tracked yet', async () => {
    await setup()
    const session = await newSession('2026-06-01', 'INV-LINK-2')
    const added = await addImportLine(env.DB, session.id, {
      product_id: 2002, quantity: 10, unit_cost_pence: 250, entry_method: 'manual'
    })
    expect(added.error).toBeUndefined()
    expect(added.opens_existing_stock).toBe(true)
    expect(added.stock_quantity).toBe(3)

    const product = await env.DB.prepare('SELECT stock_quantity, cost_tracked FROM products WHERE id = 2002').first()
    expect(product.stock_quantity).toBe(3)
    expect(product.cost_tracked).toBe(1)
  })

  it('costs sales only up to what came in via invoices, and a manual stock edit does not move the accounts', async () => {
    await setup()
    // Product 2003 starts cost-tracked with a 3-unit batch received 2026-05-01.
    await receiveStock(env.DB, {
      product_id: 2003, quantity: 3, unit_cost_pence: 100,
      supplier: 'Distributor', received_date: '2026-05-01'
    })
    // Sell 5 on 2026-06-01: only the 3 received units can be costed.
    await env.DB.prepare(`
      INSERT INTO orders (id, order_number, email, name, payment_status, sale_channel, payment_method, completed_at, created_at, total)
      VALUES (9, 'SALE-9', 'd@example.com', 'Dan', 'PAID', 'online', 'bank', '2026-06-01T12:00:00.000Z', '2026-06-01T12:00:00.000Z', 10000)
    `).run()
    await env.DB.prepare(`
      INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price, subtotal)
      VALUES (9, 9, 2003, 'Sold-out game', 5, 2000, 10000)
    `).run()
    await recordOrderCosts(env.DB, 9, '2026-06-01T12:00:00.000Z')

    const costed = await env.DB.prepare(`
      SELECT COALESCE(SUM(quantity), 0) AS qty FROM stock_movements
      WHERE order_item_id = 9 AND movement_type = 'sale' AND lot_id IS NOT NULL
    `).first()
    const uncosted = await env.DB.prepare(`
      SELECT COALESCE(SUM(quantity), 0) AS qty FROM stock_movements
      WHERE order_item_id = 9 AND movement_type = 'sale' AND lot_id IS NULL AND reason = 'no_cost_batch'
    `).first()
    expect(costed.qty).toBe(3)
    expect(uncosted.qty).toBe(2)

    let pnl = await buildPnl(env.DB, '2026-06-01', '2026-06-30')
    expect(pnl.cost_of_goods_sold_pence).toBe(300)
    expect(pnl.counts.uncosted_units).toBe(2)
    expect(await stockAtCost(env.DB, '2026-06-30')).toBe(0)

    // A later invoice for 2 more arrives after the sale date: the backfill is fully
    // retrospective, so the remaining 2 units of the 5-sale are costed from this batch.
    const session = await newSession('2026-07-01', 'INV-LINK-3')
    const added = await addImportLine(env.DB, session.id, {
      product_id: 2003, quantity: 2, unit_cost_pence: 120, entry_method: 'manual'
    })
    expect(added.error).toBeUndefined()
    expect(added.backfilled_units).toBe(2)
    expect(added.backfilled_cost_pence).toBe(240)

    pnl = await buildPnl(env.DB, '2026-06-01', '2026-07-31')
    expect(pnl.cost_of_goods_sold_pence).toBe(300 + 240)
    expect(pnl.counts.uncosted_units).toBe(0)
    expect(await stockAtCost(env.DB, '2026-07-31')).toBe(0)

    // Amending the shop stock count by hand (as the Products tab now allows) changes
    // only the sellable count; COGS and stock value still come from the batches.
    await env.DB.prepare('UPDATE products SET stock_quantity = 99, updated_at = ? WHERE id = 2003')
      .bind(new Date().toISOString()).run()
    const product = await env.DB.prepare('SELECT stock_quantity FROM products WHERE id = 2003').first()
    expect(product.stock_quantity).toBe(99)
    pnl = await buildPnl(env.DB, '2026-06-01', '2026-07-31')
    expect(pnl.cost_of_goods_sold_pence).toBe(300 + 240)
    expect(pnl.counts.uncosted_units).toBe(0)
    expect(await stockAtCost(env.DB, '2026-07-31')).toBe(0)
  })

  it('selling 3 with no stock, then importing 2, converts exactly 2 of the 3 sales into costed stock', async () => {
    await setup()
    // Product is cost-tracked but has no batches: the sale of 3 is entirely uncosted.
    await receiveStock(env.DB, { product_id: 2002, quantity: 1, unit_cost_pence: 100, supplier: 'S', received_date: '2026-05-01' })
    await env.DB.prepare('UPDATE stock_lots SET quantity_remaining = 0 WHERE product_id = 2002').run()
    await env.DB.prepare(`
      INSERT INTO orders (id, order_number, email, name, payment_status, sale_channel, payment_method, completed_at, created_at, total)
      VALUES (8, 'SALE-8', 'f@example.com', 'Fay', 'PAID', 'online', 'bank', '2026-06-10T12:00:00.000Z', '2026-06-10T12:00:00.000Z', 6000)
    `).run()
    await env.DB.prepare(`
      INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price, subtotal)
      VALUES (8, 8, 2002, 'Uncosted game', 3, 2000, 6000)
    `).run()
    await recordOrderCosts(env.DB, 8, '2026-06-10T12:00:00.000Z')
    const before = await env.DB.prepare(`
      SELECT COALESCE(SUM(quantity), 0) AS qty FROM stock_movements
      WHERE order_item_id = 8 AND movement_type = 'sale' AND lot_id IS NULL
    `).first()
    expect(before.qty).toBe(3)

    // The invoice for 2 arrives after the sale and is entered now.
    const session = await newSession('2026-06-20', 'INV-LINK-4')
    const added = await addImportLine(env.DB, session.id, {
      product_id: 2002, quantity: 2, unit_cost_pence: 120, entry_method: 'manual'
    })
    expect(added.error).toBeUndefined()
    expect(added.backfilled_units).toBe(2)
    expect(added.backfilled_cost_pence).toBe(240)

    const after = await env.DB.prepare(`
      SELECT
        (SELECT COALESCE(SUM(quantity), 0) FROM stock_movements WHERE order_item_id = 8 AND movement_type = 'sale' AND lot_id IS NOT NULL) AS costed,
        (SELECT COALESCE(SUM(quantity), 0) FROM stock_movements WHERE order_item_id = 8 AND movement_type = 'sale' AND lot_id IS NULL) AS uncosted,
        (SELECT substr(occurred_at, 1, 10) FROM stock_movements WHERE order_item_id = 8 AND movement_type = 'sale' AND lot_id IS NOT NULL LIMIT 1) AS costed_on
    `).first()
    expect(after.costed).toBe(2)
    expect(after.uncosted).toBe(1)
    expect(after.costed_on).toBe('2026-06-10')

    const pnl = await buildPnl(env.DB, '2026-06-01', '2026-06-30')
    expect(pnl.cost_of_goods_sold_pence).toBe(240)
    expect(pnl.counts.uncosted_units).toBe(1)
  })
})
