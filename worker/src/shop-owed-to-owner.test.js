import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import {
  addImportLine,
  createImportSession,
  listOwedToOwner,
  repayOwnerOwed,
  todayIso
} from './shop-ledger.js'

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
  await env.DB.prepare(`
    INSERT INTO products (id, name, slug, stock_quantity, cost_tracked, catalog_status, is_active, price)
    VALUES (1638, 'Game X', 'game-x', 4, 0, 'listed', 1, 2000)
  `).run()
}

async function addExpense(expenseDate, category, description, amountPence, paidDate, paidFrom) {
  const row = await env.DB.prepare(`
    INSERT INTO business_expenses (expense_date, category, description, amount_pence, paid_date, paid_from)
    VALUES (?, ?, ?, ?, ?, ?) RETURNING id
  `).bind(expenseDate, category, description, amountPence, paidDate, paidFrom).first()
  return row.id
}

describe('owed to the owner', () => {
  it('lists owner-paid invoices and expenses, and repays them to the bank', async () => {
    await setup()

    // An invoice (import session) the owner paid personally.
    const session = await createImportSession(env.DB, {
      supplier: 'Supplier A',
      received_date: '2026-06-01',
      reference: 'INV-A',
      receipt_key: 'receipts/inv-a.pdf',
      paid_from: 'owner',
      paid_date: '2026-06-02'
    })
    expect(session.error).toBeUndefined()
    const line = await addImportLine(env.DB, session.id, {
      product_id: 1638, quantity: 2, unit_cost_pence: 100, entry_method: 'manual'
    })
    expect(line.error).toBeUndefined()

    const ownerExpense = await addExpense('2026-06-05', 'packaging', 'Boxes', 450, '2026-06-05', 'owner')
    const bankExpense = await addExpense('2026-06-06', 'postage', 'Postage', 300, '2026-06-06', 'bank')
    const unpaidExpense = await addExpense('2026-06-07', 'supplies', 'Tape', 120, null, null)

    let owed = await listOwedToOwner(env.DB)
    expect(owed.items.map(i => [i.kind, i.id])).toEqual([
      ['invoice', session.supplier_bill_id],
      ['expense', ownerExpense]
    ])
    expect(owed.invoice_pence).toBe(200)
    expect(owed.expense_pence).toBe(450)
    expect(owed.total_pence).toBe(650)
    expect(owed.items[0].label).toBe('Supplier A')
    expect(owed.items[0].reference).toBe('INV-A')
    expect(owed.items[1].label).toBe('Boxes')
    // Bank-paid and unpaid rows are not owed to the owner.
    expect(owed.items.find(i => i.id === bankExpense)).toBeUndefined()
    expect(owed.items.find(i => i.id === unpaidExpense)).toBeUndefined()

    // Repay the invoice on a given date: it becomes paid from the bank.
    const repaid = await repayOwnerOwed(env.DB, 'invoice', session.supplier_bill_id, '2026-07-05')
    expect(repaid).toEqual({ success: true, kind: 'invoice', id: session.supplier_bill_id, paid_from: 'bank', paid_date: '2026-07-05' })
    const bill = await env.DB.prepare('SELECT paid_from, paid_date, total_pence FROM supplier_bills WHERE id = ?')
      .bind(session.supplier_bill_id).first()
    expect(bill.paid_from).toBe('bank')
    expect(bill.paid_date).toBe('2026-07-05')
    expect(bill.total_pence).toBe(200)

    owed = await listOwedToOwner(env.DB)
    expect(owed.items.map(i => [i.kind, i.id])).toEqual([['expense', ownerExpense]])
    expect(owed.total_pence).toBe(450)
    expect(owed.invoice_pence).toBe(0)

    // Repaying again is rejected: it is no longer owed to the owner.
    expect((await repayOwnerOwed(env.DB, 'invoice', session.supplier_bill_id, '2026-07-06')).error).toBe('not_owed_to_owner')
    // Unknown kind, unknown id, and a non-owner row are rejected.
    expect((await repayOwnerOwed(env.DB, 'other', 1, null)).error).toBe('invalid_kind')
    expect((await repayOwnerOwed(env.DB, 'expense', 9999, null)).error).toBe('not_found')
    expect((await repayOwnerOwed(env.DB, 'expense', bankExpense, null)).error).toBe('not_owed_to_owner')

    // Repay the expense without a date: defaults to today.
    const repaidExpense = await repayOwnerOwed(env.DB, 'expense', ownerExpense, null)
    expect(repaidExpense.success).toBe(true)
    expect(repaidExpense.paid_date).toBe(todayIso())
    const expense = await env.DB.prepare('SELECT paid_from, paid_date FROM business_expenses WHERE id = ?').bind(ownerExpense).first()
    expect(expense.paid_from).toBe('bank')
    expect(expense.paid_date).toBe(todayIso())

    owed = await listOwedToOwner(env.DB)
    expect(owed.items).toEqual([])
    expect(owed.total_pence).toBe(0)
  })
})
