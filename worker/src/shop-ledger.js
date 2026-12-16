/**
 * Shop and events accounts: FIFO stock batches, cost of goods sold, supplier bills,
 * expenses, owner money, and the P&L / balance sheet built from them.
 *
 * Shop sales count as revenue when the line has a recorded cost (stock_movements
 * row) OR the product is a trading card (is_card = 1) — cards carry no COGS; the
 * trade-in that brought them in is already debited as card buyback credit. Event
 * tickets count too. Drinks walk-ins stay in Club accounts. All amounts are pence.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const BUNDLE_MEMBERSHIP_PENCE = { monthly: 1000, quarterly: 2500, annual: 9000 }

export const EXPENSE_CATEGORIES = ['event_costs', 'postage', 'packaging', 'supplies', 'software', 'other']
export const PAID_FROM = ['bank', 'cash', 'owner']
export const OWNER_ACCOUNTS = ['bank', 'cash']

const ISO_CURRENCY_RE = /^[A-Z]{3}$/

/** Normalise ISO 4217 currency code; default GBP. */
export function normalizeInvoiceCurrency(raw) {
  const c = String(raw || 'GBP').trim().toUpperCase()
  if (!ISO_CURRENCY_RE.test(c)) return 'GBP'
  return c
}

export function isForeignInvoiceCurrency(currency) {
  return normalizeInvoiceCurrency(currency) !== 'GBP'
}

/**
 * Split settlement GBP across import lines by foreign extended cost (qty × unit foreign minor).
 * Returns per-line unit_cost_pence (GBP) so sum(qty × unit_cost_pence) === settlementGbpPence.
 */
export function allocateSettlementToLines({ settlementGbpPence, lines }) {
  const settlement = Number(settlementGbpPence)
  if (!Number.isFinite(settlement) || settlement < 0 || !Number.isInteger(settlement)) {
    return { error: 'invalid_settlement' }
  }
  const normalized = (lines || []).map((l) => {
    const quantity = parseInt(l.quantity, 10)
    const foreignMinorPerUnit = parseInt(l.foreignMinorPerUnit, 10)
    if (!quantity || quantity <= 0 || !Number.isFinite(foreignMinorPerUnit) || foreignMinorPerUnit < 0) {
      return null
    }
    return { quantity, foreignMinorPerUnit, foreignExtended: quantity * foreignMinorPerUnit }
  })
  if (normalized.some((x) => x == null)) return { error: 'invalid_line' }
  if (!normalized.length) return { error: 'no_lines' }

  const sumForeign = normalized.reduce((s, l) => s + l.foreignExtended, 0)
  if (sumForeign <= 0) return { error: 'zero_foreign_total' }

  // Free-of-charge lines (zero foreign cost) get no share and never absorb rounding pence.
  const lastCosted = normalized.reduce((last, l, i) => (l.foreignExtended > 0 ? i : last), -1)
  const lineGbp = normalized.map((l) =>
    l.foreignExtended === 0 ? 0 : Math.round((settlement * l.foreignExtended) / sumForeign)
  )
  lineGbp[lastCosted] += settlement - lineGbp.reduce((a, b) => a + b, 0)

  const unitCosts = lineGbp.map((gbp, i) => Math.max(0, Math.floor(gbp / normalized[i].quantity)))

  // Pence left after rounding down go one unit price step at a time to the line furthest below its
  // share, among lines whose quantity still fits. When every quantity is above 1 a few pence can be
  // left over, because whole-penny unit prices cannot always add up exactly.
  let remainder = settlement - normalized.reduce((s, l, i) => s + l.quantity * unitCosts[i], 0)
  while (remainder > 0) {
    let idx = -1
    let bestShort = -Infinity
    for (let i = 0; i < normalized.length; i++) {
      const q = normalized[i].quantity
      if (q > remainder || normalized[i].foreignExtended === 0) continue
      const short = lineGbp[i] - q * unitCosts[i]
      if (short > bestShort) {
        bestShort = short
        idx = i
      }
    }
    if (idx < 0) break
    unitCosts[idx] += 1
    remainder -= normalized[idx].quantity
  }

  return {
    unit_cost_pence: unitCosts,
    foreign_goods_total_minor: sumForeign,
    line_gbp_pence: lineGbp,
    remainder_pence: remainder
  }
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS supplier_bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier TEXT NOT NULL,
    bill_date TEXT NOT NULL,
    reference TEXT,
    total_pence INTEGER NOT NULL,
    paid_date TEXT,
    paid_from TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`,
  `CREATE TABLE IF NOT EXISTS stock_lots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    received_date TEXT NOT NULL,
    supplier TEXT,
    quantity_received INTEGER NOT NULL,
    quantity_remaining INTEGER NOT NULL,
    unit_cost_pence INTEGER NOT NULL,
    supplier_bill_id INTEGER,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`,
  `CREATE TABLE IF NOT EXISTS stock_movements (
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
  )`,
  `CREATE TABLE IF NOT EXISTS business_expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expense_date TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT,
    amount_pence INTEGER NOT NULL,
    paid_date TEXT,
    paid_from TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`,
  `CREATE TABLE IF NOT EXISTS owner_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movement_date TEXT NOT NULL,
    type TEXT NOT NULL,
    account TEXT NOT NULL DEFAULT 'bank',
    amount_pence INTEGER NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`,
  `CREATE TABLE IF NOT EXISTS finance_settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS stock_import_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier TEXT NOT NULL,
    received_date TEXT NOT NULL,
    reference TEXT,
    receipt_url TEXT,
    notes TEXT,
    paid_date TEXT,
    paid_from TEXT,
    supplier_bill_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`,
  `CREATE TABLE IF NOT EXISTS stock_import_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    ean TEXT,
    name TEXT,
    quantity INTEGER NOT NULL,
    unit_cost_pence INTEGER NOT NULL,
    entry_method TEXT NOT NULL,
    lot_id INTEGER,
    opens_existing_stock INTEGER DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_stock_lots_product ON stock_lots (product_id, received_date, id)',
  'CREATE INDEX IF NOT EXISTS idx_stock_import_lines_session ON stock_import_lines (session_id)',
  'CREATE INDEX IF NOT EXISTS idx_stock_lots_bill ON stock_lots (supplier_bill_id)',
  'CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements (order_item_id)',
  'CREATE INDEX IF NOT EXISTS idx_stock_movements_date ON stock_movements (occurred_at)',
  'CREATE INDEX IF NOT EXISTS idx_supplier_bills_date ON supplier_bills (bill_date)',
  'CREATE INDEX IF NOT EXISTS idx_business_expenses_date ON business_expenses (expense_date)',
  'CREATE INDEX IF NOT EXISTS idx_owner_movements_date ON owner_movements (movement_date)'
]

let schemaReady = false
let payLaterColumnsReady = false
let importLineFlagsReady = false

async function ensureImportLineFlags(db) {
  if (importLineFlagsReady) return
  try {
    await db.prepare('ALTER TABLE stock_import_lines ADD COLUMN opens_existing_stock INTEGER DEFAULT 0').run()
  } catch (_) {
    /* column exists */
  }
  importLineFlagsReady = true
}

/**
 * Pay later is a fulfilment flag, not a second payment. Stock is already taken.
 * The sale stays out of the accounts until the order is marked delivered.
 */
export async function ensureOrderPayLaterColumns(db) {
  if (payLaterColumnsReady) return
  try {
    await db.prepare('ALTER TABLE orders ADD COLUMN pay_later INTEGER DEFAULT 0').run()
  } catch (_) {
    /* column exists */
  }
  try {
    await db.prepare('ALTER TABLE orders ADD COLUMN delivered_at TEXT').run()
  } catch (_) {
    /* column exists */
  }
  payLaterColumnsReady = true
}

/** Name we can chase for payment. Walk-in is not enough. */
export function usableCustomerName(value) {
  const name = String(value || '').trim().replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 200) return null
  if (/^walk[\s-]?in$/i.test(name)) return null
  return name
}

/** When a shop order enters the accounts. Pay later waits for delivery. */
export function orderRecognisedAtSql(alias = 'o') {
  return `CASE WHEN IFNULL(${alias}.pay_later, 0) = 1 THEN ${alias}.delivered_at ELSE COALESCE(${alias}.completed_at, ${alias}.created_at) END`
}

/** When a stock movement enters the accounts. Pay-later sales wait for delivery. */
export function movementRecognisedAtSql(movementAlias = 'sm', orderAlias = 'o') {
  return `CASE WHEN ${movementAlias}.order_id IS NOT NULL AND IFNULL(${orderAlias}.pay_later, 0) = 1 THEN ${orderAlias}.delivered_at ELSE ${movementAlias}.occurred_at END`
}

/** Creates ledger tables if missing (once per isolate) and seeds books_start_date. */
export async function ensureLedgerSchema(db) {
  await ensureOrderPayLaterColumns(db)
  // These run on every call (not just the first): tests get a fresh D1 per
  // test while this module's schemaReady flag persists per isolate.
  try {
    await db.prepare('ALTER TABLE products ADD COLUMN cost_tracked INTEGER DEFAULT 0').run()
  } catch (_) {
    // Column already exists
  }
  // Card products are revenue without COGS; the accounts queries join this.
  try {
    await db.prepare('ALTER TABLE products ADD COLUMN is_card INTEGER NOT NULL DEFAULT 0').run()
  } catch (_) {
    // Column already exists
  }
  if (schemaReady) {
    await ensureImportLineFlags(db)
    return
  }
  for (const sql of SCHEMA_STATEMENTS) {
    await db.prepare(sql).run()
  }
  const ledgerAlters = [
    ["supplier_bills", 'invoice_currency', "TEXT NOT NULL DEFAULT 'GBP'"],
    ['supplier_bills', 'settlement_amount_pence', 'INTEGER'],
    ["stock_import_sessions", 'invoice_currency', "TEXT NOT NULL DEFAULT 'GBP'"],
    ['stock_import_sessions', 'settlement_amount_pence', 'INTEGER'],
    ['stock_import_sessions', 'foreign_goods_total_minor', 'INTEGER'],
    ['stock_import_lines', 'unit_foreign_minor', 'INTEGER'],
    ['stock_import_lines', 'bundle_name', 'TEXT'],
    ['stock_import_lines', 'bundle_ean', 'TEXT'],
    ['stock_import_lines', 'bundle_quantity', 'INTEGER'],
    ['stock_import_lines', 'opens_existing_stock', 'INTEGER DEFAULT 0'],
    ['stock_lots', 'unit_foreign_minor', 'INTEGER'],
    ['stock_import_sessions', 'receipt_key', 'TEXT'],
    ['business_expenses', 'receipt_key', 'TEXT'],
    ['business_expenses', 'import_line_id', 'INTEGER'],
    ['stock_movements', 'tag', 'TEXT'],
    ['transactions', 'payment_method', 'TEXT']
  ]
  for (const [table, col, type] of ledgerAlters) {
    try {
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run()
    } catch (_) {
      /* column exists */
    }
  }
  await db.prepare(
    "INSERT OR IGNORE INTO finance_settings (key, value) VALUES ('books_start_date', ?)"
  ).bind(todayIso()).run()
  try {
    const { results } = await db.prepare(`
      SELECT id, receipt_url FROM stock_import_sessions
      WHERE receipt_url IS NOT NULL AND (receipt_key IS NULL OR receipt_key = '')
    `).all()
    for (const row of results || []) {
      const key = receiptKeyFromStoredUrl(row.receipt_url)
      if (!key) continue
      await db.prepare(
        `UPDATE stock_import_sessions SET receipt_key = ? WHERE id = ? AND (receipt_key IS NULL OR receipt_key = '')`
      ).bind(key, row.id).run()
    }
  } catch (_) {
    // Older databases gain the column on the next request.
  }
  await db.prepare(`
    INSERT INTO business_expenses (expense_date, category, description, amount_pence, import_line_id)
    SELECT s.received_date, 'event_goods', COALESCE(p.name, l.name, 'Goods for events'),
           l.quantity * l.unit_cost_pence, l.id
    FROM stock_import_lines l
    JOIN stock_import_sessions s ON s.id = l.session_id
    LEFT JOIN products p ON p.id = l.product_id
    WHERE l.quantity * l.unit_cost_pence > 0
      AND EXISTS (
        SELECT 1 FROM stock_movements sm
        WHERE sm.lot_id = l.lot_id AND sm.movement_type = 'write_off' AND sm.reason LIKE 'Event use%'
      )
      AND NOT EXISTS (SELECT 1 FROM business_expenses be WHERE be.import_line_id = l.id)
  `).run()
  schemaReady = true
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

export function parseLedgerDate(value) {
  const s = String(value || '').trim()
  if (!ISO_DATE_RE.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return s
}

export function parsePence(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return null
  return n
}

export async function getBooksStartDate(db) {
  const row = await db.prepare("SELECT value FROM finance_settings WHERE key = 'books_start_date'").first()
  return parseLedgerDate(row?.value) || todayIso()
}

// ---------------------------------------------------------------------------
// Stock batches and cost movements
// ---------------------------------------------------------------------------

/**
 * Takes `quantity` units out of the product's batches, oldest first, and records a
 * stock_movements row per batch used. Units with no batch left are recorded at zero cost
 * with reason 'no_cost_batch'. Returns the total cost in pence.
 */
export async function consumeFifo(db, {
  productId, quantity, movementType = 'sale', orderId = null, orderItemId = null, reason = null, occurredAt,
  recordUncosted = true, tag = null
}) {
  const when = occurredAt || new Date().toISOString()
  let remaining = Math.max(0, Number(quantity) || 0)
  let totalCost = 0

  for (let attempt = 0; remaining > 0 && attempt < 100; attempt++) {
    const lot = await db.prepare(`
      SELECT id, quantity_remaining, unit_cost_pence
      FROM stock_lots
      WHERE product_id = ? AND quantity_remaining > 0
      ORDER BY received_date ASC, id ASC
      LIMIT 1
    `).bind(productId).first()
    if (!lot) break

    const take = Math.min(remaining, Number(lot.quantity_remaining))
    const upd = await db.prepare(`
      UPDATE stock_lots SET quantity_remaining = quantity_remaining - ?
      WHERE id = ? AND quantity_remaining >= ?
    `).bind(take, lot.id, take).run()
    if (!Number(upd.meta?.changes ?? 0)) continue

    await db.prepare(`
      INSERT INTO stock_movements (product_id, lot_id, order_id, order_item_id, movement_type, quantity, unit_cost_pence, occurred_at, reason, tag)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(productId, lot.id, orderId, orderItemId, movementType, take, Number(lot.unit_cost_pence), when, reason, tag).run()
    totalCost += take * Number(lot.unit_cost_pence)
    remaining -= take
  }

  if (remaining > 0 && recordUncosted) {
    await db.prepare(`
      INSERT INTO stock_movements (product_id, lot_id, order_id, order_item_id, movement_type, quantity, unit_cost_pence, occurred_at, reason, tag)
      VALUES (?, NULL, ?, ?, ?, ?, 0, ?, 'no_cost_batch', ?)
    `).bind(productId, orderId, orderItemId, movementType, remaining, when, tag).run()
  }
  return totalCost
}

/**
 * Costs paid sales of a product that still have no cost, from any stock batches,
 * oldest batch first. Fully retrospective: sales are pre-orders in practice, so a
 * sale is costed even when the stock arrived after it, up to the quantity received.
 * Movements keep the sale's own date, so the cost lands in the sale's period.
 * Shop stock counts are not changed.
 */
export async function backfillUncostedSales(db, productId) {
  const { results } = await db.prepare(`
    SELECT oi.id AS item_id, oi.order_id, oi.quantity,
           COALESCE(o.completed_at, o.created_at) AS sold_at,
           (SELECT COALESCE(SUM(sm.quantity), 0) FROM stock_movements sm
            WHERE sm.order_item_id = oi.id AND sm.movement_type = 'sale' AND sm.lot_id IS NOT NULL) AS costed_qty,
           (SELECT COALESCE(SUM(sm.quantity), 0) FROM stock_movements sm
            WHERE sm.order_item_id = oi.id AND sm.movement_type = 'sale' AND sm.lot_id IS NULL) AS uncosted_qty
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE oi.product_id = ?
      AND UPPER(COALESCE(o.payment_status, '')) = 'PAID'
      AND NOT ((o.name = 'Walk-in' OR lower(o.email) = 'walk-in') AND IFNULL(o.sale_channel, '') != 'pos')
    ORDER BY COALESCE(o.completed_at, o.created_at), o.id, oi.id
  `).bind(productId).all()

  let units = 0
  let costPence = 0
  for (const row of results || []) {
    const need = Math.max(0, Number(row.quantity) - Number(row.costed_qty))
    if (!need) continue
    const saleDay = String(row.sold_at || '').slice(0, 10)
    if (!parseLedgerDate(saleDay)) continue
    const hadUncosted = Number(row.uncosted_qty) > 0
    if (hadUncosted) {
      await db.prepare(`
        DELETE FROM stock_movements
        WHERE order_item_id = ? AND movement_type = 'sale' AND lot_id IS NULL
      `).bind(row.item_id).run()
    }
    const when = String(row.sold_at || '').includes('T') ? row.sold_at : `${saleDay}T12:00:00.000Z`
    const cost = await consumeFifo(db, {
      productId,
      quantity: need,
      movementType: 'sale',
      orderId: row.order_id,
      orderItemId: row.item_id,
      occurredAt: when,
      recordUncosted: false
    })
    const costed = await db.prepare(`
      SELECT COALESCE(SUM(quantity), 0) AS qty
      FROM stock_movements
      WHERE order_item_id = ? AND movement_type = 'sale' AND lot_id IS NOT NULL
    `).bind(row.item_id).first()
    const gained = Math.max(0, Number(costed?.qty) - Number(row.costed_qty))
    // Whatever could not be costed stays marked, so uncosted units still show in the accounts.
    const leftover = Math.max(0, need - gained)
    if (leftover > 0) {
      await db.prepare(`
        INSERT INTO stock_movements (product_id, lot_id, order_id, order_item_id, movement_type, quantity, unit_cost_pence, occurred_at, reason)
        VALUES (?, NULL, ?, ?, 'sale', ?, 0, ?, 'no_cost_batch')
      `).bind(productId, row.order_id, row.item_id, leftover, when).run()
    }
    units += gained
    costPence += cost
  }
  return { units, cost_pence: costPence }
}

/** Records cost of goods sold for every tracked line on an order (skips lines already recorded). */
export async function recordOrderCosts(db, orderId, occurredAt) {
  await ensureLedgerSchema(db)
  const { results } = await db.prepare(`
    SELECT oi.id, oi.product_id, oi.quantity
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ? AND IFNULL(p.cost_tracked, 0) = 1
      AND NOT EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.order_item_id = oi.id)
  `).bind(orderId).all()
  for (const item of results || []) {
    await consumeFifo(db, {
      productId: item.product_id,
      quantity: item.quantity,
      movementType: 'sale',
      orderId,
      orderItemId: item.id,
      occurredAt
    })
  }
}

/**
 * Adds a stock batch, increases product stock and marks the product cost-tracked.
 * Links to an existing bill, or creates one for quantity x unit cost.
 */
export async function receiveStock(db, input) {
  await ensureLedgerSchema(db)
  const productId = parseInt(input.product_id, 10)
  const quantity = parseInt(input.quantity, 10)
  const unitCost = parsePence(input.unit_cost_pence)
  const receivedDate = parseLedgerDate(input.received_date) || todayIso()
  const supplier = String(input.supplier || '').trim().slice(0, 200)
  const notes = input.notes ? String(input.notes).trim().slice(0, 1000) : null

  if (!productId || productId <= 0) return { error: 'invalid_product_id' }
  if (!quantity || quantity <= 0 || quantity > 100000) return { error: 'invalid_quantity' }
  if (unitCost == null) return { error: 'invalid_unit_cost' }

  const product = await db.prepare('SELECT id, name FROM products WHERE id = ?').bind(productId).first()
  if (!product) return { error: 'product_not_found' }

  let billId = input.supplier_bill_id != null && input.supplier_bill_id !== ''
    ? parseInt(input.supplier_bill_id, 10)
    : null
  if (billId) {
    const bill = await db.prepare('SELECT id FROM supplier_bills WHERE id = ?').bind(billId).first()
    if (!bill) return { error: 'bill_not_found' }
  } else {
    if (!supplier) return { error: 'missing_supplier' }
    const paid = !!input.paid
    const paidFrom = paid ? (PAID_FROM.includes(input.paid_from) ? input.paid_from : 'bank') : null
    const bill = await db.prepare(`
      INSERT INTO supplier_bills (supplier, bill_date, reference, total_pence, paid_date, paid_from, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
    `).bind(
      supplier,
      receivedDate,
      input.reference ? String(input.reference).trim().slice(0, 200) : null,
      quantity * unitCost,
      paid ? (parseLedgerDate(input.paid_date) || receivedDate) : null,
      paidFrom,
      `Stock: ${product.name}`
    ).first()
    billId = bill.id
  }

  const lot = await db.prepare(`
    INSERT INTO stock_lots (product_id, received_date, supplier, quantity_received, quantity_remaining, unit_cost_pence, supplier_bill_id, notes, unit_foreign_minor)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
  `).bind(
    productId,
    receivedDate,
    supplier || null,
    quantity,
    quantity,
    unitCost,
    billId,
    notes,
    input.unit_foreign_minor != null ? parsePence(input.unit_foreign_minor) : null
  ).first()

  if (input.skip_stock_quantity) {
    await db.prepare(`
      UPDATE products SET cost_tracked = 1, updated_at = ? WHERE id = ?
    `).bind(new Date().toISOString(), productId).run()
  } else {
    await db.prepare(`
      UPDATE products
      SET stock_quantity = IFNULL(stock_quantity, 0) + ?, cost_tracked = 1, updated_at = ?
      WHERE id = ?
    `).bind(quantity, new Date().toISOString(), productId).run()
  }

  const stockRow = await db.prepare('SELECT stock_quantity FROM products WHERE id = ?').bind(productId).first()
  return { lot_id: lot.id, supplier_bill_id: billId, stock_quantity: Number(stockRow?.stock_quantity) || 0 }
}

/** Tags for write-off movements. They bucket the cost in the accounts; no per-event linking. */
export const WRITE_OFF_TAGS = ['events', 'damaged_goods', 'lost', 'prizes', 'other']

/** Removes units from stock (damaged, lost, used for events) at FIFO cost, tagged by reason bucket. */
export async function writeOffStock(db, input) {
  await ensureLedgerSchema(db)
  const productId = parseInt(input.product_id, 10)
  const quantity = parseInt(input.quantity, 10)
  const reason = String(input.reason || '').trim().slice(0, 300) || 'Written off'
  const tag = WRITE_OFF_TAGS.includes(input.tag) ? input.tag : 'other'
  if (!productId || productId <= 0) return { error: 'invalid_product_id' }
  if (!quantity || quantity <= 0) return { error: 'invalid_quantity' }

  const product = await db.prepare('SELECT id, cost_tracked FROM products WHERE id = ?').bind(productId).first()
  if (!product) return { error: 'product_not_found' }
  if (!Number(product.cost_tracked)) return { error: 'product_not_cost_tracked' }

  const upd = await db.prepare(`
    UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = ?
    WHERE id = ? AND stock_quantity >= ?
  `).bind(quantity, new Date().toISOString(), productId, quantity).run()
  if (!Number(upd.meta?.changes ?? 0)) return { error: 'insufficient_stock' }

  const occurredAt = parseLedgerDate(input.date)
    ? `${input.date}T12:00:00.000Z`
    : new Date().toISOString()
  const cost = await consumeFifo(db, { productId, quantity, movementType: 'write_off', reason, occurredAt, tag })
  return { cost_pence: cost, tag }
}

// ---------------------------------------------------------------------------
// Stock import sessions (one receipt, many stock lines)
// ---------------------------------------------------------------------------

const ENTRY_METHODS = ['barcode', 'manual']

function slugifyName(name) {
  const base = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return base || 'product'
}

async function uniqueProductSlug(db, name) {
  const base = slugifyName(name)
  for (let i = 0; i < 40; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`
    const row = await db.prepare('SELECT id FROM products WHERE slug = ?').bind(slug).first()
    if (!row) return slug
  }
  return `${base}-${Date.now()}`
}

function cleanEan(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length < 8 || digits.length > 14) return null
  return digits
}

/** The supplier bundle an import line was split from: its invoice name, EAN and how many were bought. */
export function cleanBundle(input) {
  const name = String(input?.bundle_name || '').trim().slice(0, 200)
  if (!name) return null
  const quantity = parseInt(input.bundle_quantity, 10)
  return { name, ean: cleanEan(input.bundle_ean), quantity: quantity > 0 && quantity <= 100000 ? quantity : null }
}

/** Records lines of a session as the contents of one bundle, or clears it when no bundle name is given. */
export async function setImportLinesBundle(db, sessionId, input) {
  await ensureLedgerSchema(db)
  const ids = [...new Set((Array.isArray(input?.line_ids) ? input.line_ids : []).map(id => parseInt(id, 10)).filter(id => id > 0))]
  if (!ids.length) return { error: 'no_lines' }
  const bundle = cleanBundle(input)
  const result = await db.prepare(`
    UPDATE stock_import_lines SET bundle_name = ?, bundle_ean = ?, bundle_quantity = ?
    WHERE session_id = ? AND id IN (${ids.map(() => '?').join(', ')})
  `).bind(bundle ? bundle.name : null, bundle ? bundle.ean : null, bundle ? bundle.quantity : null, sessionId, ...ids).run()
  return { success: true, updated: Number(result.meta?.changes ?? 0), bundle }
}

/**
 * Stock bought as a bundle and split into products, as of a date: each bundle with its products,
 * what was bought, sold, written off and is still on hand at cost. Values match stockAtCost line by line.
 */
export async function stockBundles(db, asOf) {
  await ensureLedgerSchema(db)
  const { results } = await db.prepare(`
    SELECT il.session_id, s.supplier, s.received_date, il.bundle_name, il.bundle_ean, il.bundle_quantity,
           COALESCE(p.name, il.name) AS item_name, il.ean, il.quantity, il.unit_cost_pence,
           COALESCE((SELECT SUM(m.quantity) FROM stock_movements m
                     LEFT JOIN orders o ON o.id = m.order_id
                     WHERE m.lot_id = il.lot_id AND m.movement_type = 'sale'
                       AND substr(${movementRecognisedAtSql('m', 'o')}, 1, 10) <= ?), 0) AS sold,
           COALESCE((SELECT SUM(m.quantity) FROM stock_movements m
                     WHERE m.lot_id = il.lot_id AND m.movement_type <> 'sale' AND substr(m.occurred_at, 1, 10) <= ?), 0) AS written_off
    FROM stock_import_lines il
    JOIN stock_import_sessions s ON s.id = il.session_id
    JOIN stock_lots lot ON lot.id = il.lot_id
    JOIN supplier_bills b ON b.id = lot.supplier_bill_id
    LEFT JOIN products p ON p.id = il.product_id
    WHERE il.bundle_name IS NOT NULL AND il.bundle_name <> '' AND b.bill_date <= ?
    ORDER BY s.received_date, s.id, il.id
  `).bind(asOf, asOf, asOf).all()
  const bundles = []
  for (const row of results || []) {
    let bundle = bundles.find(x => x.session_id === row.session_id && x.name === row.bundle_name && x.ean === (row.bundle_ean || null))
    if (!bundle) {
      bundle = {
        session_id: row.session_id,
        supplier: row.supplier,
        received_date: row.received_date,
        name: row.bundle_name,
        ean: row.bundle_ean || null,
        quantity: row.bundle_quantity || null,
        cost_pence: 0,
        on_hand_pence: 0,
        contents: []
      }
      bundles.push(bundle)
    }
    const quantity = Number(row.quantity) || 0
    const unitCost = Number(row.unit_cost_pence) || 0
    const sold = Number(row.sold) || 0
    const writtenOff = Number(row.written_off) || 0
    const onHand = Math.max(0, quantity - sold - writtenOff)
    bundle.cost_pence += quantity * unitCost
    bundle.on_hand_pence += onHand * unitCost
    bundle.contents.push({
      name: row.item_name,
      ean: row.ean || null,
      quantity,
      sold,
      written_off: writtenOff,
      on_hand: onHand,
      unit_cost_pence: unitCost,
      on_hand_pence: onHand * unitCost
    })
  }
  return { bundles, on_hand_pence: bundles.reduce((sum, b) => sum + b.on_hand_pence, 0) }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function safeDescriptionHtml(html) {
  const cleaned = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .trim()
  return cleaned ? cleaned.slice(0, 8000) : null
}

/** Stores catalog HTML as-is, and plain text typed in the import form as paragraphs. */
function toStoredDescription(value) {
  const raw = String(value || '').trim()
  if (!raw) return null
  if (/<\/?[a-z][^>]*>/i.test(raw)) return safeDescriptionHtml(raw)
  const html = raw.split(/\n{2,}/).map((part) => {
    const paragraph = part.trim()
    if (!paragraph) return ''
    return `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`
  }).filter(Boolean).join('')
  return html ? html.slice(0, 8000) : null
}

function copyFromInput(input) {
  const summary = input.summary ? String(input.summary).trim().slice(0, 500) : null
  return {
    summary: summary || null,
    fullDescription: toStoredDescription(input.description),
    image: cleanUrl(input.image_url),
    category: input.category ? String(input.category).trim().slice(0, 200) : null
  }
}

/** Writes the summary, description and selling price entered on the import form. */
async function applySubmittedCopy(db, productId, input) {
  const copy = copyFromInput(input)
  if (copy.image === undefined) copy.image = null
  const price = parsePence(input.price_pence)
  const row = await db.prepare('SELECT image_url, category FROM products WHERE id = ?').bind(productId).first()
  if (!row) return []

  const sets = []
  const binds = []
  const filled = []
  if (copy.summary) {
    sets.push('summary = ?', 'description = ?')
    binds.push(copy.summary, copy.summary)
    filled.push('summary')
  }
  if (copy.fullDescription) {
    sets.push('full_description = ?')
    binds.push(copy.fullDescription)
    filled.push('full_description')
  }
  if (price != null && price > 0) {
    sets.push('price = ?')
    binds.push(price)
    filled.push('price')
  }
  if (copy.image && !String(row.image_url || '').trim()) {
    sets.push('image_url = ?')
    binds.push(copy.image)
    filled.push('image')
  }
  if (copy.category && !String(row.category || '').trim()) {
    sets.push('category = ?')
    binds.push(copy.category)
    filled.push('category')
  }
  if (!sets.length) return []
  sets.push('updated_at = ?')
  binds.push(new Date().toISOString(), productId)
  await db.prepare(`UPDATE products SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run()
  return filled
}

/** R2 object key for a receipt saved by POST /admin/finance/receipts. */
export function cleanReceiptKey(value) {
  if (value == null || String(value).trim() === '') return null
  const key = String(value).trim()
  if (!/^receipts\/[A-Za-z0-9._-]{1,120}$/.test(key)) return undefined
  return key
}

/** Storage key from a receipt URL saved before the key was stored on its own. */
export function receiptKeyFromStoredUrl(value) {
  const match = String(value || '').match(/(receipts\/[A-Za-z0-9._-]{1,120})/)
  if (!match) return null
  const key = cleanReceiptKey(match[1])
  return key || null
}

/** https URL or site path. null when blank, undefined when not a usable URL. */
function cleanUrl(value) {
  if (value == null || String(value).trim() === '') return null
  const s = String(value).trim().slice(0, 500)
  if (/^https?:\/\//i.test(s) || s.startsWith('/')) return s
  return undefined
}

function paidFields(input, fallbackDate) {
  if (!input.paid_from) return { paidDate: null, paidFrom: null }
  if (!PAID_FROM.includes(input.paid_from)) return { error: 'invalid_paid_from' }
  if (input.paid_date && !parseLedgerDate(input.paid_date)) return { error: 'invalid_paid_date' }
  return { paidDate: parseLedgerDate(input.paid_date) || fallbackDate, paidFrom: input.paid_from }
}

/** Starts a receipt session and the supplier bill its stock lines add up to. */
export async function createImportSession(db, input) {
  await ensureLedgerSchema(db)
  const supplier = String(input.supplier || '').trim().slice(0, 200)
  if (!supplier) return { error: 'missing_supplier' }
  const receivedDate = parseLedgerDate(input.received_date) || todayIso()
  const reference = input.reference ? String(input.reference).trim().slice(0, 200) : null
  const notes = input.notes ? String(input.notes).trim().slice(0, 1000) : null
  const receiptUrl = cleanUrl(input.receipt_url)
  if (receiptUrl === undefined) return { error: 'invalid_receipt' }
  const receiptKey = cleanReceiptKey(input.receipt_key)
  if (receiptKey === undefined) return { error: 'invalid_receipt' }
  if (!receiptKey) return { error: 'missing_receipt' }
  const paid = paidFields(input, receivedDate)
  if (paid.error) return paid

  const invoiceCurrency = normalizeInvoiceCurrency(input.invoice_currency)
  const settlementPence = input.settlement_amount_pence != null && input.settlement_amount_pence !== ''
    ? parsePence(input.settlement_amount_pence)
    : null
  if (isForeignInvoiceCurrency(invoiceCurrency)) {
    if (settlementPence == null || settlementPence <= 0) return { error: 'missing_settlement' }
  }

  const bill = await db.prepare(`
    INSERT INTO supplier_bills (supplier, bill_date, reference, total_pence, paid_date, paid_from, notes, invoice_currency, settlement_amount_pence)
    VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?) RETURNING id
  `).bind(
    supplier,
    receivedDate,
    reference,
    paid.paidDate,
    paid.paidFrom,
    notes || 'Stock import session',
    invoiceCurrency,
    settlementPence
  ).first()

  const session = await db.prepare(`
    INSERT INTO stock_import_sessions (supplier, received_date, reference, receipt_url, receipt_key, notes, paid_date, paid_from, supplier_bill_id, invoice_currency, settlement_amount_pence)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
  `).bind(
    supplier,
    receivedDate,
    reference,
    receiptUrl,
    receiptKey,
    notes,
    paid.paidDate,
    paid.paidFrom,
    bill.id,
    invoiceCurrency,
    settlementPence
  ).first()

  return { id: session.id, supplier_bill_id: bill.id }
}

/** Updates the session, its supplier bill and the dates on stock already received in it. */
export async function updateImportSession(db, id, input) {
  await ensureLedgerSchema(db)
  const session = await db.prepare('SELECT * FROM stock_import_sessions WHERE id = ?').bind(id).first()
  if (!session) return { error: 'session_not_found' }

  const supplier = String(input.supplier != null ? input.supplier : session.supplier).trim().slice(0, 200)
  if (!supplier) return { error: 'missing_supplier' }
  const receivedDate = input.received_date != null ? parseLedgerDate(input.received_date) : session.received_date
  if (!receivedDate) return { error: 'invalid_date' }
  const reference = input.reference !== undefined
    ? (input.reference ? String(input.reference).trim().slice(0, 200) : null)
    : session.reference
  const notes = input.notes !== undefined
    ? (input.notes ? String(input.notes).trim().slice(0, 1000) : null)
    : session.notes
  let receiptUrl = session.receipt_url
  if (input.receipt_url !== undefined) {
    receiptUrl = cleanUrl(input.receipt_url)
    if (receiptUrl === undefined) return { error: 'invalid_receipt' }
  }
  let receiptKey = session.receipt_key || null
  if (input.receipt_key !== undefined) {
    receiptKey = cleanReceiptKey(input.receipt_key)
    if (receiptKey === undefined) return { error: 'invalid_receipt' }
  }
  const paid = (input.paid_from !== undefined || input.paid_date !== undefined)
    ? paidFields(input, receivedDate)
    : { paidDate: session.paid_date, paidFrom: session.paid_from }
  if (paid.error) return paid

  await db.prepare(`
    UPDATE stock_import_sessions
    SET supplier = ?, received_date = ?, reference = ?, notes = ?, receipt_url = ?, receipt_key = ?, paid_date = ?, paid_from = ?
    WHERE id = ?
  `).bind(supplier, receivedDate, reference, notes, receiptUrl, receiptKey, paid.paidDate, paid.paidFrom, id).run()

  await db.prepare(`
    UPDATE supplier_bills
    SET supplier = ?, bill_date = ?, reference = ?, notes = ?, paid_date = ?, paid_from = ?
    WHERE id = ?
  `).bind(supplier, receivedDate, reference, notes || 'Stock import session', paid.paidDate, paid.paidFrom, session.supplier_bill_id).run()

  await db.prepare(`
    UPDATE stock_lots SET received_date = ?, supplier = ?
    WHERE id IN (SELECT lot_id FROM stock_import_lines WHERE session_id = ?)
  `).bind(receivedDate, supplier, id).run()

  return { success: true }
}

export async function listImportSessions(db) {
  await ensureLedgerSchema(db)
  const { results } = await db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM stock_import_lines l WHERE l.session_id = s.id) AS line_count,
      (SELECT COALESCE(SUM(l.quantity * l.unit_cost_pence), 0) FROM stock_import_lines l WHERE l.session_id = s.id) AS stock_pence
    FROM stock_import_sessions s
    ORDER BY s.received_date DESC, s.id DESC
    LIMIT 200
  `).all()
  return results || []
}

export async function getImportSession(db, id) {
  await ensureLedgerSchema(db)
  const session = await db.prepare('SELECT * FROM stock_import_sessions WHERE id = ?').bind(id).first()
  if (!session) return null
  const { results } = await db.prepare(`
    SELECT l.*, p.name AS product_name,
      lot.quantity_remaining,
      CASE
        WHEN IFNULL(l.opens_existing_stock, 0) = 1
          AND NOT EXISTS (
            SELECT 1 FROM stock_movements sm
            WHERE sm.lot_id = l.lot_id AND sm.movement_type != 'sale'
          )
        THEN 1
        WHEN lot.quantity_remaining = l.quantity
          AND NOT EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.lot_id = l.lot_id)
        THEN 1
        WHEN lot.quantity_remaining = 0
          AND (SELECT COALESCE(SUM(sm.quantity), 0) FROM stock_movements sm
               WHERE sm.lot_id = l.lot_id AND sm.movement_type = 'write_off' AND sm.reason LIKE 'Event use%') = l.quantity
          AND NOT EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.lot_id = l.lot_id
                          AND NOT (sm.movement_type = 'write_off' AND sm.reason LIKE 'Event use%'))
        THEN 1
        ELSE 0
      END AS removable,
      CASE WHEN EXISTS (
        SELECT 1 FROM stock_movements sm
        WHERE sm.lot_id = l.lot_id AND sm.movement_type = 'write_off' AND sm.reason LIKE 'Event use%'
      ) THEN 1 ELSE 0 END AS event_use
    FROM stock_import_lines l
    LEFT JOIN products p ON p.id = l.product_id
    LEFT JOIN stock_lots lot ON lot.id = l.lot_id
    WHERE l.session_id = ?
    ORDER BY l.id ASC
  `).bind(id).all()
  return { session, lines: results || [] }
}

/**
 * Adds one stock line to a session.
 * Uses an existing product when product_id or the EAN matches, otherwise creates one.
 * The line's cost is added to the session's supplier bill.
 */
export async function addImportLine(db, sessionId, input) {
  await ensureLedgerSchema(db)
  const session = await db.prepare('SELECT * FROM stock_import_sessions WHERE id = ?').bind(sessionId).first()
  if (!session) return { error: 'session_not_found' }

  const quantity = parseInt(input.quantity, 10)
  let unitCost = parsePence(input.unit_cost_pence)
  const unitForeignMinor = input.unit_foreign_minor != null && input.unit_foreign_minor !== ''
    ? parsePence(input.unit_foreign_minor)
    : null
  if (!quantity || quantity <= 0 || quantity > 100000) return { error: 'invalid_quantity' }

  const invoiceCurrency = normalizeInvoiceCurrency(session.invoice_currency)
  if (isForeignInvoiceCurrency(invoiceCurrency)) {
    if (unitForeignMinor == null) return { error: 'missing_foreign_cost' }
    if (unitCost == null) return { error: 'missing_unit_cost' }
  } else if (unitCost == null) {
    return { error: 'invalid_unit_cost' }
  }
  const entryMethod = ENTRY_METHODS.includes(input.entry_method) ? input.entry_method : 'manual'
  const ean = cleanEan(input.ean)
  const eventWriteOff = input.disposition === 'event_write_off'

  let created = false
  let product = null
  const productId = parseInt(input.product_id, 10)
  const productSql = 'SELECT id, name, catalog_status, IFNULL(cost_tracked, 0) AS cost_tracked FROM products'
  if (productId > 0) {
    product = await db.prepare(`${productSql} WHERE id = ?`).bind(productId).first()
    if (!product) return { error: 'product_not_found' }
  } else if (ean) {
    product = await db.prepare(`${productSql} WHERE ean = ?`).bind(ean).first()
  }

  let filledCopy = []
  if (!product) {
    const name = String(input.name || '').trim().slice(0, 200)
    if (!name) return { error: 'missing_name' }

    if (eventWriteOff) {
      const slug = await uniqueProductSlug(db, name)
      const now = new Date().toISOString()
      const summary = name.slice(0, 500)
      try {
        const row = await db.prepare(`
          INSERT INTO products (name, slug, description, summary, full_description, price, currency, stock_quantity, image_url, category, ean, catalog_status, is_active, created_at, updated_at)
          VALUES (?, ?, ?, ?, NULL, 0, 'GBP', 0, '', NULL, ?, 'archived', 0, ?, ?) RETURNING id
        `).bind(name, slug, summary, summary, ean, now, now).first()
        product = { id: row.id, name, catalog_status: 'archived' }
        created = true
      } catch (e) {
        const msg = String(e?.message || '')
        if (msg.includes('UNIQUE') && /ean/i.test(msg)) return { error: 'ean_already_exists' }
        if (msg.includes('UNIQUE')) return { error: 'slug_already_exists' }
        throw e
      }
    } else {
    const price = parsePence(input.price_pence)
    if (price == null || price <= 0) return { error: 'missing_price' }
    const slug = await uniqueProductSlug(db, name)
    const now = new Date().toISOString()
    const copy = copyFromInput(input)
    if (copy.image === undefined) return { error: 'invalid_image' }
    try {
      const row = await db.prepare(`
        INSERT INTO products (name, slug, description, summary, full_description, price, currency, stock_quantity, image_url, category, ean, catalog_status, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'GBP', 0, ?, ?, ?, 'listed', 1, ?, ?) RETURNING id
      `).bind(
        name,
        slug,
        copy.summary,
        copy.summary,
        copy.fullDescription,
        price,
        copy.image,
        copy.category,
        ean,
        now,
        now
      ).first()
      product = { id: row.id, name }
      created = true
      if (copy.summary) filledCopy.push('summary')
      if (copy.fullDescription) filledCopy.push('full_description')
    } catch (e) {
      const msg = String(e?.message || '')
      if (msg.includes('UNIQUE') && /ean/i.test(msg)) return { error: 'ean_already_exists' }
      if (msg.includes('UNIQUE')) return { error: 'slug_already_exists' }
      throw e
    }
    }
  } else {
    if (eventWriteOff) {
      // Event use: stock and accounts only; do not refresh shop listing fields.
    } else if (product.catalog_status === 'archived') {
      await db.prepare(`
        UPDATE products SET is_active = 1, catalog_status = 'listed', updated_at = ? WHERE id = ?
      `).bind(new Date().toISOString(), product.id).run()
    }
    if (!eventWriteOff) {
      filledCopy = await applySubmittedCopy(db, product.id, input)
    }
  }

  // Existing products: the line records the cost batch and backfills sales, but the
  // shop stock count is left alone — the amend-quantity pop-up (or the Products tab)
  // is the only thing that changes it. Newly created products get the invoiced
  // quantity as their stock.
  const opensExistingStock = !created && !eventWriteOff
  const received = await receiveStock(db, {
    product_id: product.id,
    quantity,
    unit_cost_pence: unitCost,
    unit_foreign_minor: unitForeignMinor,
    supplier: session.supplier,
    received_date: session.received_date,
    supplier_bill_id: session.supplier_bill_id,
    notes: `Import session ${session.id}`,
    skip_stock_quantity: opensExistingStock
  })
  if (received.error) return received

  await db.prepare('UPDATE supplier_bills SET total_pence = total_pence + ? WHERE id = ?')
    .bind(quantity * unitCost, session.supplier_bill_id).run()

  const bundle = cleanBundle(input)
  const line = await db.prepare(`
    INSERT INTO stock_import_lines (session_id, product_id, ean, name, quantity, unit_cost_pence, entry_method, lot_id, unit_foreign_minor, bundle_name, bundle_ean, bundle_quantity, opens_existing_stock)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
  `).bind(
    session.id,
    product.id,
    ean,
    product.name,
    quantity,
    unitCost,
    entryMethod,
    received.lot_id,
    unitForeignMinor,
    bundle ? bundle.name : null,
    bundle ? bundle.ean : null,
    bundle ? bundle.quantity : null,
    opensExistingStock ? 1 : 0
  ).first()

  let backfill = { units: 0, cost_pence: 0 }
  if (!eventWriteOff) {
    backfill = await backfillUncostedSales(db, product.id)
  }

  let writeOff = null
  if (eventWriteOff) {
    writeOff = await writeOffStock(db, {
      product_id: product.id,
      quantity,
      reason: 'Event use',
      tag: 'events',
      date: session.received_date
    })
    if (writeOff.error) return writeOff
    // A free-of-charge line has no cost to charge to events; skip the expense row entirely.
    const eventGoodsPence = quantity * unitCost
    if (eventGoodsPence > 0) {
      await db.prepare(`
        INSERT INTO business_expenses (expense_date, category, description, amount_pence, import_line_id)
        VALUES (?, 'event_goods', ?, ?, ?)
      `).bind(session.received_date, product.name, eventGoodsPence, line.id).run()
    }
  }

  return {
    line_id: line.id,
    lot_id: received.lot_id,
    product_id: product.id,
    product_name: product.name,
    created_product: created,
    matched_existing: !created && !(productId > 0),
    opens_existing_stock: opensExistingStock,
    stock_quantity: received.stock_quantity,
    backfilled_units: backfill.units,
    backfilled_cost_pence: backfill.cost_pence,
    filled_copy: filledCopy,
    event_write_off: eventWriteOff || undefined,
    write_off_cost_pence: writeOff ? writeOff.cost_pence : undefined,
    unit_cost_pence: unitCost,
    unit_foreign_minor: unitForeignMinor
  }
}

/**
 * Adds many import lines at once; for foreign-currency sessions allocates GBP unit costs
 * from settlement_amount_pence before inserting lines.
 */
/** Checks that need no database lookups, run on every line before any line is saved. */
export function importLineProblem(line, foreign, currency = 'EUR') {
  const quantity = parseInt(line?.quantity, 10)
  if (!quantity || quantity <= 0 || quantity > 100000) return { error: 'invalid_quantity', message: 'quantity must be 1 to 100000' }
  if (foreign) {
    if (parsePence(line.unit_foreign_minor) == null) {
      return { error: 'missing_foreign_cost', message: `missing ${currency} unit cost` }
    }
  } else if (parsePence(line.unit_cost_pence) == null) {
    return { error: 'invalid_unit_cost', message: 'missing unit cost' }
  }
  if (line.image_url != null && cleanUrl(line.image_url) === undefined) {
    return { error: 'invalid_image', message: 'image is not a stored link' }
  }
  const productId = parseInt(line.product_id, 10)
  if (!(productId > 0) && !String(line.name || '').trim() && !cleanEan(line.ean)) {
    return { error: 'missing_name', message: 'missing product name' }
  }
  return null
}

function lineError(line, index, error, message) {
  const name = String(line?.name || line?.ean || `product ${line?.product_id || '?'}`).slice(0, 120)
  return {
    error,
    line_index: index,
    line_name: name,
    message: `Line ${index + 1} (${name}): ${message || error.replace(/_/g, ' ')}`
  }
}

export async function addImportLinesBatch(db, sessionId, input) {
  await ensureLedgerSchema(db)
  const session = await db.prepare('SELECT * FROM stock_import_sessions WHERE id = ?').bind(sessionId).first()
  if (!session) return { error: 'session_not_found' }

  const rawLines = input?.lines
  if (!Array.isArray(rawLines) || !rawLines.length) return { error: 'no_lines' }

  const invoiceCurrency = normalizeInvoiceCurrency(session.invoice_currency)
  const foreign = isForeignInvoiceCurrency(invoiceCurrency)
  let unitCosts = null
  let foreignTotal = null
  let remainderPence = 0

  for (let i = 0; i < rawLines.length; i++) {
    const problem = importLineProblem(rawLines[i], foreign, invoiceCurrency)
    if (problem) return lineError(rawLines[i], i, problem.error, problem.message)
  }

  if (foreign) {
    const settlement = parsePence(session.settlement_amount_pence)
    if (settlement == null || settlement <= 0) return { error: 'missing_settlement' }
    const alloc = allocateSettlementToLines({
      settlementGbpPence: settlement,
      lines: rawLines.map((l) => ({
        quantity: l.quantity,
        foreignMinorPerUnit: l.unit_foreign_minor
      }))
    })
    if (alloc.error) return alloc
    unitCosts = alloc.unit_cost_pence
    foreignTotal = alloc.foreign_goods_total_minor
    remainderPence = alloc.remainder_pence || 0
  }

  const results = []
  for (let i = 0; i < rawLines.length; i++) {
    const lineInput = { ...rawLines[i] }
    if (unitCosts) {
      lineInput.unit_cost_pence = unitCosts[i]
    }
    const added = await addImportLine(db, sessionId, lineInput)
    if (added.error) {
      return lineError(rawLines[i], i, added.error, `${added.error.replace(/_/g, ' ')}; ${i} earlier line(s) were saved`)
    }
    results.push(added)
  }

  if (foreignTotal != null) {
    await db.prepare('UPDATE stock_import_sessions SET foreign_goods_total_minor = ? WHERE id = ?')
      .bind(foreignTotal, sessionId).run()
  }
  // Pence the per-unit costs could not carry stay on the bill, so it still matches what was paid.
  if (remainderPence > 0) {
    await db.prepare('UPDATE supplier_bills SET total_pence = total_pence + ? WHERE id = ?')
      .bind(remainderPence, session.supplier_bill_id).run()
  }

  return { success: true, lines: results, foreign_goods_total_minor: foreignTotal, remainder_pence: remainderPence }
}

/** Removes a line and its stock batch. A line used for events can be removed while its only movement is that event expense. */
export async function removeImportLine(db, sessionId, lineId) {
  await ensureLedgerSchema(db)
  const line = await db.prepare(`
    SELECT l.*, s.supplier_bill_id
    FROM stock_import_lines l
    JOIN stock_import_sessions s ON s.id = l.session_id
    WHERE l.id = ? AND l.session_id = ?
  `).bind(lineId, sessionId).first()
  if (!line) return { error: 'line_not_found' }

  const lot = await db.prepare('SELECT quantity_received, quantity_remaining FROM stock_lots WHERE id = ?').bind(line.lot_id).first()
  if (!lot) return { error: 'line_already_used' }
  const eventUse = await db.prepare(`
    SELECT COALESCE(SUM(quantity), 0) AS qty FROM stock_movements
    WHERE lot_id = ? AND movement_type = 'write_off' AND reason LIKE 'Event use%'
  `).bind(line.lot_id).first()
  const otherMoves = await db.prepare(`
    SELECT COUNT(*) AS c FROM stock_movements
    WHERE lot_id = ? AND NOT (movement_type = 'write_off' AND reason LIKE 'Event use%')
  `).bind(line.lot_id).first()
  const eventLine = Number(lot.quantity_remaining) === 0
    && Number(eventUse?.qty) === Number(line.quantity)
    && Number(otherMoves?.c) === 0
  if (!eventLine) {
    const opensExisting = Number(line.opens_existing_stock) === 1
    if (opensExisting) {
      const blocked = await db.prepare(`
        SELECT COUNT(*) AS c FROM stock_movements
        WHERE lot_id = ? AND movement_type != 'sale'
      `).bind(line.lot_id).first()
      if (Number(blocked?.c) > 0) return { error: 'line_already_used' }
      await db.prepare('DELETE FROM stock_movements WHERE lot_id = ?').bind(line.lot_id).run()
      const otherLots = await db.prepare('SELECT COUNT(*) AS c FROM stock_lots WHERE product_id = ? AND id != ?')
        .bind(line.product_id, line.lot_id).first()
      if (!Number(otherLots?.c)) {
        await db.prepare('UPDATE products SET cost_tracked = 0, updated_at = ? WHERE id = ?')
          .bind(new Date().toISOString(), line.product_id).run()
      }
    } else {
      if (Number(lot.quantity_remaining) !== Number(lot.quantity_received)) return { error: 'line_already_used' }
      if (Number(otherMoves?.c) > 0 || Number(eventUse?.qty) > 0) return { error: 'line_already_used' }
      const upd = await db.prepare(`
        UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = ? WHERE id = ? AND stock_quantity >= ?
      `).bind(line.quantity, new Date().toISOString(), line.product_id, line.quantity).run()
      if (!Number(upd.meta?.changes ?? 0)) return { error: 'insufficient_stock' }
    }
  } else {
    await db.prepare('DELETE FROM stock_movements WHERE lot_id = ?').bind(line.lot_id).run()
  }
  await db.prepare('DELETE FROM business_expenses WHERE import_line_id = ?').bind(line.id).run()

  const cost = Number(line.quantity) * Number(line.unit_cost_pence)
  await db.prepare('DELETE FROM stock_lots WHERE id = ?').bind(line.lot_id).run()
  await db.prepare(`
    UPDATE supplier_bills SET total_pence = CASE WHEN total_pence >= ? THEN total_pence - ? ELSE 0 END WHERE id = ?
  `).bind(cost, cost, line.supplier_bill_id).run()
  await db.prepare('DELETE FROM stock_import_lines WHERE id = ?').bind(line.id).run()
  return { success: true }
}

// ---------------------------------------------------------------------------
// Pre-invoice items (stock on hand, supplier invoice not received yet)
// ---------------------------------------------------------------------------

/**
 * Validates one pre-invoice item before any of them are saved.
 * There is no cost here by design: the supplier invoice import links the cost
 * back to the product by EAN later (addImportLine opens_existing_stock).
 */
export function preInvoiceItemProblem(item) {
  const quantity = parseInt(item?.quantity, 10)
  if (!quantity || quantity <= 0 || quantity > 100000) return { error: 'invalid_quantity', message: 'quantity must be 1 to 100000' }
  if (!String(item?.name || '').trim()) return { error: 'missing_name', message: 'missing product name' }
  const eanRaw = String(item?.ean || '').trim()
  if (eanRaw && !cleanEan(eanRaw)) return { error: 'invalid_ean', message: 'EAN must be 8 to 14 digits' }
  if (item.image_url != null && String(item.image_url).trim() !== '' && cleanUrl(item.image_url) === undefined) {
    return { error: 'invalid_image', message: 'image is not a stored link' }
  }
  return null
}

async function addPreInvoiceItem(db, input) {
  const name = String(input.name || '').trim().slice(0, 200)
  const quantity = parseInt(input.quantity, 10)
  const ean = cleanEan(input.ean)
  const image = cleanUrl(input.image_url)
  const category = input.category ? String(input.category).trim().slice(0, 200) : null
  const summary = input.summary ? String(input.summary).trim().slice(0, 500) : null
  const fullDescription = toStoredDescription(input.description)
  const now = new Date().toISOString()

  let product = null
  if (ean) {
    product = await db.prepare('SELECT id, name, catalog_status, is_active, IFNULL(cost_tracked, 0) AS cost_tracked FROM products WHERE ean = ?').bind(ean).first()
  }

  if (product) {
    const sets = []
    const binds = []
    const filled = []
    if (summary) { sets.push('summary = ?', 'description = ?'); binds.push(summary, summary); filled.push('summary') }
    if (fullDescription) { sets.push('full_description = ?'); binds.push(fullDescription); filled.push('full_description') }
    if (image) { sets.push('image_url = ?'); binds.push(image); filled.push('image') }
    if (category) { sets.push('category = ?'); binds.push(category); filled.push('category') }
    if (sets.length) {
      sets.push('updated_at = ?')
      binds.push(now, product.id)
      await db.prepare(`UPDATE products SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run()
    }
    // Uncosted stock can be counted now: the invoice line for this EAN then opens
    // cost tracking without adding the stock again. Cost-tracked products get their
    // stock from the invoice line, so it is not added twice here.
    let stockAdded = 0
    if (!Number(product.cost_tracked)) {
      await db.prepare('UPDATE products SET stock_quantity = IFNULL(stock_quantity, 0) + ?, updated_at = ? WHERE id = ?')
        .bind(quantity, now, product.id).run()
      stockAdded = quantity
    }
    return {
      product_id: product.id,
      created: false,
      matched_existing: true,
      stock_added: stockAdded,
      cost_tracked: Number(product.cost_tracked),
      filled_copy: filled
    }
  }

  // New product: unpriced and hidden until the invoice sets a price or you price it
  // in the Products tab. catalog_status 'archived' lets the invoice import reactivate
  // it when the matching EAN arrives.
  const slug = await uniqueProductSlug(db, name)
  try {
    const row = await db.prepare(`
      INSERT INTO products (name, slug, description, summary, full_description, price, currency, stock_quantity, image_url, category, ean, catalog_status, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, 'GBP', ?, ?, ?, ?, 'archived', 0, ?, ?) RETURNING id
    `).bind(name, slug, summary, summary, fullDescription, quantity, image, category, ean, now, now).first()
    const filled = []
    if (summary) filled.push('summary')
    if (fullDescription) filled.push('full_description')
    if (image) filled.push('image')
    if (category) filled.push('category')
    return { product_id: row.id, created: true, stock_added: quantity, filled_copy: filled }
  } catch (e) {
    const msg = String(e?.message || '')
    if (msg.includes('UNIQUE') && /ean/i.test(msg)) return { error: 'ean_already_exists' }
    if (msg.includes('UNIQUE')) return { error: 'slug_already_exists' }
    throw e
  }
}

/**
 * Saves items entered before the invoice arrived. Each item creates an unpriced
 * product with stock, or links to the product with the same EAN. No cost is stored.
 * Every item is validated before any is saved.
 */
export async function addPreInvoiceItems(db, input) {
  await ensureLedgerSchema(db)
  const items = input?.items
  if (!Array.isArray(items) || !items.length) return { error: 'no_items' }
  for (let i = 0; i < items.length; i++) {
    const problem = preInvoiceItemProblem(items[i])
    if (problem) return lineError(items[i], i, problem.error, problem.message)
  }
  const results = []
  for (let i = 0; i < items.length; i++) {
    const added = await addPreInvoiceItem(db, items[i])
    if (added.error) {
      return lineError(items[i], i, added.error, `${added.error.replace(/_/g, ' ')}; ${i} earlier item(s) were saved`)
    }
    results.push(added)
  }
  return { success: true, lines: results }
}

// ---------------------------------------------------------------------------
// SumUp fees (shared with Club accounts)
// ---------------------------------------------------------------------------

/**
 * Actual SumUp fees by transaction code (from synced payouts), plus the effective fee rate
 * on payouts matched to our own transactions, used to estimate fees with no payout match.
 */
export async function loadSumUpFeeContext(db, codes) {
  const feeByCode = new Map()
  const unique = [...new Set((codes || []).filter(Boolean).map(String))]
  try {
    for (let i = 0; i < unique.length; i += 90) {
      const batch = unique.slice(i, i + 90)
      const res = await db.prepare(`
        SELECT transaction_code, SUM(fee_pence) AS fee_pence
        FROM sumup_payouts
        WHERE transaction_code IN (${batch.map(() => '?').join(',')})
        GROUP BY transaction_code
      `).bind(...batch).all()
      for (const r of res.results || []) feeByCode.set(String(r.transaction_code), Number(r.fee_pence) || 0)
    }
  } catch (e) {
    console.warn('[sumup fees] payout fee lookup failed:', e.message)
  }

  let estimateRate = null
  try {
    const rateRow = await db.prepare(`
      SELECT COALESCE(SUM(p.fee_pence), 0) AS fee_pence,
             COALESCE(SUM(p.amount_pence + p.fee_pence), 0) AS gross_pence
      FROM sumup_payouts p
      JOIN transactions t ON t.sumup_transaction_code = p.transaction_code
    `).first()
    const feeP = Number(rateRow?.fee_pence) || 0
    const grossP = Number(rateRow?.gross_pence) || 0
    if (grossP > 0) estimateRate = feeP / grossP
  } catch (e) {
    console.warn('[sumup fees] fee rate query failed:', e.message)
  }

  return { feeByCode, estimateRate }
}

// ---------------------------------------------------------------------------
// Income: shop sales with recorded cost, and event tickets
// ---------------------------------------------------------------------------

/** Event charges a ticket. The member price may be zero. Free events can still carry costs (marketing use). */
export function paidTicketEventSql(alias = '') {
  const p = alias ? `${alias}.` : ''
  return `(IFNULL(${p}membership_price, 0) > 0 OR IFNULL(${p}non_membership_price, 0) > 0)`
}

function poundsToPence(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

/**
 * Collects income between from and to (inclusive, YYYY-MM-DD), never earlier than booksStart.
 * Shop sales use the day they were paid. Pay later sales use the day they are marked
 * delivered, and are left out until then. Event tickets use the day the event takes place,
 * so a ticket bought in advance is income in the event's month.
 * Returns shop order rows (tracked share only), ticket rows, and untracked-line counts.
 */
async function collectIncome(db, from, to, booksStart) {
  const start = from > booksStart ? from : booksStart
  const empty = { shopOrders: [], tickets: [], untracked: { lines: 0, pence: 0 } }
  if (start > to) return empty

  const recognisedAt = orderRecognisedAtSql('o')
  const { results: itemRows } = await db.prepare(`
    SELECT o.id AS order_id, o.order_number, o.total, IFNULL(o.shipping, 0) AS shipping,
           o.payment_method, o.sale_channel, IFNULL(o.credit_applied_pence, 0) AS credit_applied_pence,
           ${recognisedAt} AS sold_at,
           oi.id AS item_id, oi.product_id, oi.product_name, oi.quantity, oi.subtotal,
           EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.order_item_id = oi.id AND sm.movement_type = 'sale') AS tracked,
           IFNULL(p.is_card, 0) AS is_card
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    LEFT JOIN products p ON p.id = oi.product_id
    WHERE UPPER(COALESCE(o.payment_status, '')) = 'PAID'
      AND NOT ((o.name = 'Walk-in' OR lower(o.email) = 'walk-in') AND IFNULL(o.sale_channel, '') != 'pos')
      AND ${recognisedAt} IS NOT NULL
      AND strftime('%Y-%m-%d', ${recognisedAt}) >= ?
      AND strftime('%Y-%m-%d', ${recognisedAt}) <= ?
    ORDER BY o.id, oi.id
  `).bind(start, to).all()

  const byOrder = new Map()
  for (const r of itemRows || []) {
    if (!byOrder.has(r.order_id)) byOrder.set(r.order_id, { order: r, items: [] })
    byOrder.get(r.order_id).items.push(r)
  }

  const shopOrders = []
  const untracked = { lines: 0, pence: 0 }
  for (const { order, items } of byOrder.values()) {
    const goodsTotal = Math.max(0, Number(order.total) - Number(order.shipping))
    const sumSub = items.reduce((s, i) => s + (Number(i.subtotal) || 0), 0)
    const lines = items.map(i => ({
      ...i,
      net_pence: sumSub > 0 ? Math.round((Number(i.subtotal) || 0) * goodsTotal / sumSub) : 0
    }))
    // Cards are revenue without a cost movement: their trade-in was already
    // debited as card buyback credit, so they carry no COGS.
    const tracked = lines.filter(l => Number(l.tracked) || Number(l.is_card))
    for (const l of lines) {
      if (!Number(l.tracked) && !Number(l.is_card)) {
        untracked.lines += 1
        untracked.pence += l.net_pence
      }
    }
    if (!tracked.length) continue
    const goodsPence = tracked.reduce((s, l) => s + l.net_pence, 0)
    const shippingPence = Number(order.shipping) || 0
    const orderTotal = Number(order.total) || 0
    const creditPence = orderTotal > 0
      ? Math.min(goodsPence + shippingPence, Math.round((Number(order.credit_applied_pence) || 0) * (goodsPence + shippingPence) / orderTotal))
      : 0
    shopOrders.push({
      order_id: order.order_id,
      order_number: order.order_number,
      sold_at: order.sold_at,
      payment_method: String(order.payment_method || 'sumup').toLowerCase(),
      sale_channel: order.sale_channel,
      goods_pence: goodsPence,
      shipping_pence: shippingPence,
      credit_pence: creditPence,
      lines: tracked
    })
  }

  const { results: txRows } = await db.prepare(`
    SELECT tr.id, tr.transaction_type, tr.order_ref, tr.amount, tr.created_at, tr.sumup_transaction_code,
           tr.payment_method, m.plan,
           IFNULL(tr.credit_applied_pence, 0) AS credit_applied_pence,
           e.event_id
    FROM transactions tr
    LEFT JOIN memberships m ON tr.transaction_type = 'event_membership_bundle' AND m.order_ref = tr.order_ref
    JOIN events e ON e.event_id = CAST(
      CASE
        WHEN tr.order_ref GLOB 'EVT-[0-9]*' THEN substr(tr.order_ref, 5, instr(substr(tr.order_ref, 5), '-') - 1)
        WHEN tr.order_ref GLOB 'BUNDLE-[0-9]*' THEN substr(tr.order_ref, 8, instr(substr(tr.order_ref, 8), '-') - 1)
      END AS INTEGER
    )
    WHERE tr.transaction_type IN ('ticket', 'event_membership_bundle')
      AND UPPER(COALESCE(tr.payment_status, '')) = 'PAID'
      AND ${paidTicketEventSql('e')}
      AND substr(e.event_datetime, 1, 10) >= ?
      AND substr(e.event_datetime, 1, 10) <= ?
  `).bind(start, to).all()

  const tickets = []
  for (const t of txRows || []) {
    const eventId = Number(t.event_id)
    const charged = poundsToPence(t.amount)
    let ticketPence = charged
    if (t.transaction_type === 'event_membership_bundle') {
      ticketPence = Math.max(0, charged - (BUNDLE_MEMBERSHIP_PENCE[t.plan] ?? 0))
    }
    if (ticketPence < 0) continue
    if (ticketPence === 0 && t.transaction_type !== 'ticket') continue
    tickets.push({
      id: t.id,
      kind: t.transaction_type === 'ticket' ? 'ticket' : 'bundle',
      event_id: eventId,
      sold_at: t.created_at,
      charged_pence: charged,
      ticket_pence: ticketPence,
      credit_pence: Math.min(ticketPence, Math.max(0, Number(t.credit_applied_pence) || 0)),
      tx_code: t.sumup_transaction_code ? String(t.sumup_transaction_code) : null,
      payment_method: String(t.payment_method || 'sumup').toLowerCase()
    })
  }

  return { shopOrders, tickets, untracked }
}

/** Adds fee_pence and fee_basis to each income row. */
async function applyFees(db, income) {
  const codes = income.tickets.map(t => t.tx_code).filter(Boolean)
  const { feeByCode, estimateRate } = await loadSumUpFeeContext(db, codes)
  const basisCounts = { actual: 0, estimated: 0, unknown: 0 }

  for (const o of income.shopOrders) {
    if (o.payment_method !== 'sumup') {
      o.fee_pence = 0
      o.fee_basis = 'none'
      continue
    }
    if (estimateRate != null) {
      o.fee_pence = Math.round((o.goods_pence + o.shipping_pence - (o.credit_pence || 0)) * estimateRate)
      o.fee_basis = 'estimated'
    } else {
      o.fee_pence = 0
      o.fee_basis = 'unknown'
    }
    basisCounts[o.fee_basis] += 1
  }

  for (const t of income.tickets) {
    if (String(t.payment_method || 'sumup').toLowerCase() !== 'sumup') {
      t.fee_pence = 0
      t.fee_basis = 'none'
      continue
    }
    if (t.tx_code && feeByCode.has(t.tx_code)) {
      const share = t.charged_pence > 0 ? t.ticket_pence / t.charged_pence : 1
      t.fee_pence = Math.round(feeByCode.get(t.tx_code) * share)
      t.fee_basis = 'actual'
    } else if (t.ticket_pence - (t.credit_pence || 0) <= 0) {
      t.fee_pence = 0
      t.fee_basis = 'none'
      continue
    } else if (estimateRate != null) {
      t.fee_pence = Math.round((t.ticket_pence - (t.credit_pence || 0)) * estimateRate)
      t.fee_basis = 'estimated'
    } else {
      t.fee_pence = 0
      t.fee_basis = 'unknown'
    }
    basisCounts[t.fee_basis] += 1
  }

  return { estimateRate, basisCounts }
}

// ---------------------------------------------------------------------------
// Costs: cost of goods sold, write-offs, expenses, supplier bill costs not in stock
// ---------------------------------------------------------------------------

async function collectMovements(db, from, to) {
  const { results } = await db.prepare(`
    SELECT sm.product_id, sm.movement_type, sm.reason, sm.lot_id, sm.tag,
           SUM(sm.quantity) AS quantity, SUM(sm.quantity * sm.unit_cost_pence) AS cost_pence,
           SUM(CASE WHEN sm.movement_type = 'write_off' AND (sm.tag = 'events' OR sm.reason LIKE 'Event use%') THEN sm.quantity * sm.unit_cost_pence ELSE 0 END) AS event_cost_pence,
           p.name AS product_name
    FROM stock_movements sm
    LEFT JOIN orders o ON o.id = sm.order_id
    LEFT JOIN products p ON p.id = sm.product_id
    WHERE IFNULL(p.is_card, 0) = 0
      AND ${movementRecognisedAtSql('sm', 'o')} IS NOT NULL
      AND substr(${movementRecognisedAtSql('sm', 'o')}, 1, 10) >= ?
      AND substr(${movementRecognisedAtSql('sm', 'o')}, 1, 10) <= ?
    GROUP BY sm.product_id, sm.movement_type, sm.lot_id IS NULL, sm.tag
  `).bind(from, to).all()
  return results || []
}

async function collectExpenses(db, from, to) {
  const { results } = await db.prepare(`
    SELECT be.id, be.expense_date, be.category, be.description, be.amount_pence,
           be.paid_date, be.paid_from
    FROM business_expenses be
    WHERE be.expense_date >= ? AND be.expense_date <= ?
  `).bind(from, to).all()
  return results || []
}

/**
 * Supplier bill amounts not matched by stock batches (delivery charges, bills without stock yet).
 * A foreign-currency bill carries the FX allocation remainder on its total so the bill still matches
 * the settlement; that remainder is always smaller than the smallest lot on the bill, so a shortfall
 * that small on a fully settled foreign bill is rounding, not a charge without stock.
 */
async function collectBillExtras(db, from, to) {
  const { results } = await db.prepare(`
    SELECT b.id, b.supplier, b.bill_date, b.reference, b.total_pence, b.invoice_currency, b.settlement_amount_pence,
           COALESCE((SELECT SUM(l.quantity_received * l.unit_cost_pence) FROM stock_lots l WHERE l.supplier_bill_id = b.id), 0) AS stock_pence,
           (SELECT MIN(l.quantity_received) FROM stock_lots l WHERE l.supplier_bill_id = b.id) AS min_lot_quantity
    FROM supplier_bills b
    WHERE b.bill_date >= ? AND b.bill_date <= ?
  `).bind(from, to).all()
  return (results || [])
    .map(b => ({ ...b, extra_pence: Number(b.total_pence) - Number(b.stock_pence) }))
    .filter(b => {
      if (b.extra_pence === 0) return false
      if (isForeignInvoiceCurrency(b.invoice_currency)
        && b.settlement_amount_pence != null
        && Number(b.total_pence) === Number(b.settlement_amount_pence)
        && b.extra_pence > 0
        && b.extra_pence < Number(b.min_lot_quantity || 0)) {
        return false
      }
      return true
    })
}

/**
 * Store credit given out (buyback payouts and staff adjustments) between from and to.
 * Spends and releases are left out: redemptions are counted through paid orders and tickets.
 */
async function collectCreditIssued(db, from, to) {
  try {
    const row = await db.prepare(`
      SELECT COALESCE(SUM(CASE WHEN entry_type = 'buyback_credit' THEN delta_pence ELSE 0 END), 0) AS buyback_pence,
             COALESCE(SUM(CASE WHEN entry_type = 'adjustment' THEN delta_pence ELSE 0 END), 0) AS adjustment_pence
      FROM store_credit_ledger
      WHERE entry_type IN ('buyback_credit', 'adjustment')
        AND substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ?
    `).bind(from, to).first()
    return { buyback_pence: Number(row?.buyback_pence) || 0, adjustment_pence: Number(row?.adjustment_pence) || 0 }
  } catch (_) {
    return { buyback_pence: 0, adjustment_pence: 0 }
  }
}

async function eventNames(db, ids) {
  const unique = [...new Set(ids.filter(Boolean))]
  const map = new Map()
  for (let i = 0; i < unique.length; i += 90) {
    const batch = unique.slice(i, i + 90)
    const { results } = await db.prepare(
      `SELECT event_id, event_name, event_datetime, membership_price, non_membership_price FROM events WHERE event_id IN (${batch.map(() => '?').join(',')})`
    ).bind(...batch).all()
    for (const r of results || []) map.set(Number(r.event_id), r)
  }
  return map
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

/**
 * Profit and loss between from and to (inclusive). Income before the books start date is ignored;
 * ledger entries (batches, bills, expenses) are always included because they only exist from setup on.
 */
export async function buildPnl(db, from, to) {
  await ensureLedgerSchema(db)
  const booksStart = await getBooksStartDate(db)
  const income = await collectIncome(db, from, to, booksStart)
  const feeInfo = await applyFees(db, income)
  const movements = await collectMovements(db, from, to)
  const expenses = await collectExpenses(db, from, to)
  const billExtras = await collectBillExtras(db, from, to)
  const creditIssued = await collectCreditIssued(db, from, to)

  // Per product: revenue from sale lines, cost from sale movements
  const products = new Map()
  const productRow = (id, name) => {
    if (!products.has(id)) products.set(id, { product_id: id, name: name || `Product ${id}`, units: 0, revenue_pence: 0, cogs_pence: 0, uncosted_units: 0 })
    return products.get(id)
  }
  for (const o of income.shopOrders) {
    for (const l of o.lines) {
      const row = productRow(l.product_id, l.product_name)
      row.units += Number(l.quantity) || 0
      row.revenue_pence += l.net_pence
    }
  }
  let cogsPence = 0
  let writeOffPence = 0
  // Manual write-offs tagged 'events' are charged to the event costs bucket, not "Stock written off".
  // Import event-use movements are excluded from write-offs because their cost sits in the event_goods expense.
  let eventWriteOffPence = 0
  let uncostedUnits = 0
  const writeOffs = new Map()
  for (const m of movements) {
    const cost = Number(m.cost_pence) || 0
    if (m.movement_type === 'sale') {
      const row = productRow(m.product_id, m.product_name)
      row.cogs_pence += cost
      if (m.lot_id == null) {
        row.uncosted_units += Number(m.quantity) || 0
        uncostedUnits += Number(m.quantity) || 0
      }
      cogsPence += cost
    } else if (m.movement_type === 'write_off') {
      // Event-tagged write-offs from imports are charged as event_goods expenses instead.
      const eventCost = Number(m.event_cost_pence) || 0
      writeOffPence += cost - eventCost
      if (m.tag === 'events' && !String(m.reason || '').startsWith('Event use')) eventWriteOffPence += cost
      const prev = writeOffs.get(m.product_id) || { product_id: m.product_id, name: m.product_name, units: 0, cost_pence: 0, tag: m.tag || 'other' }
      prev.units += Number(m.quantity) || 0
      prev.cost_pence += cost - eventCost
      if (prev.cost_pence > 0) writeOffs.set(m.product_id, prev)
    }
  }

  const productSalesPence = income.shopOrders.reduce((s, o) => s + o.goods_pence, 0)
  const shippingPence = income.shopOrders.reduce((s, o) => s + o.shipping_pence, 0)
  const ticketPence = income.tickets.reduce((s, t) => s + t.ticket_pence, 0)
  const shopFees = income.shopOrders.reduce((s, o) => s + (o.fee_pence || 0), 0)
  const ticketFees = income.tickets.reduce((s, t) => s + (t.fee_pence || 0), 0)

  // Per event: ticket revenue and fees only. Expenses and write-offs are bucketed by
  // category/tag, not linked to a specific event.
  const names = await eventNames(db, income.tickets.map(t => t.event_id))
  const events = new Map()
  const eventRow = (id) => {
    const key = id || 0
    if (!events.has(key)) {
      const ev = names.get(Number(id))
      events.set(key, {
        event_id: id || null,
        name: ev?.event_name || (id ? `Event ${id}` : 'Unknown event'),
        event_datetime: ev?.event_datetime || null,
        tickets: 0,
        revenue_pence: 0,
        fee_pence: 0,
        cost_pence: 0
      })
    }
    return events.get(key)
  }
  for (const t of income.tickets) {
    const row = eventRow(t.event_id)
    row.tickets += 1
    row.revenue_pence += t.ticket_pence
    row.fee_pence += t.fee_pence || 0
  }

  const expenseByCategory = new Map()
  for (const e of expenses) {
    const amt = Number(e.amount_pence) || 0
    expenseByCategory.set(e.category, (expenseByCategory.get(e.category) || 0) + amt)
  }
  const expensesPence = expenses.reduce((s, e) => s + (Number(e.amount_pence) || 0), 0)
  const eventGoodsPence = expenses.reduce((s, e) => s + (e.category === 'event_goods' ? Number(e.amount_pence) || 0 : 0), 0)
  const billExtrasPence = billExtras.reduce((s, b) => s + b.extra_pence, 0)

  const revenuePence = productSalesPence + shippingPence + ticketPence
  const grossProfitPence = revenuePence - cogsPence
  const feesPence = shopFees + ticketFees
  const creditIssuedPence = creditIssued.buyback_pence + creditIssued.adjustment_pence
  const netProfitPence = grossProfitPence - feesPence - writeOffPence - eventWriteOffPence - expensesPence - billExtrasPence - creditIssuedPence

  return {
    from,
    to,
    books_start_date: booksStart,
    revenue: {
      product_sales_pence: productSalesPence,
      shipping_pence: shippingPence,
      event_tickets_pence: ticketPence,
      total_pence: revenuePence
    },
    cost_of_goods_sold_pence: cogsPence,
    gross_profit_pence: grossProfitPence,
    gross_margin: revenuePence > 0 ? grossProfitPence / revenuePence : null,
    expenses: {
      sumup_fees_pence: feesPence,
      sumup_fees_shop_pence: shopFees,
      sumup_fees_events_pence: ticketFees,
      stock_write_offs_pence: writeOffPence,
      event_write_offs_pence: eventWriteOffPence,
      event_goods_pence: eventGoodsPence,
      by_category: [...expenseByCategory.entries()].map(([category, amount_pence]) => ({ category, amount_pence })),
      supplier_bill_extras_pence: billExtrasPence,
      card_buyback_credit_pence: creditIssued.buyback_pence,
      store_credit_adjustments_pence: creditIssued.adjustment_pence,
      total_pence: feesPence + writeOffPence + eventWriteOffPence + expensesPence + billExtrasPence + creditIssuedPence
    },
    store_credit_redeemed_pence: income.shopOrders.reduce((s, o) => s + (o.credit_pence || 0), 0)
      + income.tickets.reduce((s, t) => s + (t.credit_pence || 0), 0),
    net_profit_pence: netProfitPence,
    products: [...products.values()]
      .map(p => ({ ...p, gross_profit_pence: p.revenue_pence - p.cogs_pence }))
      .sort((a, b) => b.revenue_pence - a.revenue_pence),
    events: [...events.values()]
      .map(e => ({ ...e, profit_pence: e.revenue_pence - e.fee_pence - e.cost_pence }))
      .sort((a, b) => String(a.event_datetime || '').localeCompare(String(b.event_datetime || ''))),
    write_offs: [...writeOffs.values()],
    bill_extras: billExtras,
    expense_lines: expenses,
    fee_info: { estimate_rate: feeInfo.estimateRate, ...feeInfo.basisCounts },
    counts: {
      shop_orders: income.shopOrders.length,
      tickets: income.tickets.length,
      uncosted_units: uncostedUnits
    },
    excluded_untracked: income.untracked
  }
}

/**
 * Balance sheet as of a date. Money generated is sales, and ticket money on the
 * day the event takes place, after fees and store credit, less bills and expenses
 * paid. It is not a bank balance, and it can be negative. Capital is left for later.
 * Goods written off for events are a cost in the period they are written off.
 */
export function dayBefore(iso) {
  const [year, month, day] = String(iso || '').split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

/** Stock still on hand at cost, from batches dated up to asOf less movements up to asOf. Pay-later sales stay in stock until delivery. */
export async function stockAtCost(db, asOf) {
  await ensureLedgerSchema(db)
  const lotsRow = await db.prepare(`
    SELECT COALESCE(SUM(l.quantity_received * l.unit_cost_pence), 0) AS pence
    FROM stock_lots l
    JOIN supplier_bills b ON b.id = l.supplier_bill_id
    WHERE b.bill_date <= ?
  `).bind(asOf).first()
  const recognisedAt = movementRecognisedAtSql('sm', 'o')
  const movedRow = await db.prepare(`
    SELECT COALESCE(SUM(sm.quantity * sm.unit_cost_pence), 0) AS pence
    FROM stock_movements sm
    LEFT JOIN orders o ON o.id = sm.order_id
    WHERE ${recognisedAt} IS NOT NULL
      AND substr(${recognisedAt}, 1, 10) <= ?
  `).bind(asOf).first()
  return (Number(lotsRow?.pence) || 0) - (Number(movedRow?.pence) || 0)
}

/** Goods received in the period, in GBP, whichever account paid the invoice. */
export async function purchasesInPeriod(db, from, to) {
  await ensureLedgerSchema(db)
  const { results } = await db.prepare(`
    SELECT b.id, b.supplier, b.bill_date, b.paid_from,
           COALESCE((SELECT SUM(l.quantity_received * l.unit_cost_pence) FROM stock_lots l WHERE l.supplier_bill_id = b.id), 0) AS stock_pence
    FROM supplier_bills b
    WHERE b.bill_date >= ? AND b.bill_date <= ?
    ORDER BY b.bill_date, b.id
  `).bind(from, to).all()
  const invoices = (results || [])
    .map(bill => ({
      id: bill.id,
      supplier: bill.supplier,
      date: bill.bill_date,
      paid_from: bill.paid_from || null,
      amount_pence: Number(bill.stock_pence) || 0
    }))
    .filter(bill => bill.amount_pence > 0)
  return {
    amount_pence: invoices.reduce((sum, bill) => sum + bill.amount_pence, 0),
    paid_from_owner_pence: invoices.filter(bill => bill.paid_from === 'owner').reduce((sum, bill) => sum + bill.amount_pence, 0),
    invoices
  }
}

export async function buildBalanceSheet(db, asOf) {
  await ensureLedgerSchema(db)
  const booksStart = await getBooksStartDate(db)
  const epoch = '0000-01-01'

  const income = await collectIncome(db, epoch, asOf, booksStart)
  await applyFees(db, income)
  let moneyIn = 0
  let creditRedeemed = 0
  for (const o of income.shopOrders) {
    moneyIn += o.goods_pence + o.shipping_pence - (o.credit_pence || 0) - (o.fee_pence || 0)
    creditRedeemed += o.credit_pence || 0
  }
  for (const t of income.tickets) {
    moneyIn += t.ticket_pence - (t.credit_pence || 0) - (t.fee_pence || 0)
    creditRedeemed += t.credit_pence || 0
  }

  // Owed to customers: the store credit ledger balance is the source of truth. Credit spent
  // on any order reduces what we owe, even when the sale itself is left out of the accounts
  // (e.g. an untracked item), so issued-minus-redeemed-on-counted-sales would overstate it.
  const issued = await collectCreditIssued(db, epoch, asOf)
  let storeCreditOwedPence = issued.buyback_pence + issued.adjustment_pence - creditRedeemed
  let storeCreditActualPence = null
  try {
    const row = await db.prepare(
      'SELECT COALESCE(SUM(delta_pence), 0) AS pence FROM store_credit_ledger WHERE substr(created_at, 1, 10) <= ?'
    ).bind(asOf).first()
    storeCreditActualPence = Number(row?.pence) || 0
    storeCreditOwedPence = Math.max(0, storeCreditActualPence)
  } catch (_) {}

  const paidTotal = async (table, dateCol) => {
    const amountCol = table === 'supplier_bills' ? 'total_pence' : 'amount_pence'
    const fundedByBill = table === 'business_expenses' ? ' AND import_line_id IS NULL' : ''
    const row = await db.prepare(`
      SELECT COALESCE(SUM(${amountCol}), 0) AS pence
      FROM ${table}
      WHERE ${dateCol} <= ? AND paid_date IS NOT NULL AND paid_date <= ?${fundedByBill}
    `).bind(asOf, asOf).first()
    return Number(row?.pence) || 0
  }
  const unpaid = async (table, dateCol) => {
    const fundedByBill = table === 'business_expenses' ? ' AND import_line_id IS NULL' : ''
    const row = await db.prepare(`
      SELECT COALESCE(SUM(${table === 'supplier_bills' ? 'total_pence' : 'amount_pence'}), 0) AS pence
      FROM ${table}
      WHERE ${dateCol} <= ? AND (paid_date IS NULL OR paid_date > ?)${fundedByBill}
    `).bind(asOf, asOf).first()
    return Number(row?.pence) || 0
  }

  const moneyOut = (await paidTotal('supplier_bills', 'bill_date')) + (await paidTotal('business_expenses', 'expense_date'))
  const moneyGenerated = moneyIn - moneyOut
  const stockPence = await stockAtCost(db, asOf)
  const bundled = await stockBundles(db, asOf)

  // Cards held for resale, carried at the lower of cost and net realizable value (IAS 2 / FRS 102):
  // per listing, the lower of the import price (converted to GBP at the effective rate actually
  // paid on foreign supplier settlements) and the ask price. So selling at ask never shows a loss.
  let cardsAtCostOrNrvPence = 0
  try {
    const rateRow = await db.prepare(`
      SELECT
        (SELECT COALESCE(SUM(settlement_amount_pence), 0) FROM supplier_bills
          WHERE UPPER(COALESCE(invoice_currency, 'GBP')) <> 'GBP' AND settlement_amount_pence IS NOT NULL) AS gbp_pence,
        (SELECT COALESCE(SUM(l.quantity_received * l.unit_foreign_minor), 0) FROM stock_lots l
          JOIN supplier_bills b ON b.id = l.supplier_bill_id
          WHERE UPPER(COALESCE(b.invoice_currency, 'GBP')) <> 'GBP' AND l.unit_foreign_minor IS NOT NULL) AS fx_minor
    `).first()
    const fxRate = Number(rateRow?.fx_minor) > 0 ? Number(rateRow.gbp_pence) / Number(rateRow.fx_minor) : 1
    const cardsRow = await db.prepare(`
      SELECT COALESCE(SUM(quantity * MIN(
        COALESCE(cost_pence, ROUND(purchase_price_major * 100 * CASE WHEN UPPER(COALESCE(purchase_currency, 'GBP')) = 'GBP' THEN 1 ELSE ? END)),
        ask_price_pence
      )), 0) AS pence
      FROM card_listings
      WHERE is_active = 1 AND ask_price_pence IS NOT NULL
        AND (cost_pence IS NOT NULL OR purchase_price_major IS NOT NULL)
    `).bind(fxRate).first()
    cardsAtCostOrNrvPence = Number(cardsRow?.pence) || 0
  } catch (_) {}

  const billsUnpaid = await unpaid('supplier_bills', 'bill_date')
  const expensesUnpaid = await unpaid('business_expenses', 'expense_date')

  const assetsPence = stockPence + cardsAtCostOrNrvPence + moneyGenerated
  const liabilitiesPence = billsUnpaid + expensesUnpaid + storeCreditOwedPence

  return {
    as_of: asOf,
    books_start_date: booksStart,
    money_in_pence: moneyIn,
    money_out_pence: moneyOut,
    assets: {
      stock_at_cost_pence: stockPence,
      stock_from_bundles_pence: bundled.on_hand_pence,
      cards_at_cost_or_nrv_pence: cardsAtCostOrNrvPence,
      money_generated_pence: moneyGenerated,
      total_pence: assetsPence
    },
    stock_bundles: bundled.bundles,
    liabilities: {
      unpaid_supplier_bills_pence: billsUnpaid,
      unpaid_expenses_pence: expensesUnpaid,
      store_credit_owed_pence: storeCreditOwedPence,
      store_credit_customer_balances_pence: storeCreditActualPence,
      total_pence: liabilitiesPence
    },
    net_assets_pence: assetsPence - liabilitiesPence
  }
}

// ---------------------------------------------------------------------------
// Owed to the owner
// ---------------------------------------------------------------------------

const OWED_TO_OWNER_TABLES = {
  invoice: 'supplier_bills',
  expense: 'business_expenses'
}

/**
 * Invoices and expenses paid from the owner's own account that the business still owes.
 * Repaying one moves it to the business bank (see repayOwnerOwed).
 */
export async function listOwedToOwner(db) {
  await ensureLedgerSchema(db)
  const { results: bills } = await db.prepare(`
    SELECT id, 'invoice' AS kind, supplier AS label, reference, bill_date AS item_date,
           total_pence AS amount_pence, paid_date, paid_from
    FROM supplier_bills
    WHERE paid_from = 'owner'
    ORDER BY bill_date, id
  `).all()
  const { results: expenses } = await db.prepare(`
    SELECT id, 'expense' AS kind, COALESCE(NULLIF(description, ''), category) AS label, category, NULL AS reference,
           expense_date AS item_date, amount_pence, paid_date, paid_from
    FROM business_expenses
    WHERE paid_from = 'owner'
    ORDER BY expense_date, id
  `).all()
  const items = [...(bills || []), ...(expenses || [])]
    .sort((a, b) => String(a.item_date).localeCompare(String(b.item_date)) || a.kind.localeCompare(b.kind) || a.id - b.id)
  const invoicePence = (bills || []).reduce((s, b) => s + (Number(b.amount_pence) || 0), 0)
  const expensePence = (expenses || []).reduce((s, e) => s + (Number(e.amount_pence) || 0), 0)
  return {
    items,
    total_pence: invoicePence + expensePence,
    invoice_pence: invoicePence,
    expense_pence: expensePence
  }
}

/**
 * Marks an owner-paid invoice or expense as repaid from the business bank:
 * paid_from becomes 'bank' and paid_date becomes the repayment date.
 */
export async function repayOwnerOwed(db, kind, id, paidDate) {
  await ensureLedgerSchema(db)
  const table = OWED_TO_OWNER_TABLES[kind]
  if (!table) return { error: 'invalid_kind' }
  const rowId = parseInt(id, 10)
  if (!rowId || rowId <= 0) return { error: 'invalid_id' }
  const date = parseLedgerDate(paidDate) || todayIso()
  const row = await db.prepare(`SELECT id, paid_from FROM ${table} WHERE id = ?`).bind(rowId).first()
  if (!row) return { error: 'not_found' }
  if (row.paid_from !== 'owner') return { error: 'not_owed_to_owner' }
  await db.prepare(`UPDATE ${table} SET paid_from = 'bank', paid_date = ? WHERE id = ?`).bind(date, rowId).run()
  return { success: true, kind, id: rowId, paid_from: 'bank', paid_date: date }
}

/**
 * Repays many owner-paid invoices/expenses in one payout. Every row is checked
 * before any is changed, so a bad item leaves the payout untouched.
 */
export async function repayOwnerOwedBatch(db, items, paidDate) {
  await ensureLedgerSchema(db)
  const parsed = []
  for (const it of Array.isArray(items) ? items : []) {
    const table = OWED_TO_OWNER_TABLES[it?.kind]
    const id = parseInt(it?.id, 10)
    if (!table || !id || id <= 0) return { error: 'invalid_item' }
    parsed.push({ kind: it.kind, id, table })
  }
  if (!parsed.length) return { error: 'no_items' }
  const date = parseLedgerDate(paidDate) || todayIso()
  for (const p of parsed) {
    const row = await db.prepare(`SELECT id, paid_from FROM ${p.table} WHERE id = ?`).bind(p.id).first()
    if (!row) return { error: 'not_found', kind: p.kind, id: p.id }
    if (row.paid_from !== 'owner') return { error: 'not_owed_to_owner', kind: p.kind, id: p.id }
  }
  for (const p of parsed) {
    await db.prepare(`UPDATE ${p.table} SET paid_from = 'bank', paid_date = ? WHERE id = ?`).bind(date, p.id).run()
  }
  return {
    success: true,
    paid_date: date,
    repaid: parsed.map(p => ({ kind: p.kind, id: p.id, paid_from: 'bank', paid_date: date }))
  }
}

/** Stored receipt file for an owed item: the import session's receipt for an invoice, the expense's own for an expense. */
export async function owedItemReceiptKey(db, kind, id) {
  await ensureLedgerSchema(db)
  if (kind === 'invoice') {
    const row = await db.prepare(
      'SELECT receipt_key FROM stock_import_sessions WHERE supplier_bill_id = ? ORDER BY id LIMIT 1'
    ).bind(parseInt(id, 10)).first()
    return row?.receipt_key || null
  }
  if (kind === 'expense') {
    const row = await db.prepare('SELECT receipt_key FROM business_expenses WHERE id = ?').bind(parseInt(id, 10)).first()
    return row?.receipt_key || null
  }
  return null
}
