/**
 * Smart mailbox for card listings (Cloudflare Email Workers ingress).
 *
 * Cloudflare Email Routing sends mail for the secret address
 * (env CARDS_INBOUND_ADDRESS, e.g. wouiy...@in.dicebastion.com) to this
 * worker's email() handler. The unguessable recipient address is the
 * capability; CARDS_INBOUND_ALLOWED_SENDERS optionally restricts which sender
 * addresses may post. CSV attachments (ManaBox export) are parsed and
 * upserted into card_listings, and the sender gets a confirmation email.
 *
 * NOTE: if Cloudflare zone-level Email Routing cannot be enabled (apex MX is
 * Zoho), the same pipeline is exposed as a MailerSend inbound webhook in
 * inbound-cards-webhook.js — see docs/smart-mailbox-cards.md.
 */

import PostalMime from 'postal-mime'
import { importCsvParts } from './card-listings.js'

const MAX_RAW_BYTES = 5_000_000

export function inboundCardsAddress(env) {
  return String(env.CARDS_INBOUND_ADDRESS || '').trim().toLowerCase()
}

export function inboundAllowedSenders(env) {
  return String(env.CARDS_INBOUND_ALLOWED_SENDERS || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
}

/**
 * Sender gate for the smart mailbox. Source of truth is the
 * card_listing_senders table (managed via admin endpoints): if it has any
 * active rows, only those senders are allowed. Otherwise fall back to the
 * CARDS_INBOUND_ALLOWED_SENDERS env var. With neither configured, fail closed.
 */
export async function senderAllowed(env, from) {
  const email = String(from || '').trim().toLowerCase()
  if (!email) return false
  try {
    const { results } = await env.DB.prepare(
      'SELECT email FROM card_listing_senders WHERE is_active = 1'
    ).all()
    if (results && results.length) {
      // Rows may be full addresses (ncalamaro@gmail.com) or bare domains
      // (gmail.com / @gmail.com); a bare domain matches any local part.
      return results.some(r => {
        const a = String(r.email || '').trim().toLowerCase().replace(/^@/, '')
        if (!a) return false
        return email === a || (!a.includes('@') && email.endsWith('@' + a))
      })
    }
  } catch (_) { /* table not migrated yet — fall through to env var */ }
  const allowed = inboundAllowedSenders(env)
  if (allowed.length) {
    return allowed.some(a => {
      const b = a.replace(/^@/, '')
      return email === b || (!b.includes('@') && email.endsWith('@' + b))
    })
  }
  return false
}

/** Minimal MailerSend send for replies/notifications (skips without API key). */
export async function sendMail(env, { to, subject, text, emailType = 'card_listing_import' }) {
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

/** ManaBox CSV exports start with a "Name," header row — used to sniff CSVs
 *  whose filename/MIME type the mail client got wrong (Gmail sends .csv as
 *  text/comma-separated-values, some clients as application/octet-stream). */
export function looksLikeCsv(text) {
  return /^\s*name\s*,/i.test(String(text || ''))
}

export function base64ToBytes(value) {
  const s = String(value || '').replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/=]+$/.test(s) || s.length % 4 !== 0) return null
  try {
    const bin = atob(s)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  } catch (_) {
    return null
  }
}

const MAX_INFLATED_BYTES = 5_000_000

/** Minimal ZIP reader (stored + deflate local-file entries) with a size cap,
 *  so a zipped ManaBox export can be attached when the client's CSV MIME type
 *  is one the inbound provider rejects. */
async function unzipAny(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out = []
  let offset = 0
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true)
    const nameLen = view.getUint16(offset + 26, true)
    const extraLen = view.getUint16(offset + 28, true)
    const compSize = view.getUint32(offset + 18, true)
    const nameStart = offset + 30
    const dataStart = nameStart + nameLen + extraLen
    if (dataStart + compSize > bytes.length) break
    const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLen))
    let data = bytes.subarray(dataStart, dataStart + compSize)
    if (method === 8) {
      try {
        const ds = new DecompressionStream('deflate-raw')
        const stream = new Blob([data]).stream().pipeThrough(ds)
        const buf = await new Response(stream).arrayBuffer()
        data = new Uint8Array(buf)
      } catch (_) {
        break
      }
    } else if (method !== 0) {
      offset = dataStart + compSize
      continue
    }
    if (data.length > MAX_INFLATED_BYTES) break
    out.push({ name, data })
    offset = dataStart + compSize
  }
  return out
}

/** Pull CSV parts out of a parsed message's attachments. `decodeText` turns an
 *  attachment's `content` into text (base64 for webhook payloads, bytes for
 *  postal-mime); `decodeBytes` turns it into bytes for zip handling. Accepts
 *  .csv names, csv MIME types, zips containing a CSV, and any attachment whose
 *  content sniffs as a ManaBox CSV. */
export async function csvPartsFromAttachments(attachments, { decodeText, decodeBytes }) {
  const parts = []
  for (const att of attachments || []) {
    const name = String(att.name || att.filename || '')
    const type = String(att.type || att.content_type || att.contentType || att.mimeType || '')
    if (/\.zip$/i.test(name) || type.includes('zip')) {
      const bytes = decodeBytes(att.content)
      if (!bytes) continue
      for (const f of await unzipAny(bytes)) {
        const text = new TextDecoder().decode(f.data)
        if (/\.csv$/i.test(f.name) || looksLikeCsv(text)) {
          parts.push({ filename: f.name || 'archived.csv', text })
        }
      }
      continue
    }
    const text = decodeText(att.content)
    if (/\.csv$/i.test(name) || type.includes('csv') || looksLikeCsv(text)) {
      parts.push({ filename: name || 'attachment.csv', text })
    }
  }
  return parts
}

export async function extractCsvParts(parsed) {
  const parts = await csvPartsFromAttachments(parsed.attachments || [], {
    decodeText: c => new TextDecoder().decode(c),
    decodeBytes: c => (c instanceof Uint8Array ? c : base64ToBytes(c))
  })
  // Fallback: the plain-text body itself is a CSV (starts with a header row)
  if (!parts.length && parsed.text && looksLikeCsv(parsed.text)) {
    parts.push({ filename: 'message-body.csv', text: parsed.text })
  }
  return parts
}

/** Confirmation/failure reply + staff notification after an import attempt. */
export async function notifyImportResult(env, { from, subject, expected, result, errorText }) {
  const summary = errorText
    ? `Your card list could not be imported.\n\n${errorText}\n\nSend a ManaBox CSV export (a .csv/.zip attachment, or pasted into the message body) to ${expected}.`
    : `Card import ${result.status === 'ok' ? 'complete' : result.status}: ` +
      `${result.rowsUpserted} listing(s) added/updated, ${result.rowsSkipped} skipped` +
      (result.errors.length ? `\n\nNotes:\n${result.errors.slice(0, 20).join('\n')}` : '') +
      `\n\nListed cards appear on https://shop.dicebastion.com/cards/`
  await sendMail(env, {
    to: from,
    subject: (errorText ? `Dice Bastion card import failed: ${subject}` : `Dice Bastion card import: ${result.status}`).slice(0, 200),
    text: summary
  })
  const staff = String(env.BUYBACK_NOTIFY_EMAIL || env.SUPPORT_CONTACT_EMAIL || '').trim().toLowerCase()
  if (staff && staff !== String(from || '').toLowerCase()) {
    await sendMail(env, {
      to: staff,
      subject: `[cards-in] import from ${from}: ${errorText ? 'failed' : result.status}`.slice(0, 200),
      text: summary
    })
  }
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
  if (!(await senderAllowed(env, from))) {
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

  if (raw.byteLength > MAX_RAW_BYTES) {
    const result = { rowsUpserted: 0, rowsSkipped: 0, errors: ['too_large: message over 5 MB'] }
    await notifyImportResult(env, { from, subject, expected, result, errorText: 'Message too large (max 5 MB).' })
    return
  }

  let parsed
  try {
    parsed = await new PostalMime().parse(new Uint8Array(raw))
  } catch (e) {
    console.error('[inbound-cards] MIME parse failed:', e)
    await notifyImportResult(env, { from, subject, expected, result: { rowsUpserted: 0, rowsSkipped: 0, errors: ['bad_message'] }, errorText: 'Message could not be parsed.' })
    return
  }

  const parts = await extractCsvParts(parsed)
  if (!parts.length) {
    const result = await importCsvParts(env, [], { sender: from, recipient: to, subject, channel: 'email', source: 'email_import' })
    await notifyImportResult(env, { from, subject, expected, result, errorText: 'No CSV found. Attach a ManaBox export (.csv, or .zip it), or paste the CSV into the message body.' })
    return
  }

  const result = await importCsvParts(env, parts, {
    sender: from, recipient: to, subject, channel: 'email', source: 'email_import'
  })
  await notifyImportResult(env, { from, subject, expected, result })
}
