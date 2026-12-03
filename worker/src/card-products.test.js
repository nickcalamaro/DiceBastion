import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, test } from 'vitest'
import {
  parseListingCsv,
  upsertListings,
  ensureCardProductSchema,
  syncListingToProduct
} from './card-listings.js'

const ADMIN = { 'X-Admin-Key': 'test-admin-key' }

// Note: the workers vitest pool gives every test a fresh in-memory D1, so each
// test seeds the rows it needs via seed().
const SAMPLE_CSV = [
  'Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Condition,Language,Purchase price currency',
  'Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,2,85839,f5dd0247-f6a0-4f1d-ac27-a49a7e022e5b,4.98,near_mint,en,EUR',
  'Smaug the Magnificent,HOB,Hobbit,1,normal,rare,1,112925,,21.13,NM,EN,GBP',
  'Pricey Card,ABC,Alpha Beta,7,foil,mythic,1,999,,0,LP,EN,USD'
].join('\r\n')

async function createSchema() {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      price INTEGER NOT NULL,
      currency TEXT DEFAULT 'GBP',
      stock_quantity INTEGER DEFAULT 0,
      image_url TEXT,
      category TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      summary TEXT, full_description TEXT, release_date TEXT, import_batch_id INTEGER,
      ean TEXT, catalog_status TEXT DEFAULT 'listed', cost_tracked INTEGER DEFAULT 0,
      gallery_urls TEXT
    )
  `).run()
  await ensureCardProductSchema(env.DB)
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS card_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dedupe_key TEXT NOT NULL UNIQUE,
      manabox_id TEXT,
      scryfall_id TEXT,
      name TEXT NOT NULL,
      set_code TEXT,
      set_name TEXT,
      collector_number TEXT,
      foil INTEGER NOT NULL DEFAULT 0,
      rarity TEXT,
      condition TEXT NOT NULL DEFAULT 'NM',
      language TEXT NOT NULL DEFAULT 'EN',
      quantity INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      purchase_price_major REAL,
      purchase_currency TEXT,
      ask_price_pence INTEGER,
      ask_price_locked INTEGER NOT NULL DEFAULT 0,
      image_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT 'admin_import',
      import_id INTEGER,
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
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      unit_foreign_minor INTEGER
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
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      subtotal INTEGER NOT NULL
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS mtg_printings (
      scryfall_id TEXT PRIMARY KEY, oracle_id TEXT, name TEXT, name_key TEXT,
      printed_name TEXT, lang TEXT, set_code TEXT, set_name TEXT, collector_number TEXT,
      released_at TEXT, image_url TEXT
    )
  `).run()
  await env.DB.prepare(`
    INSERT OR REPLACE INTO mtg_printings (scryfall_id, name, set_code, image_url)
    VALUES ('f5dd0247-f6a0-4f1d-ac27-a49a7e022e5b', 'Waste Not', 'WOT', 'https://cards.scryfall.io/thumb/front/f/5/wastenot.webp')
  `).run()
  await env.DB.prepare(`
    INSERT OR IGNORE INTO products (name, slug, price, currency, stock_quantity, category, is_active)
    VALUES ('Catan', 'catan', 3999, 'GBP', 5, 'Board Games', 1)
  `).run()
}

async function seed() {
  await createSchema()
  const result = await upsertListings(env, parseListingCsv(SAMPLE_CSV).lines, { source: 'admin_import' })
  expect(result.upserted).toBe(3)
  return result
}

beforeAll(createSchema)

async function listingByName(name) {
  return env.DB.prepare('SELECT * FROM card_listings WHERE name = ?').bind(name).first()
}

async function productByListingId(listingId) {
  return env.DB.prepare('SELECT * FROM products WHERE card_listing_id = ?').bind(listingId).first()
}

describe('cards as products: listing sync', () => {
  test('import creates a linked product row per listing', async () => {
    await seed()
    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    expect(product).toBeTruthy()
    expect(Number(product.is_card)).toBe(1)
    expect(product.slug).toBe(`card-${wasteNot.id}`)
    expect(product.name).toBe('Waste Not')
    expect(product.price).toBe(Math.round(4.98 * 0.85 * 100))
    expect(product.currency).toBe('GBP')
    expect(product.stock_quantity).toBe(2)
    // stored catalog thumb is upgraded to the 672x936 webp (display) for the shop
    expect(product.image_url).toBe('https://cards.scryfall.io/display/front/f/5/wastenot.webp')
    // the listing row itself is upgraded too (legacy endpoint + admin table)
    const upgraded = await env.DB.prepare('SELECT image_url FROM card_listings WHERE id = ?').bind(wasteNot.id).first()
    expect(upgraded.image_url).toBe('https://cards.scryfall.io/display/front/f/5/wastenot.webp')
    expect(product.category).toContain('Trading Cards')
    expect(product.category).toContain('Wilds of Eldraine: Enchanting Tales')
    expect(product.is_active).toBe(1)
    // Cards carry no COGS: never cost-tracked, no stock cost lot (the trade-in
    // that brought them in is debited as card buyback credit instead).
    expect(Number(product.cost_tracked)).toBe(0)
    const lot = await env.DB.prepare(
      'SELECT * FROM stock_lots WHERE product_id = ?'
    ).bind(product.id).first()
    expect(lot).toBeFalsy()

    // USD purchase price has no configured rate -> price on request -> price 0
    const pricey = await listingByName('Pricey Card')
    const priceyProduct = await productByListingId(pricey.id)
    expect(priceyProduct.price).toBe(0)
  })

  test('PATCH price/quantity/active syncs to the product row', async () => {
    await seed()
    const smaug = await listingByName('Smaug the Magnificent')
    const res = await SELF.fetch(`https://localhost/admin/cards/listings/${smaug.id}`, {
      method: 'PATCH',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ask_price_pence: 5000, quantity: 4 })
    })
    expect(res.status).toBe(200)
    const product = await productByListingId(smaug.id)
    expect(product.price).toBe(5000)
    expect(product.stock_quantity).toBe(4)

    const off = await SELF.fetch(`https://localhost/admin/cards/listings/${smaug.id}`, {
      method: 'PATCH',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: false })
    })
    expect(off.status).toBe(200)
    const inactive = await productByListingId(smaug.id)
    expect(inactive.is_active).toBe(0)
  })

  test('re-import reprices a manually edited card back to the CSV baseline', async () => {
    await seed()
    const smaug = await listingByName('Smaug the Magnificent')
    await SELF.fetch(`https://localhost/admin/cards/listings/${smaug.id}`, {
      method: 'PATCH',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ask_price_pence: 5000 })
    })
    const csv = SAMPLE_CSV.replace('Smaug the Magnificent,HOB,Hobbit,1,normal,rare,1,', 'Smaug the Magnificent,HOB,Hobbit,1,normal,rare,3,')
    const result = await upsertListings(env, parseListingCsv(csv).lines, { source: 'admin_import' })
    expect(result.upserted).toBe(3)
    const after = await productByListingId(smaug.id)
    expect(after.price).toBe(2113) // back to the CSV baseline: £21.13 GBP
    expect(after.stock_quantity).toBe(3)
  })

  test('DELETE listing archives the product and keeps the row (no COGS write-off for cards)', async () => {
    await seed()
    const pricey = await listingByName('Pricey Card')
    const product = await productByListingId(pricey.id)
    const res = await SELF.fetch(`https://localhost/admin/cards/listings/${pricey.id}`, {
      method: 'DELETE',
      headers: ADMIN
    })
    expect(res.status).toBe(200)
    const after = await productByListingId(pricey.id)
    expect(after).toBeTruthy()
    expect(after.is_active).toBe(0)
    expect(after.catalog_status).toBe('archived')
    // Cards carry no cost lot, so there is nothing to write off.
    const movement = await env.DB.prepare(
      "SELECT * FROM stock_movements WHERE product_id = ? AND movement_type = 'write_off'"
    ).bind(product.id).first()
    expect(movement).toBeFalsy()
  })

  test('POST /admin/cards/sync-products re-syncs every listing', async () => {
    await seed()
    await env.DB.prepare('UPDATE products SET price = 1 WHERE card_listing_id IS NOT NULL').run()
    const res = await SELF.fetch('https://localhost/admin/cards/sync-products', { method: 'POST', headers: ADMIN })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.synced).toBe(3)
    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    expect(product.price).toBe(Math.round(4.98 * 0.85 * 100))
  })

  test('admin product edits sync back to the card listing', async () => {
    await seed()
    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    const res = await SELF.fetch(`https://localhost/admin/products/${product.id}`, {
      method: 'PUT',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ price: 7777, stock_quantity: 9 })
    })
    expect(res.status).toBe(200)
    const listing = await listingByName('Waste Not')
    expect(Number(listing.ask_price_pence)).toBe(7777)
    expect(Number(listing.ask_price_locked)).toBe(0) // no lock: the next import reprices
    // Cards carry no cost lot, so the product stock field maps to listing quantity.
    expect(listing.quantity).toBe(9)
  })

  test('PATCH listing quantity updates product stock only (cards carry no cost lot)', async () => {
    await seed()
    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    const res = await SELF.fetch(`https://localhost/admin/cards/listings/${wasteNot.id}`, {
      method: 'PATCH',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: 5 })
    })
    expect(res.status).toBe(200)
    const after = await productByListingId(wasteNot.id)
    expect(after.stock_quantity).toBe(5)
    const lot = await env.DB.prepare(
      'SELECT * FROM stock_lots WHERE product_id = ?'
    ).bind(product.id).first()
    expect(lot).toBeFalsy()
  })
})

describe('cards as products: public catalogue endpoints', () => {
  test('GET /products excludes card products and keeps regular products', async () => {
    await seed()
    const res = await SELF.fetch('https://localhost/products')
    expect(res.status).toBe(200)
    const rows = await res.json()
    expect(Array.isArray(rows)).toBe(true)
    expect(rows.some((p) => p.slug === 'catan')).toBe(true)
    expect(rows.some((p) => p.is_card === 1)).toBe(false)
    expect(rows.some((p) => String(p.slug || '').startsWith('card-'))).toBe(false)
  })

  test('GET /products?cards=1 returns a JSON array (possibly empty) when no cards exist', async () => {
    await createSchema() // only the regular "Catan" product, no listings
    const res = await SELF.fetch('https://localhost/products?cards=1')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(Array.isArray(body)).toBe(true)
    expect(body).toEqual([])
    // and the regular shop still returns the regular product
    const shopRes = await SELF.fetch('https://localhost/products')
    const shopRows = await shopRes.json()
    expect(shopRows.map((p) => p.slug)).toEqual(['catan'])
  })

  test('GET /products?cards=1 returns only cards with card metadata attached', async () => {
    await seed()
    const res = await SELF.fetch('https://localhost/products?cards=1')
    expect(res.status).toBe(200)
    const rows = await res.json()
    expect(rows.length).toBe(3)
    for (const row of rows) expect(row.is_card).toBe(1)
    const wasteNot = rows.find((r) => r.name === 'Waste Not')
    expect(wasteNot).toBeTruthy()
    expect(wasteNot.foil).toBe(false)
    expect(wasteNot.condition).toBe('NM')
    expect(wasteNot.set_name).toBe('Wilds of Eldraine: Enchanting Tales')
    expect(wasteNot.collector_number).toBe('38')
    expect(wasteNot.price_on_request).toBe(false)
    const pricey = rows.find((r) => r.name === 'Pricey Card')
    expect(pricey.price_on_request).toBe(true)
  })

  test('GET /products?cards=1&category= filters by category (set)', async () => {
    await seed()
    const res = await SELF.fetch('https://localhost/products?cards=1&category=' + encodeURIComponent('Wilds of Eldraine: Enchanting Tales'))
    const rows = await res.json()
    expect(rows.length).toBe(1)
    expect(rows[0].name).toBe('Waste Not')
  })

  test('GET /product-categories vs ?cards=1', async () => {
    await seed()
    const shopRes = await SELF.fetch('https://localhost/product-categories')
    const shopCats = (await shopRes.json()).categories.map((c) => c.name)
    expect(shopCats).toContain('Board Games')
    expect(shopCats).not.toContain('Trading Cards')

    const cardsRes = await SELF.fetch('https://localhost/product-categories?cards=1')
    const cardCats = (await cardsRes.json()).categories.map((c) => c.name)
    expect(cardCats).toContain('Trading Cards')
    // category labels go through the shop-wide title-case normalization
    expect(cardCats).toContain('Wilds Of Eldraine: Enchanting Tales')
    expect(cardCats).not.toContain('Board Games')
  })

  test('GET /products/:id returns card detail with metadata for the /cards/ modal', async () => {
    await seed()
    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    const res = await SELF.fetch(`https://localhost/products/${product.id}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.is_card).toBe(1)
    expect(body.condition).toBe('NM')
    expect(body.set_name).toBe('Wilds of Eldraine: Enchanting Tales')
  })

  test('card slugs are not served on the regular shop product route', async () => {
    await seed()
    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    const res = await SELF.fetch(`https://shop.dicebastion.com/products/${product.slug}`, {
      headers: { Accept: 'text/html' },
      redirect: 'manual'
    })
    // card slug redirects back to the shop home
    expect([301, 302]).toContain(res.status)
  })
})

describe('cards as products: cart/checkout validation', () => {
  async function quote(items) {
    const res = await SELF.fetch('https://localhost/shop/promo/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'buyer@test.local',
        items,
        delivery_method: 'collection'
      })
    })
    return { status: res.status, body: await res.json() }
  }

  test('a mixed cart of a card and a regular product quotes fine', async () => {
    await seed()
    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    const catan = await env.DB.prepare("SELECT id FROM products WHERE slug = 'catan'").first()
    const { status, body } = await quote([
      { product_id: product.id, quantity: 1 },
      { product_id: catan.id, quantity: 2 }
    ])
    expect(status).toBe(200)
    expect(body.subtotal_pence).toBe(product.price * 1 + 3999 * 2)
    expect(body.total_pence).toBe(body.subtotal_pence)
  })

  test('price-on-request cards are rejected online (POS-only)', async () => {
    await seed()
    const pricey = await listingByName('Pricey Card')
    const poaProduct = await productByListingId(pricey.id)
    expect(poaProduct.price).toBe(0)
    const { status, body } = await quote([{ product_id: poaProduct.id, quantity: 1 }])
    expect(status).toBe(400)
    expect(String(body.error)).toContain('price_on_request')
  })
})

describe('cards as products: accounts recognition', () => {
  test('a card sale is revenue in the accounts with zero COGS (no cost lot, no movement)', async () => {
    await seed()
    const { recordOrderCosts, buildPnl, ensureLedgerSchema } = await import('./shop-ledger.js')
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT, email TEXT, name TEXT, status TEXT,
        subtotal INTEGER, tax INTEGER, shipping INTEGER, total INTEGER, currency TEXT,
        payment_status TEXT, payment_method TEXT, sale_channel TEXT,
        credit_applied_pence INTEGER DEFAULT 0, discount_pence INTEGER DEFAULT 0,
        delivery_status TEXT, pay_later INTEGER DEFAULT 0, delivered_at TEXT,
        notes TEXT, created_at TEXT, updated_at TEXT, completed_at TEXT
      )
    `).run()
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS events (
        event_id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_name TEXT, event_datetime TEXT,
        membership_price INTEGER DEFAULT 0, non_membership_price INTEGER DEFAULT 0
      )
    `).run()
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_type TEXT, order_ref TEXT, amount INTEGER, created_at TEXT,
        sumup_transaction_code TEXT, payment_method TEXT, payment_status TEXT,
        credit_applied_pence INTEGER DEFAULT 0
      )
    `).run()
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS memberships (
        membership_id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_ref TEXT, plan TEXT
      )
    `).run()
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS finance_settings (
        key TEXT PRIMARY KEY, value TEXT NOT NULL
      )
    `).run()
    await env.DB.prepare(
      "INSERT OR IGNORE INTO finance_settings (key, value) VALUES ('books_start_date', '2020-01-01')"
    ).run()
    // ensureLedgerSchema short-circuits per isolate (schemaReady), so create the
    // remaining ledger tables this fresh test DB needs for buildPnl directly.
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS business_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        expense_date TEXT NOT NULL, category TEXT NOT NULL, description TEXT,
        amount_pence INTEGER NOT NULL, paid_date TEXT, paid_from TEXT,
        receipt_key TEXT, import_line_id INTEGER
      )
    `).run()
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS supplier_bills (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier TEXT, bill_date TEXT, reference TEXT,
        total_pence INTEGER NOT NULL, invoice_currency TEXT NOT NULL DEFAULT 'GBP',
        settlement_amount_pence INTEGER
      )
    `).run()
    await ensureLedgerSchema(env.DB)

    const wasteNot = await listingByName('Waste Not')
    const product = await productByListingId(wasteNot.id)
    expect(Number(product.cost_tracked)).toBe(0)

    const now = new Date().toISOString()
    const order = await env.DB.prepare(`
      INSERT INTO orders (order_number, email, name, status, subtotal, tax, shipping, total, currency,
        payment_status, payment_method, sale_channel, created_at, updated_at, completed_at)
      VALUES ('ORD-CARD', 'buyer@example.com', 'Buyer', 'completed', ?, 0, 0, ?, 'GBP',
        'PAID', 'cash', 'pos', ?, ?, ?)
    `).bind(product.price, product.price, now, now, now).run()
    const orderId = order.meta.last_row_id
    const item = await env.DB.prepare(
      `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, subtotal)
       VALUES (?, ?, 'Waste Not', 1, ?, ?)`
    ).bind(orderId, product.id, product.price, product.price).run()

    // No COGS movement is recorded for a card product.
    await recordOrderCosts(env.DB, orderId, now)
    const movement = await env.DB.prepare(
      "SELECT * FROM stock_movements WHERE order_item_id = ? AND movement_type = 'sale'"
    ).bind(item.meta.last_row_id).first()
    expect(movement).toBeFalsy()

    // The card line still counts as shop revenue, with zero COGS.
    const pnl = await buildPnl(env.DB, '2020-01-01', '2999-12-31')
    expect(pnl.revenue.product_sales_pence).toBe(product.price)
    expect(pnl.cost_of_goods_sold_pence).toBe(0)
    expect(pnl.excluded_untracked.lines).toBe(0)
    const cardRow = pnl.products.find(p => p.product_id === product.id)
    expect(cardRow.revenue_pence).toBe(product.price)
    expect(cardRow.cogs_pence).toBe(0)
  })
})

describe('cards as products: image size upgrade', () => {
  test('sync upgrades an existing thumb image_url on both listing and product', async () => {
    await createSchema()
    await env.DB.prepare(`
      INSERT INTO card_listings (dedupe_key, name, scryfall_id, image_url, quantity, ask_price_pence)
      VALUES ('mb:img', 'Img Card', 'some-id', 'https://cards.scryfall.io/thumb/front/a/b/c.webp', 1, 100)
    `).run()
    const listing = await env.DB.prepare(`SELECT * FROM card_listings WHERE dedupe_key = 'mb:img'`).first()
    const pid = await syncListingToProduct(env, listing)
    const product = await env.DB.prepare('SELECT image_url FROM products WHERE id = ?').bind(pid).first()
    expect(product.image_url).toBe('https://cards.scryfall.io/display/front/a/b/c.webp')
    const after = await env.DB.prepare('SELECT image_url FROM card_listings WHERE id = ?').bind(listing.id).first()
    expect(after.image_url).toBe('https://cards.scryfall.io/display/front/a/b/c.webp')
  })
})

describe('syncListingToProduct slug safety', () => {
  test('does not steal a slug held by a regular product', async () => {
    await createSchema()
    const listing = {
      id: 987654,
      dedupe_key: 'nm:fake|XYZ||0',
      name: 'Slug Squatter',
      set_code: 'XYZ',
      set_name: null,
      collector_number: null,
      foil: 0,
      rarity: null,
      condition: 'NM',
      language: 'EN',
      quantity: 1,
      notes: null,
      ask_price_pence: 123,
      image_url: null,
      is_active: 1
    }
    await env.DB.prepare(`INSERT INTO card_listings (id, dedupe_key, name) VALUES (987654, 'nm:fake|XYZ||0', 'Slug Squatter')`).run()
    await env.DB.prepare(`INSERT INTO products (name, slug, price, is_active) VALUES ('Regular', 'card-987654', 100, 1)`).run()
    const pid = await syncListingToProduct(env, listing)
    const product = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(pid).first()
    expect(product.slug).not.toBe('card-987654')
    expect(product.slug.startsWith('card-987654-')).toBe(true)
    const regular = await env.DB.prepare(`SELECT name FROM products WHERE slug = 'card-987654'`).first()
    expect(regular.name).toBe('Regular')
  })
})
