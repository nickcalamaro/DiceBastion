/**
 * Cards listed for sale on the shop ("Singles" page).
 *
 * Listings are imported from ManaBox CSV exports, either through the smart
 * mailbox (email handler in inbound-cards-email.js) or the admin import
 * endpoint registered here. Imports add/update rows; they never deactivate
 * rows that are missing from a CSV (staff deactivate via the admin API).
 *
 * Prices: ask_price_pence is integer pence GBP. On import it defaults to the
 * purchase price converted to GBP (CARD_LISTINGS_GBP_PER_EUR for EUR files,
 * plus CARD_LISTINGS_MARKUP_PERCENT). Once staff edit a price manually the row
 * is ask_price_locked and later imports keep the manual price.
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

export const LISTINGS_MAX_ROWS = 400
export const LISTINGS_MAX_CHARS = 1_000_000
export const LISTINGS_MAX_FILES = 10
const LISTINGS_MAX_ASK_PENCE = 10_000_000 // £100k ceiling for a single card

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
    const purchaseCurrency = (csvCell(row, map, 'purchase price currency') || 'GBP').toUpperCase().slice(0, 8)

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
export function defaultAskPricePence(line, env) {
  if (line.purchase_major == null || line.purchase_major <= 0) return null
  const currency = String(line.purchase_currency || 'GBP').toUpperCase()
  let fx
  if (currency === 'GBP') fx = 1
  else if (currency === 'EUR') fx = Number(env?.CARD_LISTINGS_GBP_PER_EUR) || DEFAULT_POUNDS_PER_EURO
  else return null
  let markup = Number(env?.CARD_LISTINGS_MARKUP_PERCENT)
  if (!Number.isFinite(markup) || markup < 0) markup = 0
  if (markup > 500) markup = 500
  const pence = Math.round(line.purchase_major * fx * (1 + markup / 100) * 100)
  if (!Number.isFinite(pence) || pence <= 0) return null
  return Math.min(pence, LISTINGS_MAX_ASK_PENCE)
}

async function imageForScryfallId(env, scryfallId) {
  if (!scryfallId) return null
  try {
    const row = await env.DB.prepare(
      'SELECT image_url FROM mtg_printings WHERE scryfall_id = ? LIMIT 1'
    ).bind(scryfallId).first()
    return row?.image_url || null
  } catch (_) {
    return null // catalog not synced yet
  }
}

/**
 * Insert or update listing rows. Returns per-import counts and errors.
 */
export async function upsertListings(env, lines, { source = 'email_import', importId = null } = {}) {
  let upserted = 0
  let skipped = 0
  const errors = []
  for (const line of lines) {
    try {
      const imageUrl = await imageForScryfallId(env, line.scryfall_id)
      const ask = defaultAskPricePence(line, env)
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
          ask_price_pence = CASE WHEN card_listings.ask_price_locked = 1
            THEN card_listings.ask_price_pence ELSE excluded.ask_price_pence END,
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
    } catch (e) {
      skipped++
      errors.push(`${line.name}: ${String(e?.message || e).slice(0, 120)}`)
    }
  }
  return { upserted, skipped, errors }
}

/**
 * Shared import pipeline used by both the email handler and the MailerSend
 * inbound webhook: parse each CSV part and upsert the rows.
 * parts: [{ filename, text }]; meta: { sender, recipient, subject, channel }
 */
export async function importCsvParts(env, parts, meta) {
  if (!parts.length) {
    const importId = await recordImport(env, {
      sender: meta.sender, recipient: meta.recipient, subject: meta.subject,
      channel: meta.channel || 'email', file_names: [], status: 'error', errors: ['no_csv']
    }).catch(() => null)
    return { importId, rowsSeen: 0, rowsUpserted: 0, rowsSkipped: 0, errors: ['no_csv'], status: 'error' }
  }
  const importId = await recordImport(env, {
    sender: meta.sender,
    recipient: meta.recipient,
    subject: meta.subject,
    channel: meta.channel || 'email',
    file_names: parts.map(p => p.filename),
    status: 'processing'
  }).catch(() => null)

  let rowsSeen = 0
  let rowsUpserted = 0
  let rowsSkipped = 0
  const errors = []

  for (const part of parts.slice(0, LISTINGS_MAX_FILES)) {
    if (part.text.length > LISTINGS_MAX_CHARS) {
      rowsSkipped++
      errors.push(`${part.filename}: csv_too_large`)
      continue
    }
    const result = parseListingCsv(part.text)
    if (!result.ok) {
      rowsSkipped++
      errors.push(`${part.filename}: ${result.error}`)
      continue
    }
    rowsSeen += result.lines.length
    errors.push(...(result.errors || []).map(e => `${part.filename}: ${e}`))
    const upserted = await upsertListings(env, result.lines, { source: meta.source || 'email_import', importId })
    rowsUpserted += upserted.upserted
    rowsSkipped += upserted.skipped
    errors.push(...(upserted.errors || []))
  }

  const status = errors.length ? (rowsUpserted ? 'partial' : 'error') : 'ok'
  if (importId) {
    await updateImport(env, importId, { rows_seen: rowsSeen, rows_upserted: rowsUpserted, rows_skipped: rowsSkipped, status, errors }).catch(() => null)
  }
  return { importId, rowsSeen, rowsUpserted, rowsSkipped, errors, status }
}

export async function recordImport(env, fields) {
  const res = await env.DB.prepare(`
    INSERT INTO card_listing_imports (
      sender, recipient, subject, channel, file_names,
      rows_seen, rows_upserted, rows_skipped, status, errors
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    fields.sender || null,
    fields.recipient || null,
    String(fields.subject || '').slice(0, 300) || null,
    fields.channel || 'email',
    Array.isArray(fields.file_names) ? fields.file_names.join(', ').slice(0, 500) : (fields.file_names || null),
    fields.rows_seen || 0,
    fields.rows_upserted || 0,
    fields.rows_skipped || 0,
    fields.status || 'ok',
    fields.errors ? JSON.stringify(fields.errors).slice(0, 4000) : null
  ).run()
  return res.meta?.last_row_id || null
}

export async function updateImport(env, importId, fields) {
  if (!importId) return
  await env.DB.prepare(`
    UPDATE card_listing_imports
    SET rows_seen = ?, rows_upserted = ?, rows_skipped = ?, status = ?, errors = ?
    WHERE id = ?
  `).bind(
    fields.rows_seen || 0,
    fields.rows_upserted || 0,
    fields.rows_skipped || 0,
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
    image_url: row.image_url,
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
        sets.push('ask_price_pence = ?', 'ask_price_locked = 1')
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
      return c.json({ ok: true })
    } catch (e) {
      console.error('[admin/cards/listings DELETE]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: manual CSV import (same pipeline as the smart mailbox)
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
        status: errors.length ? 'partial' : 'ok',
        errors
      })
      return c.json({
        ok: true,
        import_id: importId,
        rows_seen: parsed.lines.length,
        rows_upserted: result.upserted,
        rows_skipped: result.skipped,
        errors
      })
    } catch (e) {
      console.error('[admin/cards/import]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  // Admin: sender whitelist for the smart mailbox (never exposed publicly).
  // Rows may be full addresses or bare domains (@ optional).
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  const DOMAIN_RE = /^@?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i

  app.get('/admin/cards/senders', requireAdmin, async (c) => {
    try {
      const { results } = await c.env.DB.prepare(
        'SELECT id, email, is_active, added_by, created_at FROM card_listing_senders ORDER BY id ASC'
      ).all()
      return c.json({ senders: results || [] })
    } catch (e) {
      console.error('[admin/cards/senders]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  app.post('/admin/cards/senders', requireAdmin, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}))
      const email = String(body.email || '').trim().toLowerCase().replace(/^@/, '@')
      if ((!EMAIL_RE.test(email) && !DOMAIN_RE.test(email)) || email.length > 254) {
        return c.json({ error: 'invalid_email' }, 400)
      }
      const adminUser = c.get('adminUser') || {}
      await c.env.DB.prepare(`
        INSERT INTO card_listing_senders (email, added_by) VALUES (?, ?)
        ON CONFLICT(email) DO UPDATE SET is_active = 1
      `).bind(email, adminUser.email || 'admin').run()
      const row = await c.env.DB.prepare('SELECT * FROM card_listing_senders WHERE email = ?').bind(email).first()
      return c.json({ sender: row }, 201)
    } catch (e) {
      console.error('[admin/cards/senders POST]', e)
      return c.json({ error: 'internal_error' }, 500)
    }
  })

  app.delete('/admin/cards/senders/:id', requireAdmin, async (c) => {
    try {
      const id = Number(c.req.param('id'))
      if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'bad_id' }, 400)
      const res = await c.env.DB.prepare('DELETE FROM card_listing_senders WHERE id = ?').bind(id).run()
      if (!res.meta?.changes) return c.json({ error: 'not_found' }, 404)
      return c.json({ ok: true })
    } catch (e) {
      console.error('[admin/cards/senders DELETE]', e)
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
}
