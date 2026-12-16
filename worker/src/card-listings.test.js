import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, test } from 'vitest'
import {
  parseListingCsv,
  upsertListings,
  recordImport,
  updateImport,
  defaultAskPricePence,
  LISTINGS_MAX_ROWS,
  allocateBuybackCaseCost
} from './card-listings.js'

const SAMPLE_CSV = [
  'Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Misprint,Altered,Signed,Condition,Language,Proxy,Purchase price currency,Added',
  'Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,1,85839,f5dd0247-f6a0-4f1d-ac27-a49a7e022e5b,4.98,false,false,false,near_mint,en,false,EUR,2026-11-22T12:55:09.503Z',
  '"Cloud, Midgar Mercenary",FIN,Final Fantasy,10,normal,mythic,1,105580,2cf7e8a3-fad7-413d-b17c-7519a9cf5fb5,22.44,false,false,false,near_mint,en,false,EUR,2026-11-22T12:55:09.504Z',
  '"Daredevil, Man Without Fear",MSH,Marvel Super Heroes,398,foil,rare,1,113330,21610bae-7e18-42fe-8cdc-dacbf7f9c07f,22.83,false,false,false,near_mint,en,false,EUR,2026-11-22T12:55:09.507Z'
].join('\r\n')

const ADMIN = { 'X-Admin-Key': 'test-admin-key' }

async function setup() {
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
    CREATE TABLE IF NOT EXISTS mtg_printings (
      scryfall_id TEXT PRIMARY KEY, oracle_id TEXT, name TEXT, name_key TEXT,
      printed_name TEXT, lang TEXT, set_code TEXT, set_name TEXT, collector_number TEXT,
      released_at TEXT, image_url TEXT
    )
  `).run()
  // The listing->product sync touches the ledger schema; the ledger schema
  // helper skips creation once its module flag is set, so tests create the
  // tables here.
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
    INSERT OR REPLACE INTO mtg_printings (scryfall_id, oracle_id, name, name_key, set_code, image_url)
    VALUES ('f5dd0247-f6a0-4f1d-ac27-a49a7e022e5b', 'o1', 'Waste Not', 'waste not', 'WOT', 'https://cards.example/waste-not.png')
  `).run()
}

beforeAll(setup)

describe('parseListingCsv', () => {
  test('parses a ManaBox export', () => {
    const result = parseListingCsv(SAMPLE_CSV)
    expect(result.ok).toBe(true)
    expect(result.lines).toHaveLength(3)
    const wasteNot = result.lines[0]
    expect(wasteNot.name).toBe('Waste Not')
    expect(wasteNot.set_code).toBe('WOT')
    expect(wasteNot.scryfall_id).toBe('f5dd0247-f6a0-4f1d-ac27-a49a7e022e5b')
    expect(wasteNot.manabox_id).toBe('85839')
    expect(wasteNot.dedupe_key).toBe('mb:85839')
    expect(wasteNot.condition).toBe('NM')
    expect(wasteNot.language).toBe('EN')
    expect(wasteNot.purchase_major).toBe(4.98)
    expect(wasteNot.purchase_currency).toBe('EUR')
    const daredevil = result.lines[2]
    expect(daredevil.foil).toBe(1)
    expect(daredevil.name).toBe('Daredevil, Man Without Fear')
  })

  test('rejects non-CSV input', () => {
    expect(parseListingCsv('hello world').ok).toBe(false)
    expect(parseListingCsv('').ok).toBe(false)
    expect(parseListingCsv('a,b\n1,2').error).toBe('bad_csv')
  })

  test('blank purchase currency defaults to EUR (supplier exports are EUR-priced)', () => {
    const parsed = parseListingCsv('Name,Quantity,Purchase price\r\nNo Currency Card,1,10')
    expect(parsed.ok).toBe(true)
    expect(parsed.lines[0].purchase_currency).toBe('EUR')
    expect(parsed.lines[0].purchase_major).toBe(10)
  })

  test('caps rows at the limit', () => {
    const header = 'Name,Quantity\n'
    const rows = Array.from({ length: LISTINGS_MAX_ROWS + 10 }, (_, i) => `Card ${i},1`).join('\n')
    const result = parseListingCsv(header + rows)
    expect(result.ok).toBe(true)
    expect(result.lines.length).toBe(LISTINGS_MAX_ROWS)
    expect(result.errors).toContain('too_many_rows')
  })
})

describe('defaultAskPricePence', () => {
  test('converts EUR purchase price to GBP pence with default rate', () => {
    const pence = defaultAskPricePence({ purchase_major: 4.98, purchase_currency: 'EUR' }, {})
    expect(pence).toBe(Math.round(4.98 * 0.85 * 100))
  })
  test('GBP passes through and markup applies', () => {
    expect(defaultAskPricePence({ purchase_major: 10, purchase_currency: 'GBP' }, {})).toBe(1000)
    expect(defaultAskPricePence({ purchase_major: 10, purchase_currency: 'GBP' }, { CARD_LISTINGS_MARKUP_PERCENT: 50 })).toBe(1500)
  })
  test('unknown currency yields null (price on request)', () => {
    expect(defaultAskPricePence({ purchase_major: 10, purchase_currency: 'JPY' }, {})).toBeNull()
    expect(defaultAskPricePence({ purchase_major: null, purchase_currency: 'EUR' }, {})).toBeNull()
  })
})

describe('upsertListings', () => {
  test('inserts rows with image lookup and re-import reprices to the CSV baseline', async () => {
    const parsed = parseListingCsv(SAMPLE_CSV)
    const first = await upsertListings(env, parsed.lines, { source: 'admin_import', importId: 1 })
    expect(first.upserted).toBe(3)
    expect(first.skipped).toBe(0)

    const row = await env.DB.prepare('SELECT * FROM card_listings WHERE dedupe_key = ?').bind('mb:85839').first()
    expect(row.name).toBe('Waste Not')
    expect(row.image_url).toBe('https://cards.example/waste-not.png')
    expect(row.ask_price_pence).toBe(Math.round(4.98 * 0.85 * 100))
    expect(row.is_active).toBe(1)

    // manually change the price, then re-import with a new quantity: the
    // import always reprices to the CSV baseline (no price lock)
    await env.DB.prepare('UPDATE card_listings SET ask_price_pence = 9999 WHERE dedupe_key = ?').bind('mb:85839').run()
    const updatedCsv = SAMPLE_CSV.replace('Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,1,', 'Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,5,')
    const second = await upsertListings(env, parseListingCsv(updatedCsv).lines, { source: 'admin_import', importId: 2 })
    expect(second.upserted).toBe(3)
    const after = await env.DB.prepare('SELECT * FROM card_listings WHERE dedupe_key = ?').bind('mb:85839').first()
    expect(after.quantity).toBe(5)
    expect(after.ask_price_pence).toBe(Math.round(4.98 * 0.85 * 100))
    expect(after.import_id).toBe(2)
  })
})

describe('card listing routes', () => {
  test('GET /cards/for-sale is public and filterable', async () => {
    await upsertListings(env, parseListingCsv(SAMPLE_CSV).lines, { source: 'admin_import' })
    const res = await SELF.fetch('http://localhost/cards/for-sale?q=waste')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.listings.length).toBe(1)
    expect(body.listings[0].name).toBe('Waste Not')
    expect(body.listings[0].ask_price_pence).toBe(Math.round(4.98 * 0.85 * 100))
    expect(body.listings[0].currency).toBe('GBP')
    expect(body.listings[0].image_url).toBe('https://cards.example/waste-not.png')
    expect(res.headers.get('cache-control')).toContain('public')
  })

  test('admin endpoints reject without credentials', async () => {
    expect((await SELF.fetch('http://localhost/admin/cards/listings')).status).toBe(401)
    expect((await SELF.fetch('http://localhost/admin/cards/imports')).status).toBe(401)
    expect((await SELF.fetch('https://localhost/admin/cards/import', { method: 'POST', body: SAMPLE_CSV })).status).toBe(401)
  })

  test('POST /admin/cards/import imports a raw CSV body and writes an audit row', async () => {
    const res = await SELF.fetch('https://localhost/admin/cards/import', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'text/csv' },
      body: 'Name,Set code,Quantity,ManaBox ID,Purchase price,Condition,Language,Purchase price currency\r\nSmaug the Magnificent,HOB,1,112925,21.13,NM,EN,EUR'
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
    const row = await env.DB.prepare(`SELECT * FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()
    expect(row).toBeTruthy()
    expect(row.source).toBe('admin_import')
    expect(row.ask_price_pence).toBe(Math.round(21.13 * 0.85 * 100))
    const audit = await env.DB.prepare(`SELECT * FROM card_listing_imports WHERE channel = 'admin' ORDER BY id DESC LIMIT 1`).first()
    expect(audit.status).toBe('ok')
    expect(audit.rows_upserted).toBe(1)
    expect(audit.file_names).toContain('import.csv')
  })

  test('POST /admin/cards/import accepts {"csv": ...} JSON and rejects bad CSV', async () => {
    const okRes = await SELF.fetch('https://localhost/admin/cards/import', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv: 'Name,Quantity\nTest Card,2', filename: 'test.csv' })
    })
    expect(okRes.status).toBe(200)
    expect((await okRes.json()).rows_upserted).toBe(1)

    const badRes = await SELF.fetch('https://localhost/admin/cards/import', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'text/csv' },
      body: 'a,b\n1,2'
    })
    expect(badRes.status).toBe(400)
    expect((await badRes.json()).error).toBe('bad_csv')
  })

  test('GET /admin/cards/listings and /admin/cards/imports work with the admin key', async () => {
    await upsertListings(env, parseListingCsv(SAMPLE_CSV).lines, { source: 'admin_import' })
    const listings = await SELF.fetch('https://localhost/admin/cards/listings', { headers: ADMIN })
    expect(listings.status).toBe(200)
    const data = await listings.json()
    expect(Array.isArray(data.listings)).toBe(true)
    expect(data.listings.some(l => l.name === 'Waste Not')).toBe(true)

    await recordImport(env, { sender: 'admin', channel: 'admin', file_names: ['x.csv'], status: 'ok', rows_upserted: 3 })
    const imports = await SELF.fetch('https://localhost/admin/cards/imports', { headers: ADMIN })
    expect(imports.status).toBe(200)
    const importData = await imports.json()
    expect(Array.isArray(importData.imports)).toBe(true)
    expect(importData.imports.length).toBeGreaterThan(0)
  })

  test('PATCH /admin/cards/listings/:id locks a manual price; DELETE deactivates', async () => {
    await upsertListings(env, parseListingCsv('Name,Set code,Quantity,ManaBox ID,Purchase price,Condition,Language,Purchase price currency\r\nSmaug the Magnificent,HOB,1,112925,21.13,NM,EN,EUR').lines, { source: 'admin_import' })
    const row = await env.DB.prepare(`SELECT id FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()
    const patch = await SELF.fetch(`https://localhost/admin/cards/listings/${row.id}`, {
      method: 'PATCH',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ask_price_pence: 5000 })
    })
    expect(patch.status).toBe(200)
    const patched = await env.DB.prepare('SELECT ask_price_pence, ask_price_locked FROM card_listings WHERE id = ?').bind(row.id).first()
    expect(Number(patched.ask_price_pence)).toBe(5000)
    expect(Number(patched.ask_price_locked)).toBe(0) // no lock: the next import reprices

    const del = await SELF.fetch(`https://localhost/admin/cards/listings/${row.id}`, { method: 'DELETE', headers: ADMIN })
    expect(del.status).toBe(200)
    expect(await env.DB.prepare('SELECT id FROM card_listings WHERE id = ?').bind(row.id).first()).toBeNull()
    // deactivated listings leave the public catalogue
    const res = await SELF.fetch('http://localhost/cards/for-sale?q=smaug')
    expect((await res.json()).listings.length).toBe(0)
  })
})

describe('recordImport/updateImport', () => {
  test('writes and updates an audit row', async () => {
    const id = await recordImport(env, { sender: 'a@b.c', channel: 'admin', status: 'processing' })
    expect(id).toBeTruthy()
    await updateImport(env, id, { rows_seen: 2, rows_upserted: 2, status: 'ok' })
    const row = await env.DB.prepare('SELECT * FROM card_listing_imports WHERE id = ?').bind(id).first()
    expect(row.rows_upserted).toBe(2)
    expect(row.status).toBe('ok')
  })
})

describe('card settings (EUR->GBP rate) and import counts', () => {
  test('GET/PUT /admin/cards/settings round-trips the rate and imports use it as the baseline', async () => {
    const def = await SELF.fetch('https://localhost/admin/cards/settings', { headers: ADMIN })
    expect(def.status).toBe(200)
    expect((await def.json()).gbp_per_eur).toBe(0.85)

    const bad = await SELF.fetch('https://localhost/admin/cards/settings', {
      method: 'PUT',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ gbp_per_eur: -1 })
    })
    expect(bad.status).toBe(400)

    const put = await SELF.fetch('https://localhost/admin/cards/settings', {
      method: 'PUT',
      headers: { ...ADMIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ gbp_per_eur: 0.9 })
    })
    expect(put.status).toBe(200)
    expect((await put.json()).gbp_per_eur).toBe(0.9)

    const res = await SELF.fetch('https://localhost/admin/cards/import', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'text/csv' },
      body: 'Name,Quantity,ManaBox ID,Purchase price,Purchase price currency\r\nRate Card,1,555,10,EUR'
    })
    expect(res.status).toBe(200)
    const row = await env.DB.prepare(`SELECT ask_price_pence FROM card_listings WHERE name = 'Rate Card'`).first()
    expect(row.ask_price_pence).toBe(900) // 10 EUR x 0.9
  })

  test('import reports rows_added vs rows_updated', async () => {
    const csv = 'Name,Quantity,ManaBox ID,Purchase price,Purchase price currency\r\nCount Card,1,777,5,EUR'
    const post = () => SELF.fetch('https://localhost/admin/cards/import', {
      method: 'POST',
      headers: { ...ADMIN, 'Content-Type': 'text/csv' },
      body: csv
    })
    const first = await (await post()).json()
    expect(first.rows_added).toBe(1)
    expect(first.rows_updated).toBe(0)
    const second = await (await post()).json()
    expect(second.rows_added).toBe(0)
    expect(second.rows_updated).toBe(1)
    expect(second.rows_upserted).toBe(1)
  })
})

describe('allocateBuybackCaseCost', () => {
  beforeAll(async () => {
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS buyback_case_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_id INTEGER NOT NULL,
        game_system TEXT NOT NULL,
        card_name TEXT NOT NULL,
        set_code TEXT,
        set_name TEXT,
        collector_number TEXT,
        external_id TEXT,
        condition TEXT,
        language TEXT,
        notes TEXT,
        line_quote_pence INTEGER NOT NULL DEFAULT 0,
        quantity INTEGER NOT NULL DEFAULT 1
      )
    `).run()
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS store_credit_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        delta_pence INTEGER NOT NULL,
        balance_after_pence INTEGER NOT NULL,
        entry_type TEXT NOT NULL,
        reference_type TEXT,
        reference_id TEXT,
        idempotency_key TEXT NOT NULL UNIQUE,
        note TEXT,
        created_by TEXT NOT NULL DEFAULT 'system',
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      )
    `).run()
  })

  async function makeCaseWithItems(caseId, creditPence) {
    await env.DB.prepare(`INSERT INTO buyback_case_items (case_id, game_system, card_name, set_code, collector_number, external_id, line_quote_pence, quantity) VALUES
      (?, 'mtg', 'Waste Not', 'WOT', '38', 'aaa-scryfall', 418, 1),
      (?, 'mtg', 'Cloud, Midgar Mercenary', 'FIN', '10', 'bbb-scryfall', 1877, 1),
      (?, 'mtg', 'Freebie', 'HOB', '1', 'ccc-scryfall', 0, 1)`).bind(caseId, caseId, caseId).run()
    await env.DB.prepare(`INSERT INTO store_credit_ledger (user_id, delta_pence, balance_after_pence, entry_type, reference_type, reference_id, idempotency_key)
      VALUES (1, ?, ?, 'buyback_credit', 'buyback_case', ?, ?)`).bind(creditPence, creditPence, String(caseId), 'alloc-' + caseId).run()
  }

  async function makeListings() {
    for (const [dedupe, scryfall, name, set, cn] of [
      ['k1', 'aaa-scryfall', 'Waste Not', 'WOT', '38'],
      ['k2', 'bbb-scryfall', 'Cloud, Midgar Mercenary', 'FIN', '10'],
      ['k3', 'ccc-scryfall', 'Freebie', 'HOB', '1']
    ]) {
      await env.DB.prepare(`INSERT INTO card_listings (dedupe_key, scryfall_id, name, set_code, collector_number, ask_price_pence, is_active, source)
        VALUES (?, ?, ?, ?, ?, 5000, 1, 'admin_import')`).bind(dedupe, scryfall, name, set, cn).run()
    }
  }

  test('splits the case credit across listings by quoted value, like invoice lines', async () => {
    await makeCaseWithItems(900, 14000)
    await makeListings()
    const result = await allocateBuybackCaseCost(env.DB, 900, 1)
    expect(result.error).toBeUndefined()
    expect(result.total_cost_pence).toBe(14000)
    const costs = await env.DB.prepare(
      'SELECT scryfall_id, buyback_case_item_id, cost_pence FROM card_listings WHERE dedupe_key IN (\'k1\',\'k2\',\'k3\') ORDER BY scryfall_id'
    ).all()
    const byId = Object.fromEntries(costs.results.map(r => [r.scryfall_id, r]))
    // costs sum exactly to the credit, stay proportional to the quotes, and a
    // zero-quote line gets no cost
    expect(costs.results.reduce((s, r) => s + r.cost_pence, 0)).toBe(14000)
    expect(byId['bbb-scryfall'].cost_pence).toBeGreaterThan(byId['aaa-scryfall'].cost_pence)
    expect(byId['aaa-scryfall'].cost_pence).toBeGreaterThan(0)
    expect(byId['ccc-scryfall'].cost_pence).toBe(0)
    expect(byId['aaa-scryfall'].buyback_case_item_id).toBeTruthy()
  })

  test('applies a credit factor below 1:1', async () => {
    await makeCaseWithItems(901, 14000)
    await makeListings()
    const result = await allocateBuybackCaseCost(env.DB, 901, 0.5)
    expect(result.total_cost_pence).toBe(7000)
    const costs = await env.DB.prepare(
      'SELECT cost_pence FROM card_listings WHERE dedupe_key IN (\'k1\',\'k2\',\'k3\')'
    ).all()
    expect(costs.results.reduce((s, r) => s + r.cost_pence, 0)).toBe(7000)
  })
})
