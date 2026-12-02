/**
 * Smart mailbox for card listings.
 *
 * Cloudflare Email Routing sends mail for the secret address
 * (env CARDS_INBOUND_ADDRESS, e.g. wouiy...@in.dicebastion.com) to this
 * worker's email() handler. The unguessable recipient address is the
 * capability; CARDS_INBOUND_ALLOWED_SENDERS optionally restricts which sender
 * addresses may post. CSV attachments (ManaBox export) are parsed and
 * upserted into card_listings, and the sender gets a confirmation email.
 */

import PostalMime from 'postal-mime'
import {
  parseListingCsv,
  upsertListings,
  recordImport,
  updateImport,
  LISTINGS_MAX_CHARS
} from './card-listings.js'

const MAX_RAW_BYTES = 5_000_000
const MAX_FILES = 10

export function inboundCardsAddress(env) {
  return String(env.CARDS_INBOUND_ADDRESS || '').trim().toLowerCase()
}

export function inboundAllowedSenders(env) {
  return String(env.CARDS_INBOUND_ALLOWED_SENDERS || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
}

/** Minimal MailerSend send for replies/notifications (skips without API key). */
async function sendMail(env, { to, subject, text, emailType = 'card_listing_import' }) {
  if (!env.MAILERSEND_API_KEY || !to) return { skipped: true }
  try {
    const res = await fetch('https://api.mailersend.com/v1/email', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.MAILERSEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: { email: env.MAILERSEND_FROM_EMAIL || 'noreply@dicebastion.com', name: env.MAILERSEND_FROM_NAME || 'Dice Bastion' },
        to: [{ email: to }],
        subject,
        text,
        html: `<pre style="font-family:inherit;white-space:pre-wrap">${String(text).replace(/[<>&]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[ch]))}</pre>`
      })
    })
    await res.text()
    if (!res.ok) console.error('[inbound-cards] MailerSend reply failed:', res.status)
    try {
      await env.DB.prepare(`
        INSERT INTO email_history (email_type, recipient_email, subject, template_used, status, created_at)
        VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      `).bind(emailType, to, subject.slice(0, 300), emailType, res.ok ? 'sent' : 'failed').run()
    } catch (_) { /* email_history may not exist in tests */ }
    return { success: res.ok }
  } catch (e) {
    console.error('[inbound-cards] reply email error:', e)
    return { success: false }
  }
}

function extractCsvParts(parsed) {
  const parts = []
  for (const att of parsed.attachments || []) {
    const name = String(att.filename || '')
    const type = String(att.mimeType || att.contentType || '')
    if (/\.csv$/i.test(name) || type.includes('csv')) {
      parts.push({ filename: name || 'attachment.csv', text: new TextDecoder().decode(att.content) })
    }
  }
  // Fallback: the plain-text body itself is a CSV (starts with a header row)
  if (!parts.length && parsed.text && /^\s*name\s*,/i.test(parsed.text)) {
    parts.push({ filename: 'message-body.csv', text: parsed.text })
  }
  return parts
}

/**
 * Email Worker handler. Returns nothing; rejections bounce via setReject.
 */
export async function handleInboundCardsEmail(message, env, ctx) {
  const expected = inboundCardsAddress(env)
  const to = String(message.to || '').trim().toLowerCase()
  const from = String(message.from || '').trim().toLowerCase()

  if (!expected) {
    message.setReject('Cards inbox is not configured')
    return
  }
  if (to !== expected) {
    message.setReject('Unknown recipient')
    return
  }
  const allowed = inboundAllowedSenders(env)
  if (allowed.length && !allowed.includes(from)) {
    message.setReject('Sender not allowed')
    return
  }

  const subject = message.headers.get('subject') || ''

  let raw
  try {
    raw = await new Response(message.raw).arrayBuffer()
  } catch (e) {
    console.error('[inbound-cards] failed to read raw message:', e)
    message.setReject('Could not read message')
    return
  }

  const fail = async (code, errors) => {
    await recordImport(env, {
      sender: from, recipient: to, subject, channel: 'email',
      file_names: [], status: 'error', errors: [code, ...errors]
    }).catch(() => null)
    await sendMail(env, {
      to: from,
      subject: `Dice Bastion card import failed: ${subject}`.slice(0, 200),
      text: `Your card list could not be imported.\n\n${[code, ...errors].join('\n')}\n\nSend a ManaBox CSV export (one .csv attachment) to ${expected}.`
    })
  }

  if (raw.byteLength > MAX_RAW_BYTES) {
    await fail('too_large', ['Message too large (max 5 MB).'])
    return
  }

  let parsed
  try {
    parsed = await new PostalMime().parse(new Uint8Array(raw))
  } catch (e) {
    console.error('[inbound-cards] MIME parse failed:', e)
    await fail('bad_message', ['Message could not be parsed.'])
    return
  }

  const parts = extractCsvParts(parsed).slice(0, MAX_FILES)
  if (!parts.length) {
    await fail('no_csv', ['No CSV attachment found. Attach a ManaBox export (.csv).'])
    return
  }

  const importId = await recordImport(env, {
    sender: from, recipient: to, subject, channel: 'email',
    file_names: parts.map(p => p.filename), status: 'processing'
  }).catch(() => null)

  let rowsSeen = 0
  let rowsUpserted = 0
  let rowsSkipped = 0
  const errors = []

  for (const part of parts) {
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
    const upserted = await upsertListings(env, result.lines, { source: 'email_import', importId })
    rowsUpserted += upserted.upserted
    rowsSkipped += upserted.skipped
    errors.push(...(upserted.errors || []))
  }

  const status = errors.length ? (rowsUpserted ? 'partial' : 'error') : 'ok'
  if (importId) {
    await updateImport(env, importId, { rows_seen: rowsSeen, rows_upserted: rowsUpserted, rows_skipped: rowsSkipped, status, errors }).catch(() => null)
  }

  const summary =
    `Card import ${status === 'ok' ? 'complete' : status}: ` +
    `${rowsUpserted} listing(s) added/updated, ${rowsSkipped} skipped` +
    (errors.length ? `\n\nNotes:\n${errors.slice(0, 20).join('\n')}` : '') +
    `\n\nListed cards appear on https://shop.dicebastion.com/cards/`

  await sendMail(env, { to: from, subject: `Dice Bastion card import: ${status}`.slice(0, 200), text: summary })

  const staff = String(env.BUYBACK_NOTIFY_EMAIL || env.SUPPORT_CONTACT_EMAIL || '').trim().toLowerCase()
  if (staff && staff !== from) {
    await sendMail(env, {
      to: staff,
      subject: `[cards-in] import from ${from}: ${status}`.slice(0, 200),
      text: summary
    })
  }
}
