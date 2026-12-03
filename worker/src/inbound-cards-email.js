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

export function extractCsvParts(parsed) {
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

/** Confirmation/failure reply + staff notification after an import attempt. */
export async function notifyImportResult(env, { from, subject, expected, result, errorText }) {
  const summary = errorText
    ? `Your card list could not be imported.\n\n${errorText}\n\nSend a ManaBox CSV export (one .csv attachment) to ${expected}.`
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

  const parts = extractCsvParts(parsed)
  if (!parts.length) {
    const result = await importCsvParts(env, [], { sender: from, recipient: to, subject, channel: 'email', source: 'email_import' })
    await notifyImportResult(env, { from, subject, expected, result, errorText: 'No CSV attachment found. Attach a ManaBox export (.csv).' })
    return
  }

  const result = await importCsvParts(env, parts, {
    sender: from, recipient: to, subject, channel: 'email', source: 'email_import'
  })
  await notifyImportResult(env, { from, subject, expected, result })
}
