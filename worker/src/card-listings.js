/**
 * Cards listed for sale on the shop ("Singles" page).
 *
 * Listings are imported from ManaBox CSV exports via the admin import
 * endpoint registered here (drag-and-drop in the admin dashboard). Imports
 * add/update rows; they never deactivate rows that are missing from a CSV
 * (staff deactivate via the admin API).
 *
 * Prices: ask_price_pence is integer pence GBP. On import it is always set to
 * the purchase price converted to GBP (the EUR→GBP rate set on the admin Cards
 * tab, default 0.85, for EUR files, plus CARD_LISTINGS_MARKUP_PERCENT) — every
 * import reprices, even after a manual edit. (The old ask_price_locked flag is
 * kept in the schema but no longer written or respected.)
 *
 * Accounts: cards carry no cost of goods sold. Trade-ins are debited as card
 * buyback credit (store_credit_ledger 'buyback_credit' → the accounts' card
 * buyback credit line); card sales (cart or POS) are revenue with zero COGS.
 */

import {
  parseCsvTable,
  headerMap,
  csvCell,
  parseMajorPrice,
  fileFlag,
  CONDITION_FROM_FILE,
  languageCodes,
  parseBuybackPounds,
  DEFAULT_POUNDS_PER_EURO
} from './buyback-admin.js'
import { BUYBACK_CONDITIONS } from './buyback-cards.js'
import { scryfallImageUrlAtSize } from './mtgjson-import.js'
import { allocateSettlementToLines } from './shop-ledger.js'

export const LISTINGS_MAX_ROWS = 400
export const LISTINGS_MAX_CHARS = 1_000_000
const LISTINGS_MAX_ASK_PENCE = 10_000_000 // £100k ceiling for a single card

const CONDITION_LABELS = new Map(BUYBACK_CONDITIONS.map(c => [c.code, c.label]))
export const CARD_CATEGORY = 'Trading Cards'

/**
 * Parse a ManaBox collection export into listing lines.
 * @returns {{ ok: boolean, error?: string, lines?: object[] }}
 */
export function parseListingCsv(csvText) {
  const text = String(csvText ?? '')
  if (text.length > LISTINGS_MAX_CHARS) return { ok: false, error: 'csv_too_large' }
  const table = parseCsvTable(text)
  if (table.length < 2) return { ok: false, error: 'empty_csv' }
  const map = headerMap(table[0])
  if (!map.has('name') || !map.has('quantity')) return { ok: false, error: 'bad_csv' }

  const lines = []
  const errors = []
  for (const row of table.slice(1)) {
    const name = csvCell(row, map, 'name').slice(0, 180)
    if (!name) continue
    if (lines.length >= LISTINGS_MAX_ROWS) {
      errors.push('too_many_rows')
      break
    }

    let quantity = Math.trunc(Number(csvCell(row, map, 'quantity')))
    if (!Number.isInteger(quantity) || quantity < 1) quantity = 1
    if (quantity > 250) quantity = 250

    const foilRaw = csvCell(row, map, 'foil').toLowerCase()
    const foil = foilRaw === 'foil' || foilRaw === 'true' || foilRaw === '1' ? 1 : 0

    const notes = []
    if (fileFlag(csvCell(row, map, 'misprint'))) notes.push('Misprint')
    if (fileFlag(csvCell(row, map, 'altered'))) notes.push('Altered')
    if (fileFlag(csvCell(row, map, 'signed'))) notes.push('Signed')
    if (fileFlag(csvCell(row, map, 'proxy'))) notes.push('Proxy')

    const conditionKey = csvCell(row, map, 'condition').toLowerCase().replace(/[\s-]+/g, '_')
    const langRaw = csvCell(row, map, 'language').toUpperCase().slice(0, 2)

    const manaboxId = csvCell(row, map, 'manabox id').slice(0, 80) || null
    const scryfallId = csvCell(row, map, 'scryfall id').slice(0, 80) || null
    const setCode = csvCell(row, map, 'set code').slice(0, 12) || null
    const collectorNumber = csvCell(row, map, 'collector number').slice(0, 20) || null

    let dedupeKey
    if (manaboxId) dedupeKey = `mb:${manaboxId}`
    else if (scryfallId) dedupeKey = `sf:${scryfallId}:${foil}:${conditionKey}:${langRaw}`
    else dedupeKey = `nm:${name}|${setCode}|${collectorNumber}|${foil}`.toLowerCase()

    const rawPrice = csvCell(row, map, 'purchase price')
    const purchaseMajor = rawPrice ? parseMajorPrice(rawPrice) : null
    // ManaBox exports from our supplier are priced in EUR; treat a blank
    // currency cell as EUR rather than GBP so the FX rate applies.
    const purchaseCurrency = (csvCell(row, map, 'purchase price currency') || 'EUR').toUpperCase().slice(0, 8)

    lines.push({
      dedupe_key: dedupeKey,
      manabox_id: manaboxId,
      scryfall_id: scryfallId,
      name,
      set_code: setCode,
      set_name: csvCell(row, map, 'set name').slice(0, 120) || null,
      collector_number: collectorNumber,
      foil,
      rarity: csvCell(row, map, 'rarity').slice(0, 20) || null,
      condition: CONDITION_FROM_FILE[conditionKey] || 'NM',
      language: languageCodes.has(langRaw) ? langRaw : 'EN',
      quantity,
      notes: notes.join('. ').slice(0, 500) || null,
      purchase_major: purchaseMajor,
      purchase_currency: purchaseCurrency,
      added: csvCell(row, map, 'added').slice(0, 40) || null
    })
  }
  if (!lines.length) return { ok: false, error: 'empty_csv' }
  return { ok: true, lines, errors }
}

/**
 * Default ask price in pence GBP for an imported line, or null (price on
 * request) when the file currency has no configured rate.
 */
export function defaultAskPricePence(line, env, gbpPerEur) {
  if (line.purchase_major == null || line.purchase_major <= 0) return null
  const currency = String(line.purchase_currency || 'EUR').toUpperCase()
  let fx
  if (currency === 'GBP') fx = 1
  else if (currency === 'EUR') fx = Number(gbpPerEur) || Number(env?.CARD_LISTINGS_GBP_PER_EUR) || DEFAULT_POUNDS_PER_EURO
  else return null
  let markup = Number(env?.CARD_LISTINGS_MARKUP_PERCENT)
  if (!Number.isFinite(markup) || markup < 0) markup = 0
  if (markup > 500) markup = 500
  const pence = Math.round(line.purchase_major * fx * (1 + markup / 100) * 100)
  if (!Number.isFinite(pence) || pence <= 0) return null
  return Math.min(pence, LISTINGS_MAX_ASK_PENCE)
}

// ---------- Cards as products ----------
// Every card_listings row has a linked products row (is_card = 1,
// card_listing_id = card_listings.id, slug "card-<listing id>"). The public
// shop excludes is_card rows; /api/products?cards=1 returns only cards. The
// cart, checkout, payment, POS sale, stock and accounts flows all work off
// products, so syncing the listing into a product row is what makes cards
// sellable like any other product.

/**
 * Admin-tunable card settings (stored in D1 so they survive deploys and work on
 * the production database without running migrations).
 */
export async function ensureCardSettingsSchema(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS card_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
}

/** EUR→GBP rate used as the baseline ask-price multiplier. Default 0.85. */
export async function getGbpPerEur(db, env) {
  try {
    await ensureCardSettingsSchema(db)
    const row = await db.prepare("SELECT value FROM card_settings WHERE key = 'gbp_per_eur'").first()
    const v = Number(row?.value)
    if (Number.isFinite(v) && v > 0 && v <= 100) return v
  } catch (_) { /* settings table unavailable */ }
  const envV = Number(env?.CARD_LISTINGS_GBP_PER_EUR)
  if (Number.isFinite(envV) && envV > 0 && envV <= 100) return envV
  return DEFAULT_POUNDS_PER_EURO
}

export async function setGbpPerEur(db, value) {
  const v = Number(value)
  if (!Number.isFinite(v) || v <= 0 || v > 100) return { ok: false, error: 'invalid_rate' }
  await ensureCardSettingsSchema(db)
  await db.prepare(`
    INSERT INTO card_settings (key, value, updated_at)
    VALUES ('gbp_per_eur', ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).bind(String(v)).run()
  return { ok: true, gbp_per_eur: v }
}

export async function ensureCardProductSchema(db) {
  await db.prepare(`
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
  for (const sql of [
    'ALTER TABLE products ADD COLUMN is_card INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE products ADD COLUMN card_listing_id INTEGER'
  ]) {
    try {
      await db.prepare(sql).run()
    } catch (_) {
      // Column already exists
    }
  }
  try {
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_products_is_card ON products (is_card)').run()
  } catch (_) { /* ignore */ }
  try {
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_products_card_listing_id ON products (card_listing_id)').run()
  } catch (_) { /* ignore */ }
  // Cards carry no COGS (trade-ins are debited as buyback credit instead), so
  // card products are never cost-tracked and hold no stock cost batches.
  try {
    await db.prepare('UPDATE products SET cost_tracked = 0 WHERE is_card = 1').run()
    await db.prepare('DELETE FROM stock_lots WHERE product_id IN (SELECT id FROM products WHERE is_card = 1)').run()
  } catch (_) { /* ledger schema not present yet */ }
}

export function isCardProductRow(row) {
  return Number(row?.is_card) === 1 || row?.card_listing_id != null
}

export function cardSlugForListing(listing) {
  return `card-${Number(listing.id)}`
}

function shortHash(str) {
  let h = 0
  const s = String(str || '')
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h).toString(36)
}

/** Shop-facing fields derived from a card_listings row. */
export function cardProductFields(listing) {
  const setName = String(listing.set_name || '').trim()
  const collector = String(listing.collector_number || '').trim()
  const rarity = String(listing.rarity || '').trim()
  const summaryParts = []
  if (setName) summaryParts.push(setName)
  if (collector) summaryParts.push(`#${collector}`)
  if (rarity) summaryParts.push(rarity)
  if (Number(listing.foil)) summaryParts.push('Foil')

  const conditionCode = String(listing.condition || '').toUpperCase()
  const conditionLabel = CONDITION_LABELS.get(conditionCode) || conditionCode
  const descParts = []
  const head = [conditionLabel, String(listing.language || '').toUpperCase()].filter(Boolean).join(' · ')
  if (head) descParts.push(head)
  if (listing.notes) descParts.push(String(listing.notes))

  const ask = Number(listing.ask_price_pence)
  return {
    name: String(listing.name || '').slice(0, 180),
    price: Number.isInteger(ask) && ask > 0 ? ask : 0, // 0 = price on request (POS-only)
    currency: 'GBP',
    stock_quantity: Math.max(0, Math.min(250, Math.trunc(Number(listing.quantity) || 0))),
    // upgrade any stored Scryfall thumb/small URL to the large variant
    image_url: scryfallImageUrlAtSize(listing.image_url, SHOP_IMAGE_SIZE) || listing.image_url || null,
    category: [CARD_CATEGORY, setName].filter(Boolean).join(', '),
    summary: summaryParts.join(' · ').slice(0, 300) || null,
    description: descParts.join('\n\n').slice(0, 2000) || null,
    is_active: listing.is_active ? 1 : 0
  }
}

/**
 * Create or update the products row linked to a card_listings row.
 * Returns the product id, or null when the sync failed.
 *
 * Card products are never cost_tracked: cards carry no COGS in the accounts
 * (the trade-in that brought them in is debited as card buyback credit), so
 * no stock_lots batches are kept for them — stock_quantity alone tracks units.
 */
export async function syncListingToProduct(env, listing) {
  if (!listing?.id) return null
  const db = env.DB
  await ensureCardProductSchema(db)
  const fields = cardProductFields(listing)

  const existing = await db.prepare(
    'SELECT id FROM products WHERE card_listing_id = ?'
  ).bind(listing.id).first()

  let productId
  if (existing) {
    await db.prepare(`
      UPDATE products SET
        name = ?, price = ?, currency = ?, stock_quantity = ?, image_url = ?,
        category = ?, summary = ?, description = ?, is_active = ?,
        is_card = 1, card_listing_id = ?, cost_tracked = 0,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = ?
    `).bind(
      fields.name, fields.price, fields.currency, fields.stock_quantity, fields.image_url,
      fields.category, fields.summary, fields.description, fields.is_active,
      listing.id, existing.id
    ).run()
    productId = existing.id
  } else {
    let slug = cardSlugForListing(listing)
    const slugTaken = await db.prepare('SELECT id, is_card FROM products WHERE slug = ?').bind(slug).first()
    if (slugTaken && Number(slugTaken.is_card) !== 1) {
      // Never steal a slug from a regular product; make the card slug unique instead.
      slug = `card-${Number(listing.id)}-${shortHash(listing.dedupe_key)}`
    }
    const res = await db.prepare(`
      INSERT INTO products (
        name, slug, description, price, currency, stock_quantity, image_url, category,
        summary, is_active, is_card, card_listing_id, catalog_status, cost_tracked,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'listed', 0,
        strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    `).bind(
      fields.name, slug, fields.description, fields.price, fields.currency,
      fields.stock_quantity, fields.image_url, fields.category, fields.summary,
      fields.is_active, listing.id
    ).run()
    productId = res.meta?.last_row_id || null
  }
  // Upgrade the listing's own stored image to the shop size too (legacy
  // /cards/for-sale endpoint and the admin table read this column).
  const upgradedImage = scryfallImageUrlAtSize(listing.image_url, SHOP_IMAGE_SIZE)
  if (upgradedImage && upgradedImage !== listing.image_url) {
    try {
      await db.prepare('UPDATE card_listings SET image_url = ?, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\') WHERE id = ?')
        .bind(upgradedImage, listing.id).run()
    } catch (e) {
      console.error('[cards] image upgrade failed for listing', listing.id, e)
    }
  }
  return productId
}

/**
 * Push admin edits made on a card's products row back into card_listings
 * (price locks the ask price, stock becomes quantity, active flag mirrors).
 * Returns true when the product is a card product.
 */
export async function syncProductToListing(db, productId, fields = {}) {
  const product = await db.prepare('SELECT card_listing_id FROM products WHERE id = ?').bind(productId).first()
  if (!product || product.card_listing_id == null) return false
  const sets = []
  const binds = []
  if (fields.name !== undefined) {
    sets.push('name = ?')
    binds.push(String(fields.name || '').slice(0, 180))
  }
  if (fields.price !== undefined) {
    const pence = Math.max(0, Math.trunc(Number(fields.price) || 0))
    sets.push('ask_price_pence = ?')
    binds.push(pence)
  }
  if (fields.stock_quantity !== undefined) {
    sets.push('quantity = ?')
    binds.push(Math.max(0, Math.min(250, Math.trunc(Number(fields.stock_quantity) || 0))))
  }
  if (fields.is_active !== undefined) {
    sets.push('is_active = ?')
    binds.push(fields.is_active ? 1 : 0)
  }
  if (!sets.length) return true
  sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')")
  binds.push(product.card_listing_id)
  await db.prepare(`UPDATE card_listings SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run()
  return true
}

/** Archive the products row when a listing is deleted (keeps order history intact). */
export async function archiveCardProduct(env, listingId) {
  const db = env.DB
  await ensureCardProductSchema(db)
  await db.prepare(`
    UPDATE products SET is_active = 0, catalog_status = 'archived',
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE card_listing_id = ?
  `).bind(listingId).run()
}

// The catalog stores Scryfall's 146px webp thumb (right for buyback search
// rows); the shop tiles and modal need more, so resolve to the 672x936
// variant — `large` for jpg URLs, `display` for webp (see
// scryfallImageUrlAtSize: /large/*.webp is a 404).
const SHOP_IMAGE_SIZE = 'large'

async function imageForScryfallId(env, scryfallId) {
  if (!scryfallId) return null
  try {
    const row = await env.DB.prepare(
      'SELECT image_url FROM mtg_printings WHERE scryfall_id = ? LIMIT 1'
    ).bind(scryfallId).first()
    return scryfallImageUrlAtSize(row?.image_url, SHOP_IMAGE_SIZE) || null
  } catch (_) {
    return null // catalog not synced yet
  }
}

/**
 * Insert or update listing rows. Returns per-import counts and errors,
 * split into rows_added (new dedupe_key) and rows_updated (existing row).
 */
export async function upsertListings(env, lines, { source = 'admin_import', importId = null } = {}) {
  let upserted = 0
  let skipped = 0
  let added = 0
  let updated = 0
  const errors = []
  const gbpPerEur = await getGbpPerEur(env.DB, env)
  for (const line of lines) {
    try {
      const imageUrl = await imageForScryfallId(env, line.scryfall_id)
      const ask = defaultAskPricePence(line, env, gbpPerEur)
      const existed = await env.DB.prepare(
        'SELECT 1 FROM card_listings WHERE dedupe_key = ?'
      ).bind(line.dedupe_key).first()
      await env.DB.prepare(`
        INSERT INTO card_listings (
          dedupe_key, manabox_id, scryfall_id, name, set_code, set_name, collector_number,
          foil, rarity, condition, language, quantity, notes,
          purchase_price_major, purchase_currency, ask_price_pence, image_url,
          is_active, source, import_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT(dedupe_key) DO UPDATE SET
          manabox_id = excluded.manabox_id,
          scryfall_id = excluded.scryfall_id,
          name = excluded.name,
          set_code = excluded.set_code,
          set_name = excluded.set_name,
          collector_number = excluded.collector_number,
          foil = excluded.foil,
          rarity = excluded.rarity,
          condition = excluded.condition,
          language = excluded.language,
          quantity = excluded.quantity,
          notes = excluded.notes,
          purchase_price_major = excluded.purchase_price_major,
          purchase_currency = excluded.purchase_currency,
          ask_price_pence = excluded.ask_price_pence,
          image_url = COALESCE(excluded.image_url, card_listings.image_url),
          is_active = 1,
          source = excluded.source,
          import_id = excluded.import_id,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      `).bind(
        line.dedupe_key, line.manabox_id, line.scryfall_id, line.name, line.set_code,
        line.set_name, line.collector_number, line.foil, line.rarity, line.condition,
        line.language, line.quantity, line.notes, line.purchase_major, line.purchase_currency,
        ask, imageUrl, source, importId
      ).run()
      upserted++
      if (existed) updated++
      else added++
      // Product-row sync is best-effort here: a ledger hiccup must not fail the
      // listing import itself (POST /admin/cards/sync-products can re-sync later).
      try {
        const listing = await env.DB.prepare(
          'SELECT * FROM card_listings WHERE dedupe_key = ?'
        ).bind(line.dedupe_key).first()
        if (listing) await syncListingToProduct(env, listing)
      } catch (syncErr) {
        errors.push(`${line.name} (product sync): ${String(syncErr?.message || syncErr).slice(0, 120)}`)
      }
    } catch (e) {
      skipped++
      errors.push(`${line.name}: ${String(e?.message || e).slice(0, 120)}`)
    }
  }
  return { upserted, skipped, added, updated, errors }
}

/** Guarded ALTERs for the buyback-cost columns (production D1 included). */
async function ensureBuybackCostColumns(db) {
  for (const sql of [
    'ALTER TABLE card_listings ADD COLUMN buyback_case_item_id INTEGER',
    'ALTER TABLE card_listings ADD COLUMN cost_pence INTEGER'
  ]) {
    try {
      await db.prepare(sql).run()
    } catch (_) { /* column already exists */ }
  }
}

/**
 * Links a buyback case's items to their card listings and splits the store credit
 * issued for the case across the listings in proportion to their quoted value —
 * the same allocation used to split a foreign-currency invoice settlement across
 * its lines. factor values the credit below 1:1 (e.g. 0.9 if 10% is expected to
 * expire); it defaults to the store_credit_cost_factor finance setting, else 1.
 * Sets card_listings.cost_pence (per unit) so no per-card price has to be entered.
 */
export async function allocateBuybackCaseCost(db, caseId, factor = null) {
  await ensureBuybackCostColumns(db)
  const id = parseInt(caseId, 10)
  if (!id) return { error: 'bad_case_id' }
  if (factor == null) {
    try {
      const row = await db.prepare(
        "SELECT value FROM finance_settings WHERE key = 'store_credit_cost_factor'"
      ).first()
      factor = Number(row?.value)
    } catch (_) { /* no settings table yet */ }
  }
  if (!Number.isFinite(factor) || factor <= 0 || factor > 1) factor = 1

  const { results: items } = await db.prepare(
    `SELECT id, line_quote_pence, quantity, external_id, set_code, collector_number, card_name
     FROM buyback_case_items WHERE case_id = ? ORDER BY id`
  ).bind(id).all()
  if (!items || !items.length) return { error: 'no_items' }

  const creditRow = await db.prepare(
    `SELECT COALESCE(SUM(delta_pence), 0) AS pence FROM store_credit_ledger
     WHERE entry_type = 'buyback_credit' AND reference_type = 'buyback_case' AND reference_id = ?`
  ).bind(String(id)).first()
  const creditPence = Number(creditRow?.pence) || 0
  const totalCostPence = Math.round(creditPence * factor)
  if (totalCostPence <= 0) return { error: 'no_credit_issued' }

  const alloc = allocateSettlementToLines({
    settlementGbpPence: totalCostPence,
    lines: items.map((i) => ({ quantity: Number(i.quantity) || 1, foreignMinorPerUnit: Number(i.line_quote_pence) || 0 }))
  })
  if (alloc.error) return { error: alloc.error }

  const matched = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const unitCost = alloc.unit_cost_pence[i]
    const res = await db.prepare(`
      UPDATE card_listings SET buyback_case_item_id = ?, cost_pence = ?
      WHERE is_active = 1
        AND (buyback_case_item_id IS NULL OR buyback_case_item_id = ?)
        AND scryfall_id IS NOT NULL AND scryfall_id = ?
        AND COALESCE(set_code, '') = COALESCE(?, '')
        AND COALESCE(collector_number, '') = COALESCE(?, '')
    `).bind(item.id, unitCost, item.id, String(item.external_id || ''), item.set_code || null, item.collector_number || null).run()
    matched.push({ item_id: item.id, card_name: item.card_name, unit_cost_pence: unitCost, listings_updated: Number(res.meta?.changes) || 0 })
  }
  return {
    case_id: id,
    credit_pence: creditPence,
    factor,
    total_cost_pence: totalCostPence,
    remainder_pence: alloc.remainder_pence || 0,
    items: matched
  }
}

/** card_listing_imports with the added/updated breakdown (guarded ALTERs so
 *  this also works on the production D1, where migrations cannot be re-run). */
async function ensureImportColumns(db) {
  for (const sql of [
    'ALTER TABLE card_listing_imports ADD COLUMN rows_added INTEGER DEFAULT 0',
    'ALTER TABLE card_listing_imports ADD COLUMN rows_updated INTEGER DEFAULT 0'
  ]) {
    try {
      await db.prepare(sql).run()
    } catch (_) { /* column already exists */ }
  }
}

export async function recordImport(env, fields) {
  await ensureImportColumns(env.DB)
  const res = await env.DB.prepare(`
    INSERT INTO card_listing_imports (
      sender, recipient, subject, channel, file_names,
      rows_seen, rows_upserted, rows_skipped, rows_added, rows_updated, status, errors
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    fields.sender || null,
    fields.recipient || null,
    String(fields.subject || '').slice(0, 300) || null,
    fields.channel || 'admin',
    Array.isArray(fields.file_names) ? fields.file_names.join(', ').slice(0, 500) : (fields.file_names || null),
    fields.rows_seen || 0,
    fields.rows_upserted || 0,
    fields.rows_skipped || 0,
    fields.rows_added || 0,
    fields.rows_updated || 0,
    fields.status || 'ok',
    fields.errors ? JSON.stringify(fields.errors).slice(0, 4000) : null
  ).run()
  return res.meta?.last_row_id || null
}

export async function updateImport(env, importId, fields) {
  if (!importId) return
  await ensureImportColumns(env.DB)
  await env.DB.prepare(`
    UPDATE card_listing_imports
    SET rows_seen = ?, rows_upserted = ?, rows_skipped = ?, rows_added = ?, rows_updated = ?,
        status = ?, errors = ?
    WHERE id = ?
  `).bind(
    fields.rows_seen || 0,
    fields.rows_upserted || 0,
    fields.rows_skipped || 0,
    fields.rows_added || 0,
    fields.rows_updated || 0,
    fields.status || 'ok',
    fields.errors ? JSON.stringify(fields.errors).slice(0, 4000) : null,
    importId
  ).run()
}

function publicListing(row) {
  return {
    id: row.id,
    name: row.name,
    set_code: row.set_code,
    set_name: row.set_name,
    collector_number: row.collector_number,
    foil: !!row.foil,
    rarity: row.rarity,
    condition: row.condition,
    language: row.language,
    quantity: row.quantity,
    ask_price_pence: row.ask_price_pence,
    currency: 'GBP',
    image_url: scryfallImageUrlAtSize(row.image_url, SHOP_IMAGE_SIZE) || row.image_url || null,
    notes: row.notes
  }
}

export function registerCardListingRoutes(app, { requireAdmin }) {
  // Public catalogue of cards for sale. Served at https://dicebastion.com/api/cards/for-sale
  app.get('/cards/for-sale', async (c) => {
    try {
      const q = (c.req.query('q') || '').trim().slice(0, 80)
      const set = (c.req.query('set') || '').trim().slice(0, 12)
      const foil = c.req.query('foil')
      const condition = (c.req.query('condition') || '').trim().toUpperCase().slice(0, 2)
      const minPence = Number(c.req.query('min_pence'))
      const maxPence = Number(c.req.query('max_pence'))
      const limit = Math.min(Math.max(Number(c.req.query('limit')) || 100, 1), 500)
      const offset = Math.max(Number(c.req.query('offset')) || 0, 0)

      const where = ['is_active = 1']
      const binds = []
      if (q) { where.push('name LIKE ?'); binds.push(`%${q}%`) }
      if (set) { where.push('set_code = ?'); binds.push(set.toUpperCase()) }
      if (foil === '1' || foil === '0') { where.push('foil = ?'); binds.push(Number(foil)) }
      if (condition) { where.push('condition = ?'); binds.push(condition) }
      if (Number.isFinite(minPence) && minPence > 0) { where.push('ask_price_pence >= ?'); binds.push(Math.trunc(minPence)) }
      if (Number.isFinite(maxPence) && maxPence > 0) { where.push('ask_price_pence <= ?'); binds.push(Math.trunc(maxPence)) }

      const sql = `FROM card_listings WHERE ${where.join(' AND ')}`
      const total = (await c.env.DB.prepare(`SELECT COUNT(*) AS n ${sql}`).bind(...binds).first())?.n || 0
      const { results } = await c.env.DB.prepare(
        `SELECT * ${sql} ORDER BY name ASC, id ASC LIMIT ? OFFSET ?`
      ).bind(...binds, limit, offset).all()

      const res = c.json({ total, listings: (results || []).map(publicListing) })
      res.headers.set('Cache-Control', 'public, max-age=60')
      return res
    } catch (e) {
      console.error('[cards/for-sale]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: all listings including inactive
  app.get('/admin/cards/listings', requireAdmin, async (c) => {
    try {
      const { results } = await c.env.DB.prepare(
        'SELECT * FROM card_listings ORDER BY is_active DESC, updated_at DESC LIMIT 1000'
      ).all()
      return c.json({ listings: results || [] })
    } catch (e) {
      console.error('[admin/cards/listings]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: update price / active / quantity for one listing
  app.patch('/admin/cards/listings/:id', requireAdmin, async (c) => {
    try {
      const id = Number(c.req.param('id'))
      if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'bad_id' }, 400)
      const body = await c.req.json().catch(() => ({}))

      const existing = await c.env.DB.prepare('SELECT * FROM card_listings WHERE id = ?').bind(id).first()
      if (!existing) return c.json({ error: 'not_found' }, 404)

      const sets = []
      const binds = []
      if (body.ask_price_pence !== undefined || body.ask_price !== undefined) {
        let pence = null
        if (body.ask_price_pence !== undefined && body.ask_price_pence !== null) {
          pence = Math.trunc(Number(body.ask_price_pence))
        } else if (body.ask_price != null) {
          pence = parseBuybackPounds(body.ask_price)
        }
        if (pence !== null && (!Number.isInteger(pence) || pence <= 0 || pence > LISTINGS_MAX_ASK_PENCE)) {
          return c.json({ error: 'invalid_price' }, 400)
        }
        sets.push('ask_price_pence = ?')
        binds.push(pence)
      }
      if (body.is_active !== undefined) {
        sets.push('is_active = ?')
        binds.push(body.is_active ? 1 : 0)
      }
      if (body.quantity !== undefined) {
        const q = Math.trunc(Number(body.quantity))
        if (!Number.isInteger(q) || q < 0 || q > 250) return c.json({ error: 'invalid_quantity' }, 400)
        sets.push('quantity = ?')
        binds.push(q)
      }
      if (body.notes !== undefined) {
        sets.push('notes = ?')
        binds.push(String(body.notes).slice(0, 500) || null)
      }
      if (!sets.length) return c.json({ error: 'nothing_to_update' }, 400)
      sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')")
      binds.push(id)
      await c.env.DB.prepare(`UPDATE card_listings SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run()
      const row = await c.env.DB.prepare('SELECT * FROM card_listings WHERE id = ?').bind(id).first()
      if (row) {
        // Best-effort: the listing edit stands even if the product sync fails
        // (POST /admin/cards/sync-products re-syncs later).
        await syncListingToProduct(c.env, row).catch((e) =>
          console.error('[admin/cards/listings PATCH] product sync failed:', e))
      }
      return c.json({ listing: row })
    } catch (e) {
      console.error('[admin/cards/listings PATCH]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: remove a listing entirely
  app.delete('/admin/cards/listings/:id', requireAdmin, async (c) => {
    try {
      const id = Number(c.req.param('id'))
      if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'bad_id' }, 400)
      const res = await c.env.DB.prepare('DELETE FROM card_listings WHERE id = ?').bind(id).run()
      if (!res.meta?.changes) return c.json({ error: 'not_found' }, 404)
      await archiveCardProduct(c.env, id)
      return c.json({ ok: true })
    } catch (e) {
      console.error('[admin/cards/listings DELETE]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: manual CSV import from the admin dashboard (drag-and-drop)
  app.post('/admin/cards/import', requireAdmin, async (c) => {
    try {
      const contentType = c.req.header('content-type') || ''
      let csvText
      let filename = 'import.csv'
      if (contentType.includes('application/json')) {
        const body = await c.req.json().catch(() => ({}))
        csvText = String(body.csv || '')
        filename = String(body.filename || filename).slice(0, 200)
      } else {
        csvText = await c.req.text()
      }
      if (!csvText.trim()) return c.json({ error: 'empty_csv' }, 400)

      const adminUser = c.get('adminUser') || {}
      const importId = await recordImport(c.env, {
        sender: adminUser.email || 'admin',
        recipient: 'admin_import',
        subject: filename,
        channel: 'admin',
        file_names: [filename],
        status: 'processing'
      })

      const parsed = parseListingCsv(csvText)
      if (!parsed.ok) {
        await updateImport(c.env, importId, { status: 'error', errors: [parsed.error] })
        return c.json({ error: parsed.error }, 400)
      }
      const result = await upsertListings(c.env, parsed.lines, { source: 'admin_import', importId })
      const errors = [...(parsed.errors || []), ...(result.errors || [])]
      await updateImport(c.env, importId, {
        rows_seen: parsed.lines.length,
        rows_upserted: result.upserted,
        rows_skipped: result.skipped,
        rows_added: result.added,
        rows_updated: result.updated,
        status: errors.length ? 'partial' : 'ok',
        errors
      })
      return c.json({
        ok: true,
        import_id: importId,
        rows_seen: parsed.lines.length,
        rows_upserted: result.upserted,
        rows_skipped: result.skipped,
        rows_added: result.added,
        rows_updated: result.updated,
        errors
      })
    } catch (e) {
      console.error('[admin/cards/import]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: card settings (EUR→GBP baseline rate used when pricing imports)
  app.get('/admin/cards/settings', requireAdmin, async (c) => {
    try {
      const gbp_per_eur = await getGbpPerEur(c.env.DB, c.env)
      return c.json({ gbp_per_eur })
    } catch (e) {
      console.error('[admin/cards/settings GET]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  app.put('/admin/cards/settings', requireAdmin, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}))
      const res = await setGbpPerEur(c.env.DB, body.gbp_per_eur)
      if (!res.ok) {
        return c.json({ error: 'invalid_rate', message: 'Enter a rate between 0.01 and 100.' }, 400)
      }
      return c.json({ ok: true, gbp_per_eur: res.gbp_per_eur })
    } catch (e) {
      console.error('[admin/cards/settings PUT]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Split a buyback case's store credit across its card listings by quoted value
  // and store the per-unit cost on each listing (no per-card pricing needed).
  app.post('/admin/cards/listings/allocate-buyback-cost', requireAdmin, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}))
      const factor = body.factor != null ? Number(body.factor) : null
      const result = await allocateBuybackCaseCost(c.env.DB, body.case_id, factor)
      if (result.error) return c.json(result, 400)
      return c.json({ success: true, ...result })
    } catch (e) {
      console.error('[admin/cards/allocate-buyback-cost]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: import audit log
  app.get('/admin/cards/imports', requireAdmin, async (c) => {
    try {
      const { results } = await c.env.DB.prepare(
        'SELECT * FROM card_listing_imports ORDER BY id DESC LIMIT 100'
      ).all()
      return c.json({ imports: results || [] })
    } catch (e) {
      console.error('[admin/cards/imports]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: (re)create/update the products rows linked to every listing.
  // Needed once after deploying the cards-as-products migration; imports and
  // listing edits keep the rows in sync afterwards.
  app.post('/admin/cards/sync-products', requireAdmin, async (c) => {
    try {
      await ensureCardProductSchema(c.env.DB)
      const { results } = await c.env.DB.prepare('SELECT * FROM card_listings').all()
      let synced = 0
      const errors = []
      for (const row of results || []) {
        try {
          await syncListingToProduct(c.env, row)
          synced++
        } catch (e) {
          errors.push(`${row.name}: ${String(e?.message || e).slice(0, 120)}`)
        }
      }
      return c.json({ ok: true, listings: (results || []).length, synced, errors })
    } catch (e) {
      console.error('[admin/cards/sync-products]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })
}
