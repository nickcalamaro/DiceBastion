import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, test } from 'vitest'
import {
  parseListingCsv,
  upsertListings,
  recordImport,
  updateImport,
  defaultAskPricePence,
  LISTINGS_MAX_ROWS
} from './card-listings.js'
import { handleInboundCardsEmail, inboundCardsAddress, senderAllowed } from './inbound-cards-email.js'
import { crc32, zipStore } from './zip-store.js'

const SAMPLE_CSV = [
  'Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Misprint,Altered,Signed,Condition,Language,Proxy,Purchase price currency,Added',
  'Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,1,85839,f5dd0247-f6a0-4f1d-ac27-a49a7e022e5b,4.98,false,false,false,near_mint,en,false,EUR,2026-11-22T12:55:09.503Z',
  '"Cloud, Midgar Mercenary",FIN,Final Fantasy,10,normal,mythic,1,105580,2cf7e8a3-fad7-413d-b17c-7519a9cf5fb5,22.44,false,false,false,near_mint,en,false,EUR,2026-11-22T12:55:09.504Z',
  '"Daredevil, Man Without Fear",MSH,Marvel Super Heroes,398,foil,rare,1,113330,21610bae-7e18-42fe-8cdc-dacbf7f9c07f,22.83,false,false,false,near_mint,en,false,EUR,2026-11-22T12:55:09.507Z'
].join('\r\n')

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
      source TEXT NOT NULL DEFAULT 'email_import',
      import_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS card_listing_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender TEXT, recipient TEXT, subject TEXT, channel TEXT NOT NULL DEFAULT 'email',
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
  await env.DB.prepare(`
    INSERT OR REPLACE INTO mtg_printings (scryfall_id, oracle_id, name, name_key, set_code, image_url)
    VALUES ('f5dd0247-f6a0-4f1d-ac27-a49a7e022e5b', 'o1', 'Waste Not', 'waste not', 'WOT', 'https://cards.example/waste-not.png')
  `).run()
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS card_listing_senders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 1,
      added_by TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `).run()
  await env.DB.prepare(`INSERT OR IGNORE INTO card_listing_senders (email, added_by) VALUES ('ncalamaro@gmail.com', 'seed')`).run()
  await env.DB.prepare(`INSERT OR IGNORE INTO card_listing_senders (email, added_by) VALUES ('jen@dicebastion.com', 'test')`).run()
}

function testEnv(overrides = {}) {
  return Object.assign(Object.create(null), env, {
    CARDS_INBOUND_ADDRESS: 'wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com',
    CARDS_INBOUND_ALLOWED_SENDERS: 'jen@dicebastion.com',
    ...overrides
  })
}

function buildRawMime({ csv, filename = 'dice bastion.csv' } = {}) {
  const boundary = '----testboundary123'
  const b64 = Buffer.from(csv, 'utf8').toString('base64')
  return [
    `From: Jen <jen@dicebastion.com>`,
    `To: wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com`,
    `Subject: cards for sale`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/plain; charset=utf-8`,
    ``,
    `see attached`,
    `--${boundary}`,
    `Content-Type: text/csv; name="${filename}"`,
    `Content-Disposition: attachment; filename="${filename}"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    b64,
    `--${boundary}--`,
    ``
  ].join('\r\n')
}

function fakeMessage({ to, from, raw, subject = 'cards for sale' }) {
  const state = { rejected: null }
  const message = {
    to,
    from,
    headers: new Headers({ subject }),
    raw: new Response(new TextEncoder().encode(raw)).body,
    setReject: (reason) => { state.rejected = reason }
  }
  return { message, state }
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
  test('inserts rows with image lookup and re-import updates without clobbering locked price', async () => {
    const parsed = parseListingCsv(SAMPLE_CSV)
    const first = await upsertListings(env, parsed.lines, { source: 'email_import', importId: 1 })
    expect(first.upserted).toBe(3)
    expect(first.skipped).toBe(0)

    const row = await env.DB.prepare('SELECT * FROM card_listings WHERE dedupe_key = ?').bind('mb:85839').first()
    expect(row.name).toBe('Waste Not')
    expect(row.image_url).toBe('https://cards.example/waste-not.png')
    expect(row.ask_price_pence).toBe(Math.round(4.98 * 0.85 * 100))
    expect(row.is_active).toBe(1)

    // lock the price manually, then re-import with a new quantity
    await env.DB.prepare('UPDATE card_listings SET ask_price_pence = 9999, ask_price_locked = 1 WHERE dedupe_key = ?').bind('mb:85839').run()
    const updatedCsv = SAMPLE_CSV.replace('Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,1,', 'Waste Not,WOT,Wilds of Eldraine: Enchanting Tales,38,normal,rare,5,')
    const second = await upsertListings(env, parseListingCsv(updatedCsv).lines, { source: 'email_import', importId: 2 })
    expect(second.upserted).toBe(3)
    const after = await env.DB.prepare('SELECT * FROM card_listings WHERE dedupe_key = ?').bind('mb:85839').first()
    expect(after.quantity).toBe(5)
    expect(after.ask_price_pence).toBe(9999)
    expect(after.import_id).toBe(2)
  })
})

describe('handleInboundCardsEmail', () => {
  test('rejects mail to an unknown recipient', async () => {
    const { message, state } = fakeMessage({
      to: 'someone-else@in.dicebastion.com',
      from: 'jen@dicebastion.com',
      raw: buildRawMime({ csv: SAMPLE_CSV })
    })
    await handleInboundCardsEmail(message, testEnv(), {})
    expect(state.rejected).toBeTruthy()
  })

  test('rejects senders not on the allowlist', async () => {
    const { message, state } = fakeMessage({
      to: 'wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com',
      from: 'attacker@example.com',
      raw: buildRawMime({ csv: SAMPLE_CSV })
    })
    await handleInboundCardsEmail(message, testEnv(), {})
    expect(state.rejected).toBe('Sender not allowed')
  })

  test('rejects when no inbox address is configured', async () => {
    const { message, state } = fakeMessage({
      to: 'wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com',
      from: 'jen@dicebastion.com',
      raw: buildRawMime({ csv: SAMPLE_CSV })
    })
    await handleInboundCardsEmail(message, testEnv({ CARDS_INBOUND_ADDRESS: '' }), {})
    expect(state.rejected).toBeTruthy()
  })

  test('imports CSV attachments and writes an audit row', async () => {
    const { message, state } = fakeMessage({
      to: 'wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com',
      from: 'jen@dicebastion.com',
      raw: buildRawMime({ csv: 'Name,Set code,Quantity,ManaBox ID,Scryfall ID,Purchase price,Condition,Language,Purchase price currency\nSmaug the Magnificent,HOB,1,112925,6a5d8fad-2ffd-4645-8c49-907999b6cecf,21.13,NM,EN,EUR' })
    })
    await handleInboundCardsEmail(message, testEnv(), {})
    expect(state.rejected).toBeNull()
    const smaug = await env.DB.prepare(`SELECT * FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()
    expect(smaug).toBeTruthy()
    expect(smaug.source).toBe('email_import')
    expect(smaug.ask_price_pence).toBe(Math.round(21.13 * 0.85 * 100))
    const audit = await env.DB.prepare(`SELECT * FROM card_listing_imports WHERE sender = 'jen@dicebastion.com' ORDER BY id DESC LIMIT 1`).first()
    expect(audit.channel).toBe('email')
    expect(audit.status).toBe('ok')
    expect(audit.rows_upserted).toBe(1)
    expect(audit.file_names).toContain('dice bastion.csv')
  })

  test('replies with an error when there is no CSV attachment', async () => {
    const { message, state } = fakeMessage({
      to: 'wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com',
      from: 'jen@dicebastion.com',
      raw: buildRawMime({ csv: '' }).replace(/--.*--\r\n$/s, '')
    })
    await handleInboundCardsEmail(message, testEnv(), {})
    expect(state.rejected).toBeNull()
    const audit = await env.DB.prepare(`SELECT * FROM card_listing_imports WHERE sender = 'jen@dicebastion.com' ORDER BY id DESC LIMIT 1`).first()
    expect(audit.status).toBe('error')
    expect(audit.errors).toContain('no_csv')
  })
})

describe('card listing routes', () => {
  test('GET /cards/for-sale is public and filterable', async () => {
    await upsertListings(env, parseListingCsv(SAMPLE_CSV).lines, { source: 'email_import' })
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
    const res = await SELF.fetch('http://localhost/admin/cards/listings')
    expect(res.status).toBe(401)
  })
})

describe('recordImport/updateImport', () => {
  test('writes and updates an audit row', async () => {
    const id = await recordImport(env, { sender: 'a@b.c', channel: 'email', status: 'processing' })
    expect(id).toBeTruthy()
    await updateImport(env, id, { rows_seen: 2, rows_upserted: 2, status: 'ok' })
    const row = await env.DB.prepare('SELECT * FROM card_listing_imports WHERE id = ?').bind(id).first()
    expect(row.rows_upserted).toBe(2)
    expect(row.status).toBe('ok')
  })
})

describe('inboundCardsAddress', () => {
  test('normalizes to lowercase trimmed', () => {
    expect(inboundCardsAddress({ CARDS_INBOUND_ADDRESS: '  Foo@Bar.COM ' })).toBe('foo@bar.com')
  })
})

describe('senderAllowed (DB whitelist)', () => {
  test('allows whitelisted senders, denies others, case-insensitive', async () => {
    expect(await senderAllowed(env, 'ncalamaro@gmail.com')).toBe(true)
    expect(await senderAllowed(env, 'NCALAMARO@GMAIL.COM')).toBe(true)
    expect(await senderAllowed(env, 'jen@dicebastion.com')).toBe(true)
    expect(await senderAllowed(env, 'attacker@example.com')).toBe(false)
    expect(await senderAllowed(env, '')).toBe(false)
  })

  test('bare-domain rows match any local part', async () => {
    await env.DB.prepare(`INSERT OR IGNORE INTO card_listing_senders (email) VALUES ('@testdomain.org')`).run()
    expect(await senderAllowed(env, 'anyone@testdomain.org')).toBe(true)
    expect(await senderAllowed(env, 'anyone@other.org')).toBe(false)
    await env.DB.prepare(`DELETE FROM card_listing_senders WHERE email = '@testdomain.org'`).run()
  })
})

describe('admin sender whitelist endpoints', () => {
  const auth = { 'Content-Type': 'application/json', 'X-Admin-Key': 'test-admin-key' }

  test('reject without admin key', async () => {
    expect((await SELF.fetch('https://localhost/admin/cards/senders')).status).toBe(401)
    // sanity: with the admin key the endpoint works
    const ok = await SELF.fetch('https://localhost/admin/cards/senders', { method: 'POST', headers: auth, body: '{"email":"x@y.z"}' })
    expect(ok.status).toBe(201)
  })

  test('list, add, delete a sender', async () => {
    const list = await SELF.fetch('https://localhost/admin/cards/senders', { headers: auth })
    const before = (await list.json()).senders
    expect(before.some(s => s.email === 'ncalamaro@gmail.com')).toBe(true)

    const add = await SELF.fetch('https://localhost/admin/cards/senders', {
      method: 'POST', headers: auth, body: JSON.stringify({ email: 'New@Example.com' })
    })
    expect(add.status).toBe(201)
    expect((await add.json()).sender.email).toBe('new@example.com')
    expect(await senderAllowed(env, 'new@example.com')).toBe(true)

    const bad = await SELF.fetch('https://localhost/admin/cards/senders', {
      method: 'POST', headers: auth, body: JSON.stringify({ email: 'not-an-email' })
    })
    expect(bad.status).toBe(400)

    const list2 = await (await SELF.fetch('https://localhost/admin/cards/senders', { headers: auth })).json()
    const row = list2.senders.find(s => s.email === 'new@example.com')
    const del = await SELF.fetch(`https://localhost/admin/cards/senders/${row.id}`, { method: 'DELETE', headers: auth })
    expect(del.status).toBe(200)
    expect(await senderAllowed(env, 'new@example.com')).toBe(false)
  })
})

describe('MailerSend inbound webhook POST /inbound/cards/:secret', () => {
  const SECRET = 'whsec-test-secret'
  const csv = 'Name,Set code,Quantity,ManaBox ID,Purchase price,Condition,Language,Purchase price currency\r\nSmaug the Magnificent,HOB,1,112925,21.13,NM,EN,EUR'

  function payload(overrides = {}) {
    return {
      type: 'inbound.message',
      data: {
        object: 'message',
        from: { email: 'jen@dicebastion.com' },
        recipients: { to: { data: [{ email: 'wouiy5y2u35ygn23857hnt2378n2378@in.dicebastion.com' }] } },
        subject: 'cards for sale',
        attachments: [{ name: 'dice bastion.csv', type: 'text/csv', content: Buffer.from(csv, 'utf8').toString('base64') }],
        ...overrides
      }
    }
  }

  const FWD_SECRET = 'fwd-test-secret'
  const TEST_PING_SECRET = 'test_Am3L1GuOIc4blLUuHqAPxxwkZaJyEk8G'

  async function sign(rawBody, secret) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody))
    return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, '0')).join('')
  }

  async function post(secret, body, opts = {}) {
    const raw = JSON.stringify(body)
    const headers = { 'Content-Type': 'application/json' }
    if (opts.signWith !== null) headers['Signature'] = await sign(raw, opts.signWith || FWD_SECRET)
    if (opts.rawSignature) headers['Signature'] = opts.rawSignature
    return SELF.fetch(`https://localhost/inbound/cards/${secret}`, { method: 'POST', headers, body: raw })
  }

  test('rejects a wrong secret', async () => {
    const res = await post('wrong-secret', payload())
    expect(res.status).toBe(401)
  })

  test('answers the MailerSend webhook.test ping with 2xx (required to save the route)', async () => {
    const ping = { type: 'webhook.test', message: 'This is a ping test message', created_at: '2026-01-01T00:00:00Z' }
    // ping signed with the route's forward secret
    expect((await post(SECRET, ping)).status).toBe(200)
    // ping signed with MailerSend's fixed test secret
    expect((await post(SECRET, ping, { signWith: TEST_PING_SECRET })).status).toBe(200)
    expect((await (await post(SECRET, ping)).json()).ok).toBe(true)
  })

  test('rejects a bad or missing Signature header when the forward secret is set', async () => {
    const body = payload()
    expect((await post(SECRET, body, { rawSignature: 'deadbeef' })).status).toBe(401)
    expect((await post(SECRET, body, { signWith: null })).status).toBe(401)
    // wrong secret path still 401s before signature check
    expect((await post('wrong-secret', body)).status).toBe(401)
  })

  test('imports attachments from a MailerSend payload and audits the import', async () => {
    const res = await post(SECRET, payload())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
    const row = await env.DB.prepare(`SELECT * FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()
    expect(row).toBeTruthy()
    expect(row.source).toBe('email_import')
    const audit = await env.DB.prepare(`SELECT * FROM card_listing_imports WHERE channel = 'webhook' ORDER BY id DESC LIMIT 1`).first()
    expect(audit.status).toBe('ok')
    expect(audit.sender).toBe('jen@dicebastion.com')
    expect(audit.file_names).toContain('dice bastion.csv')
  })

  test('rejects senders not on the allowlist', async () => {
    const res = await post(SECRET, payload({ from: { email: 'attacker@example.com' } }))
    expect(res.status).toBe(403)
  })

  test('reports no_csv for payloads without a CSV', async () => {
    const res = await post(SECRET, payload({ attachments: [], text: 'just a note' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(false)
    expect(body.error).toBe('no_csv')
  })

  test('imports a CSV pasted into the plain-text body (no attachments — the include_attachments=false path)', async () => {
    const res = await post(SECRET, payload({ attachments: [], text: csv }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
    expect(await env.DB.prepare(`SELECT id FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()).toBeTruthy()
    const audit = await env.DB.prepare(`SELECT file_names FROM card_listing_imports WHERE channel = 'webhook' ORDER BY id DESC LIMIT 1`).first()
    expect(audit.file_names).toContain('message-body.csv')
  })

  test('accepts a multipart/form-data POST (Mailgun/SendGrid style) with a text/comma-separated-values file part and no Signature header', async () => {
    const fd = new FormData()
    fd.append('recipient', 'cards@inbound.dicebastion.com')
    fd.append('sender', 'jen@dicebastion.com')
    fd.append('from', 'Jen <jen@dicebastion.com>')
    fd.append('subject', 'cards for sale')
    fd.append('attachment-1', new Blob([csv], { type: 'text/comma-separated-values' }), 'manabox export.csv')
    const res = await SELF.fetch(`https://localhost/inbound/cards/${SECRET}`, { method: 'POST', body: fd })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
    expect(await env.DB.prepare(`SELECT id FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()).toBeTruthy()
  })

  test('accepts a multipart POST carrying only the raw MIME (raw field), parsing the attachment out of it', async () => {
    const raw = [
      'From: Jen <jen@dicebastion.com>',
      'To: cards@inbound.dicebastion.com',
      'Subject: cards',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="BB"',
      '',
      '--BB',
      'Content-Type: text/plain; charset="utf-8"',
      '',
      'see attached',
      '--BB',
      'Content-Type: text/comma-separated-values; name="export.csv"',
      'Content-Disposition: attachment; filename="export.csv"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(csv, 'utf8').toString('base64'),
      '--BB--'
    ].join('\r\n')
    const fd = new FormData()
    fd.append('recipient', 'cards@inbound.dicebastion.com')
    fd.append('from', 'jen@dicebastion.com')
    fd.append('subject', 'cards')
    fd.append('raw', raw)
    const res = await SELF.fetch(`https://localhost/inbound/cards/${SECRET}`, { method: 'POST', body: fd })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
  })

  test('multipart POSTs still require the URL secret and the sender whitelist', async () => {
    const fd = new FormData()
    fd.append('from', 'attacker@example.com')
    fd.append('attachment-1', new Blob([csv], { type: 'text/csv' }), 'x.csv')
    expect((await SELF.fetch(`https://localhost/inbound/cards/wrong-secret`, { method: 'POST', body: fd })).status).toBe(401)
    expect((await SELF.fetch(`https://localhost/inbound/cards/${SECRET}`, { method: 'POST', body: fd })).status).toBe(403)
  })

  test('multipart POSTs with Mailgun timestamp/token/signature are verified when a signing key is set', async () => {
    const ts = '1700000000'
    const token = 'tok123'
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('mg-test-key'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const sig = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ts + token))), b => b.toString(16).padStart(2, '0')).join('')

    const good = new FormData()
    good.append('recipient', 'cards@inbound.dicebastion.com')
    good.append('from', 'jen@dicebastion.com')
    good.append('timestamp', ts)
    good.append('token', token)
    good.append('signature', sig)
    good.append('attachment-1', new Blob([csv], { type: 'text/csv' }), 'x.csv')
    const res = await SELF.fetch(`https://localhost/inbound/cards/${SECRET}`, { method: 'POST', body: good })
    expect(res.status).toBe(200)
    expect((await res.json()).rows_upserted).toBe(1)

    const bad = new FormData()
    bad.append('recipient', 'cards@inbound.dicebastion.com')
    bad.append('from', 'jen@dicebastion.com')
    bad.append('timestamp', ts)
    bad.append('token', token)
    bad.append('signature', 'deadbeef')
    bad.append('attachment-1', new Blob([csv], { type: 'text/csv' }), 'x.csv')
    expect((await SELF.fetch(`https://localhost/inbound/cards/${SECRET}`, { method: 'POST', body: bad })).status).toBe(401)
  })

  test('imports a CSV from data.raw when the attachments array is empty (include_attachments=false)', async () => {
    const raw = [
      'From: Jen <jen@dicebastion.com>',
      'To: cards@inbound.dicebastion.com',
      'Subject: cards',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="BB"',
      '',
      '--BB',
      'Content-Type: text/plain; charset="utf-8"',
      '',
      'see attached',
      '--BB',
      'Content-Type: text/comma-separated-values; name="export.csv"',
      'Content-Disposition: attachment; filename="export.csv"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(csv, 'utf8').toString('base64'),
      '--BB--'
    ].join('\r\n')
    const res = await post(SECRET, payload({ attachments: [], raw }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
    expect(await env.DB.prepare(`SELECT id FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()).toBeTruthy()
  })

  test('imports a CSV sniffed from a mislabelled attachment (text/plain .txt)', async () => {
    const res = await post(SECRET, payload({
      attachments: [{ name: 'manabox-export.txt', type: 'text/plain', content: Buffer.from(csv, 'utf8').toString('base64') }]
    }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
    expect(await env.DB.prepare(`SELECT id FROM card_listings WHERE name = 'Smaug the Magnificent'`).first()).toBeTruthy()
  })

  test('imports a CSV from a text/comma-separated-values attachment with a non-csv name', async () => {
    const res = await post(SECRET, payload({
      attachments: [{ name: 'export.dat', type: 'text/comma-separated-values', content: Buffer.from(csv, 'utf8').toString('base64') }]
    }))
    expect((await res.json()).rows_upserted).toBe(1)
  })

  test('imports a CSV from a stored zip attachment', async () => {
    const zip = zipStore([{ name: 'manabox.csv', data: new TextEncoder().encode(csv) }])
    const res = await post(SECRET, payload({
      attachments: [{ name: 'manabox.zip', type: 'application/zip', content: Buffer.from(zip).toString('base64') }]
    }))
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.rows_upserted).toBe(1)
    const audit = await env.DB.prepare(`SELECT file_names FROM card_listing_imports WHERE channel = 'webhook' ORDER BY id DESC LIMIT 1`).first()
    expect(audit.file_names).toContain('manabox.csv')
  })

  test('imports a CSV from a deflated zip attachment', async () => {
    const data = new TextEncoder().encode(csv)
    const cs = new CompressionStream('deflate-raw')
    const deflated = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(cs)).arrayBuffer())
    const name = new TextEncoder().encode('cards.csv')
    const local = new Uint8Array(30 + name.length + deflated.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(8, 8, true) // deflate
    lv.setUint32(14, crc32(data), true)
    lv.setUint32(18, deflated.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(deflated, 30 + name.length)
    const res = await post(SECRET, payload({
      attachments: [{ name: 'cards.zip', type: 'application/zip', content: Buffer.from(local).toString('base64') }]
    }))
    expect((await res.json()).rows_upserted).toBe(1)
  })
})
