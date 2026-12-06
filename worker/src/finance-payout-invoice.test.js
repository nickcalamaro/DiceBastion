import { env, SELF } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import {
  addImportLine,
  createImportSession,
  ensureLedgerSchema,
  listOwedToOwner,
  owedItemReceiptKey,
  repayOwnerOwedBatch
} from './shop-ledger.js'
import { buildPayoutReceiptPack, buildPayoutReceiptPdf } from './payout-receipt.js'
import { buildClubInvoicePdf } from './club-invoice.js'
import { collectClubSales } from './accounts-sales.js'
import { unzipStore } from './zip-store.js'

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
      payment_method TEXT, completed_at TEXT, created_at TEXT, total INTEGER, shipping INTEGER DEFAULT 0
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
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memberships (plan TEXT, order_ref TEXT)').run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS sumup_payouts (
      transaction_code TEXT, fee_pence INTEGER, amount_pence INTEGER
    )
  `).run()
  await env.DB.prepare('DELETE FROM transactions').run()
  await env.DB.prepare('DELETE FROM memberships').run()
  await env.DB.prepare('DELETE FROM sumup_payouts').run()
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

describe('batch repay with payout receipt', () => {
  it('repays selected items over HTTP and returns a payout receipt pack', async () => {
    await setup()

    const sessionA = await createImportSession(env.DB, {
      supplier: 'Supplier A', received_date: '2026-06-01', reference: 'INV-A',
      receipt_key: 'receipts/inv-a.pdf', paid_from: 'owner', paid_date: '2026-06-02'
    })
    const sessionB = await createImportSession(env.DB, {
      supplier: 'Supplier B', received_date: '2026-06-03', reference: 'INV-B',
      receipt_key: 'receipts/inv-b.pdf', paid_from: 'owner', paid_date: '2026-06-03'
    })
    await addImportLine(env.DB, sessionA.id, { product_id: 1638, quantity: 2, unit_cost_pence: 100, entry_method: 'manual' })
    await addImportLine(env.DB, sessionB.id, { product_id: 1638, quantity: 1, unit_cost_pence: 500, entry_method: 'manual' })
    await env.DB.prepare(`
      INSERT INTO business_expenses (expense_date, category, description, amount_pence, paid_date, paid_from, receipt_key)
      VALUES ('2026-06-05', 'packaging', 'Boxes', 450, '2026-06-05', 'owner', 'receipts/boxes.pdf')
    `).run()

    // All three are owed to the owner.
    let owed = await listOwedToOwner(env.DB)
    expect(owed.total_pence).toBe(200 + 500 + 450)

    // Receipt keys resolve: invoice via its import session, expense directly.
    expect(await owedItemReceiptKey(env.DB, 'invoice', sessionA.supplier_bill_id)).toBe('receipts/inv-a.pdf')
    expect(await owedItemReceiptKey(env.DB, 'expense', 1)).toBe('receipts/boxes.pdf')

    // Batch repay two of them via HTTP.
    const res = await SELF.fetch('https://localhost/admin/finance/owed-to-owner/repay-batch', {
      method: 'POST',
      headers: AUTH,
      body: JSON.stringify({
        paid_date: '2026-07-05',
        items: [
          { kind: 'invoice', id: sessionA.supplier_bill_id },
          { kind: 'expense', id: 1 }
        ]
      })
    })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.success).toBe(true)
    expect(data.paid_date).toBe('2026-07-05')
    expect(data.total_pence).toBe(650)
    expect(data.repaid).toHaveLength(2)

    const billA = await env.DB.prepare('SELECT paid_from, paid_date FROM supplier_bills WHERE id = ?').bind(sessionA.supplier_bill_id).first()
    expect(billA.paid_from).toBe('bank')
    expect(billA.paid_date).toBe('2026-07-05')
    const billB = await env.DB.prepare('SELECT paid_from FROM supplier_bills WHERE id = ?').bind(sessionB.supplier_bill_id).first()
    expect(billB.paid_from).toBe('owner')

    owed = await listOwedToOwner(env.DB)
    expect(owed.items.map(i => [i.kind, i.id])).toEqual([['invoice', sessionB.supplier_bill_id]])

    // A batch containing a non-owner row changes nothing.
    const bad = await repayOwnerOwedBatch(env.DB, [
      { kind: 'invoice', id: sessionB.supplier_bill_id },
      { kind: 'invoice', id: sessionA.supplier_bill_id }
    ], '2026-07-06')
    expect(bad.error).toBe('not_owed_to_owner')
    const stillOwner = await env.DB.prepare('SELECT paid_from FROM supplier_bills WHERE id = ?').bind(sessionB.supplier_bill_id).first()
    expect(stillOwner.paid_from).toBe('owner')
  })

  it('builds a payout receipt zip with the constituent receipts attached', async () => {
    const fakeBucket = {
      async get(key) {
        if (key === 'receipts/inv-a.pdf') {
          return { arrayBuffer: async () => new TextEncoder().encode('%PDF-fake-inv-a').buffer }
        }
        if (key === 'receipts/boxes.pdf') {
          return { arrayBuffer: async () => new TextEncoder().encode('%PDF-fake-boxes').buffer }
        }
        return null
      }
    }
    const pack = await buildPayoutReceiptPack(fakeBucket, {
      paidDate: '2026-07-05',
      totalPence: 650,
      items: [
        { kind: 'invoice', id: 10, label: 'Supplier A', reference: 'INV-A', item_date: '2026-06-01', amount_pence: 200, receipt_key: 'receipts/inv-a.pdf' },
        { kind: 'expense', id: 3, label: 'Boxes', reference: null, item_date: '2026-06-05', amount_pence: 450, receipt_key: 'receipts/boxes.pdf' },
        { kind: 'invoice', id: 11, label: 'Supplier C', reference: null, item_date: '2026-06-07', amount_pence: 0, receipt_key: null }
      ]
    })
    expect(pack.files).toEqual([
      'payout-receipt.pdf',
      'receipts/invoice-10-inv-a.pdf',
      'receipts/expense-3-boxes.pdf'
    ])
    const files = unzipStore(pack.data)
    const pdf = files.find(f => f.name === 'payout-receipt.pdf')
    expect(pdf).toBeTruthy()
    const text = new TextDecoder().decode(pdf.data)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('Payout receipt')
    expect(text).toContain('Supplier A')
    expect(files.find(f => f.name === 'receipts/invoice-10-inv-a.pdf')).toBeTruthy()
    expect(files.find(f => f.name === 'receipts/expense-3-boxes.pdf')).toBeTruthy()

    // Without a bucket, the pack still contains the PDF only.
    const noBucket = await buildPayoutReceiptPack(null, {
      paidDate: '2026-07-05',
      totalPence: 200,
      items: [{ kind: 'invoice', id: 10, label: 'Supplier A', reference: null, item_date: '2026-06-01', amount_pence: 200, receipt_key: 'receipts/inv-a.pdf' }]
    })
    expect(noBucket.files).toEqual(['payout-receipt.pdf'])
  })
})

describe('club invoice', () => {
  it('serves a PDF invoice for a period over HTTP and builds one from sales data', async () => {
    await setup()
    await env.DB.prepare(`
      INSERT INTO transactions (id, transaction_type, order_ref, amount, created_at, sumup_transaction_code, payment_status, payment_method)
      VALUES
        (1, 'renewal', 'RENEW-1', 25, '2026-06-10T10:00:00.000Z', 'TX1', 'PAID', 'sumup'),
        (2, 'membership', 'MEMB-1', 10, '2026-06-11T10:00:00.000Z', 'TX2', 'PAID', 'sumup')
    `).run()
    await env.DB.prepare(`INSERT INTO memberships (plan, order_ref) VALUES ('monthly', 'MEMB-1')`).run()
    await env.DB.prepare(`
      INSERT INTO orders (id, order_number, email, name, payment_status, sale_channel, payment_method, completed_at, created_at, total)
      VALUES (1, 'W1', 'walk-in', 'Walk-in', 'PAID', 'online', 'sumup', '2026-06-12T20:00:00.000Z', '2026-06-12T20:00:00.000Z', 850)
    `).run()
    // An unpaid order and one outside the range must not be invoiced.
    await env.DB.prepare(`
      INSERT INTO orders (id, order_number, email, name, payment_status, sale_channel, payment_method, completed_at, created_at, total)
      VALUES
        (2, 'W2', 'walk-in', 'Walk-in', 'PENDING', 'online', 'sumup', '2026-06-13T20:00:00.000Z', '2026-06-13T20:00:00.000Z', 500),
        (3, 'W3', 'walk-in', 'Walk-in', 'PAID', 'online', 'sumup', '2026-07-01T20:00:00.000Z', '2026-07-01T20:00:00.000Z', 999)
    `).run()

    const sales = await collectClubSales(env.DB, '2026-06-01', '2026-06-30')
    expect(sales.totals.quantity).toBe(3)
    const cats = new Map(sales.categories.map(c => [c.category, c]))
    expect(cats.get('renewal').total_pounds).toBe(25)
    expect(cats.get('membership_monthly').total_pounds).toBe(10)
    expect(cats.get('drinks').total_pounds).toBe(8.5)

    const pdf = buildClubInvoicePdf(sales)
    const text = new TextDecoder().decode(pdf)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('Invoice')
    expect(text).toContain('2026-06-01 to 2026-06-30')
    expect(text).toContain('Drinks')

    const res = await SELF.fetch('https://localhost/admin/accounts/invoice?from=2026-06-01&to=2026-06-30', { headers: AUTH })
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/pdf')
    expect(res.headers.get('Content-Disposition')).toContain('dicebastion-club-invoice-2026-06-01-to-2026-06-30.pdf')
    const body = new TextDecoder().decode(await res.arrayBuffer())
    expect(body.startsWith('%PDF-1.4')).toBe(true)

    // The JSON report endpoint still works off the same collector.
    const report = await (await SELF.fetch('https://localhost/admin/accounts/sales?from=2026-06-01&to=2026-06-30', { headers: AUTH })).json()
    expect(report.totals.quantity).toBe(3)

    // Bad ranges are rejected.
    expect((await SELF.fetch('https://localhost/admin/accounts/invoice?from=2026-06-30&to=2026-06-01', { headers: AUTH })).status).toBe(400)
    expect((await SELF.fetch('https://localhost/admin/accounts/invoice', { headers: AUTH })).status).toBe(400)
  })
})
